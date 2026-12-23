const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { users, auditLog, products } = require('../db');
const { grantDiscordRole } = require('../discord');
const router = express.Router();

router.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error(`[STRIPE_WEBHOOK_ERROR] Signature verification failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Gérer l'événement de paiement réussi
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    
    // Le client_reference_id contient l'ID de notre utilisateur dans la BDD
    const userId = session.client_reference_id;
    if (!userId) {
      console.error('[STRIPE_WEBHOOK] No client_reference_id found in session.');
      return res.json({ received: true });
    }

    try {
      // 1. Récupérer l'utilisateur
      const user = await new Promise((resolve, reject) => {
        users.findOne({ _id: userId }, (err, doc) => { if (err) reject(err); else resolve(doc); });
      });

      if (!user) {
        console.error(`[STRIPE_WEBHOOK] User with ID ${userId} not found.`);
        return res.json({ received: true });
      }

      // Si l'utilisateur a déjà une clé, ignorer (déjà traité)
      if (user.has_paid && user.discord_key) {
        return res.json({ received: true });
      }

      const amountPaid = (session.amount_total / 100).toFixed(2);
      const paymentEmail = session.customer_details ? session.customer_details.email : user.payment_email;

      // 2. Déterminer le produit et la durée de la clé de façon robuste
      const metadata = session.metadata || {};
      const paymentLink = session.payment_link || '';
      let productName = metadata.product || 'Ghost Lua';
      let isVip = productName.toUpperCase().includes('VIP') || paymentLink.includes('4gM7sN3WAgv57fK4Yb9Ve01');
      let durationDays = null;

      if (!isVip) {
        if (metadata.duration_days !== undefined && metadata.duration_days !== null && metadata.duration_days !== '') {
          durationDays = Number(metadata.duration_days);
        } else if (paymentLink.includes('6oU28t1Os0w77fKaiv9Ve02')) {
          durationDays = 1;
          productName = 'Ghost Lua (1 Jour)';
        } else if (paymentLink.includes('fZu00l78M6UvfMgeyL9Ve03')) {
          durationDays = 7;
          productName = 'Ghost Lua (7 Jours)';
        } else if (paymentLink.includes('aFa7sN3WAa6Hbw0cqD9Ve04')) {
          durationDays = 30;
          productName = 'Ghost Lua (30 Jours)';
        } else if (paymentLink.includes('bJe6oJ50EceP1Vqbmz9Ve00')) {
          durationDays = null;
          productName = 'Ghost Lua (Lifetime)';
        } else {
          // Déduction par fourchette de montant (prenant en compte d'éventuels codes promos)
          const totalCents = session.amount_total;
          if (totalCents <= 350) {
            durationDays = 1;
            productName = 'Ghost Lua (1 Jour)';
          } else if (totalCents <= 900) {
            durationDays = 7;
            productName = 'Ghost Lua (7 Jours)';
          } else if (totalCents <= 1650) {
            durationDays = 30;
            productName = 'Ghost Lua (30 Jours)';
          } else {
            durationDays = null;
            productName = 'Ghost Lua (Lifetime)';
          }
        }
      } else {
        productName = 'GHOST V.I.P';
      }

      let newKey = null;
      const RAILWAY_API_URL = process.env.RAILWAY_API_URL || 'https://fpsbn-auth-production.up.railway.app';
      const RAILWAY_SECRET = process.env.RAILWAY_SECRET || 'Fpbsnlua095';

      // Pour les produits non-VIP, générer la clé sur Railway avec la durée exacte
      if (!isVip) {
        const response = await fetch(`${RAILWAY_API_URL}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count: 1, duration_days: durationDays, secret: RAILWAY_SECRET })
        });
        
        if (response.ok) {
          const data = await response.json();
          if (data.ok && data.codes && data.codes.length > 0) {
            newKey = data.codes[0];
          }
        }

        if (!newKey) {
          throw new Error('Failed to generate key from Railway.');
        }
      }

      const assignedRole = isVip ? (user.role === 'admin' ? 'admin' : 'vip') : (user.role === 'admin' ? 'admin' : 'user');

      // 3. Mettre à jour l'utilisateur
      await new Promise((resolve, reject) => {
        users.update({ _id: user._id }, {
          $set: {
            has_paid: true,
            payment_email: paymentEmail,
            role: assignedRole,
            pending_vip: isVip,
            payment_method: 'stripe',
            paid_at: new Date().toISOString(),
            ...(newKey ? { discord_key: newKey } : {})
          }
        }, {}, (err, n) => { if (err) reject(err); else resolve(n); });
      });

      // 4. Log dans l'audit
      await new Promise((resolve, reject) => {
        auditLog.insert({
          user_id: user._id,
          action: 'payment_confirmed',
          ip: 'webhook_stripe',
          created_at: new Date().toISOString(),
          username: user.username,
          details: { 
            key_generated: newKey || '',
            amount: amountPaid,
            method: 'stripe',
            product: productName,
            duration_days: durationDays
          }
        }, (err, n) => { if (err) reject(err); else resolve(n); });
      });

      // 5. Attribuer le rôle Discord
      if (user.discord_id) {
        grantDiscordRole(user.discord_id, assignedRole, user.username).catch(console.error);
      }

      console.log(`[STRIPE_WEBHOOK] Successfully processed payment for user ${user.username} (${productName}, duration: ${durationDays || 'lifetime'}). Key: ${newKey || 'VIP pending custom choice'}`);

    } catch (err) {
      console.error('[STRIPE_WEBHOOK_PROCESSING_ERROR]', err);
    }
  }

  // Toujours renvoyer un statut 200 à Stripe pour accuser réception
  res.json({ received: true });
});

module.exports = router;
