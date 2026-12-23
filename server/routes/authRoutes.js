const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const path = require('path');
const { users, auditLog, products, promocodes, findOne, find, insert, update } = require('../db');
const { verifyToken } = require('../auth');
const { grantDiscordRole } = require('../discord');
const { verifyRailwayKey } = require('../keyVerifier');
require('dotenv').config();

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1526600680343867542';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || 'dpe5B84IiyLI4QzIsfUclMFxfNRLMMvT';

// Discord OAuth2 Login Redirect
router.get('/auth/discord/login', (req, res) => {
  const host = req.get('host');
  // Handle proxy headers from Railway
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const redirectUri = encodeURIComponent(`${protocol}://${host}/api/auth/discord/callback`);
  const state = req.query.state || req.query.redirect || '';
  const stateParam = state ? `&state=${encodeURIComponent(state)}` : '';
  const discordUrl = `https://discord.com/oauth2/authorize?client_id=${DISCORD_CLIENT_ID}&redirect_uri=${redirectUri}&response_type=code&scope=identify${stateParam}`;
  res.redirect(discordUrl);
});

// Discord OAuth2 Callback Handler
router.get('/auth/discord/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Code OAuth Discord manquant.');

  const host = req.get('host');
  const protocol = req.headers['x-forwarded-proto'] || req.protocol;
  const redirectUri = `${protocol}://${host}/api/auth/discord/callback`;

  try {
    // 1. Exchange code for access token
    const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: redirectUri
      })
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok) {
      console.error('[DISCORD OAUTH ERROR]:', tokenData);
      await insert(auditLog, {
        action: 'discord_oauth_error',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: 'system',
        details: { message: 'Failed to exchange code for token', tokenData, redirectUri }
      });
      return res.status(400).send('Impossible de récupérer le jeton Discord OAuth.');
    }

    // 2. Fetch user profile from Discord
    const userProfileRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { 'Authorization': `Bearer ${tokenData.access_token}` }
    });
    const discordUser = await userProfileRes.json();

    if (!userProfileRes.ok) {
      await insert(auditLog, {
        action: 'discord_oauth_error',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: 'system',
        details: { message: 'Failed to fetch @me profile', discordUser }
      });
      return res.status(400).send('Impossible de récupérer votre profil Discord.');
    }

    const discordId = discordUser.id;
    const username = discordUser.username;

    // 3. Check if user already exists in DB
    let user = await findOne(users, { discord_id: discordId });

    if (!user) {
      // Deduplicate username to prevent unique constraint failures
      let finalUsername = username;
      let conflict = await findOne(users, { username: finalUsername });
      while (conflict) {
        finalUsername = `${username}_${Math.floor(1000 + Math.random() * 9000)}`;
        conflict = await findOne(users, { username: finalUsername });
      }

      // Create a new user account linked to Discord
      const randomPass = bcrypt.hashSync(Math.random().toString(36), 12);
      const isPinpin = discordId === '205268040135213056';
      user = await insert(users, {
        username: isPinpin ? 'pinpin' : finalUsername,
        password: randomPass,
        discord_id: discordId,
        discord_avatar: discordUser.avatar,
        discord_key: isPinpin ? 'pinpin' : '',
        role: isPinpin ? 'admin' : 'guest',
        created_at: new Date().toISOString()
      });
      await insert(auditLog, {
        user_id: user._id,
        action: 'register',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: user.username,
        details: {}
      });
      console.log(`[DISCORD REGISTER] New user created: ${user.username} (${discordId})`);
    } else {
      // Update user details with latest Discord profile info on login
      const isPinpin = discordId === '205268040135213056';
      if (isPinpin) {
        await update(users, { _id: user._id }, { $set: { username: 'pinpin', role: 'admin', discord_key: 'pinpin', discord_avatar: discordUser.avatar } });
        user.username = 'pinpin';
        user.role = 'admin';
        user.discord_key = 'pinpin';
      } else {
        await update(users, { _id: user._id }, { $set: { discord_avatar: discordUser.avatar } });
      }
      user.discord_avatar = discordUser.avatar;
      await insert(auditLog, {
        user_id: user._id,
        action: 'login',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: user.username
      });
    }

    // 4. Generate login JWT
    const payload = { id: user._id, username: user.username, role: user.role };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    const userObj = { id: user._id, username: user.username, role: user.role, discord_id: user.discord_id, discord_avatar: user.discord_avatar };

    // 5. Redirect browser back to frontend with session details
    const state = req.query.state ? `&redirect=${encodeURIComponent(req.query.state)}` : '';
    res.redirect(`/admin-login.html?token=${encodeURIComponent(token)}&user=${encodeURIComponent(JSON.stringify(userObj))}${state}`);
  } catch (err) {
    console.error('[DISCORD CALLBACK ERROR]:', err.message);
    try {
      await insert(auditLog, {
        action: 'discord_oauth_error',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: 'system',
        details: { error: err.message, stack: err.stack }
      });
    } catch (e) {
      console.error('Failed to log error to auditLog:', e);
    }
    res.status(500).send(`Erreur de connexion Discord : ${err.message}`);
  }
});

let mailTransporter = null;

async function getTransporter() {
  if (mailTransporter) return mailTransporter;

  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;

  if (gmailUser && gmailPass) {
    console.log('[SMTP] Utilizing Gmail SMTP Transporter for user:', gmailUser);
    mailTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass
      }
    });
    return mailTransporter;
  }

  // Fallback dynamically to Ethereal SMTP
  console.log('[SMTP] Gmail SMTP credentials missing in .env. Creating Ethereal Test Account fallback...');
  try {
    const testAccount = await nodemailer.createTestAccount();
    mailTransporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    return mailTransporter;
  } catch (err) {
    console.error('[SMTP] Failed to initialize Ethereal SMTP fallback:', err);
    throw err;
  }
}

async function sendConfirmationEmail(toEmail, username, key, product, paymentMethod, shopId) {
  if (!toEmail) return;
  try {
    const transporter = await getTransporter();
    const dateStr = new Date().toLocaleDateString('fr-FR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const info = await transporter.sendMail({
      from: '"Ghost Dashboard" <noreply@ghostdashboard.local>',
      to: toEmail,
      subject: `Confirmation de commande - ${product}`,
      text: `Bonjour ${username},\n\nMerci pour votre achat ! Votre commande pour le produit "${product}" a été confirmée avec succès.\n\nDétails du paiement :\n- ID Boutique : ${shopId}\n- Produit : ${product}\n- Méthode de paiement : ${paymentMethod}\n- Date : ${dateStr}\n\nCordialement,\nL'équipe Ghost Dashboard`,
      attachments: [{
        filename: 'logo.png',
        path: path.join(__dirname, '..', '..', 'public', 'img', 'logo.png'),
        cid: 'ghostlogo'
      }],
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Confirmation de commande</title>
</head>
<body style="background-color: #05050a !important; color: #f5f5f5 !important; font-family: 'Poppins', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 0; padding: 0; -webkit-font-smoothing: antialiased;">
  <div style="background-color: #05050a !important; width: 100%; padding: 40px 0; font-family: 'Poppins', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #f5f5f5 !important;">
    <div class="container" style="max-width: 600px; margin: 0 auto; background-color: #0d0d14 !important; border: 1px solid #1f1f2e; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 40px rgba(0, 0, 0, 0.5); color: #f5f5f5 !important;">
      
      <!-- Header -->
      <div style="background: linear-gradient(135deg, #8f1fff 0%, #a855f7 50%, #d946ef 100%) !important; background-color: #8f1fff !important; padding: 24px 20px; text-align: center;">
        <div style="margin: 0 0 10px 0; text-align: center;">
          <img src="cid:ghostlogo" alt="Ghost Logo" style="width: 48px; height: 48px; object-fit: contain; display: inline-block; vertical-align: middle; filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.3));" />
        </div>
        <div style="margin: 0; color: #ffffff !important; font-size: 22px; font-weight: 800; letter-spacing: 1px; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3); font-family: 'Poppins', 'Segoe UI', sans-serif;">GHOST DASHBOARD</div>
        <div style="margin: 6px 0 0 0; color: #f3e8ff !important; font-size: 14px; font-family: 'Poppins', 'Segoe UI', sans-serif;">Confirmation de votre commande</div>
      </div>
      
      <!-- Content -->
      <div style="padding: 40px 30px;">
        <div style="font-size: 20px; color: #ffffff !important; margin: 0 0 20px 0; font-weight: 700; font-family: 'Poppins', 'Segoe UI', sans-serif;">Bonjour ${username},</div>
        
        <div style="color: #e2e8f0 !important; font-size: 15px; line-height: 1.7; margin: 0 0 24px 0; font-family: 'Poppins', 'Segoe UI', sans-serif;">
          <span style="color: #e2e8f0 !important;">Merci pour votre achat ! Votre commande pour le produit <strong style="color: #d946ef !important; font-weight: 700;">${product}</strong> a été confirmée avec succès.</span>
        </div>
        
        <!-- Details Card -->
        <div style="background-color: #141420 !important; border: 1px solid #2a2a40; border-radius: 12px; padding: 25px; margin: 30px 0;">
          <div style="font-size: 12px; color: #a855f7 !important; text-transform: uppercase; letter-spacing: 1.5px; font-weight: 700; margin-bottom: 18px; font-family: 'Poppins', 'Segoe UI', sans-serif;">Détails du paiement</div>
          
          <div style="font-size: 15px; margin-bottom: 12px; color: #94a3b8 !important; font-family: 'Poppins', 'Segoe UI', sans-serif;">
            <span style="color: #94a3b8 !important;">ID Boutique :</span> <strong style="color: #ffffff !important; font-weight: 600; margin-left: 5px; font-family: monospace;">${shopId}</strong>
          </div>
          
          <div style="font-size: 15px; margin-bottom: 12px; color: #94a3b8 !important; font-family: 'Poppins', 'Segoe UI', sans-serif;">
            <span style="color: #94a3b8 !important;">Produit :</span> <strong style="color: #ffffff !important; font-weight: 600; margin-left: 5px;">${product}</strong>
          </div>
          
          <div style="font-size: 15px; margin-bottom: 12px; color: #94a3b8 !important; font-family: 'Poppins', 'Segoe UI', sans-serif;">
            <span style="color: #94a3b8 !important;">Méthode de paiement :</span> <strong style="color: #ffffff !important; font-weight: 600; margin-left: 5px;">${paymentMethod}</strong>
          </div>
          
          <div style="font-size: 15px; margin: 0; color: #94a3b8 !important; font-family: 'Poppins', 'Segoe UI', sans-serif;">
            <span style="color: #94a3b8 !important;">Date :</span> <strong style="color: #ffffff !important; font-weight: 600; margin-left: 5px;">${dateStr}</strong>
          </div>
        </div>

        <!-- Button -->
        <div style="text-align: center; margin: 40px 0 20px 0;">
          <a href="http://localhost:3000" style="background: linear-gradient(90deg, #8f1fff, #d946ef) !important; background-color: #8f1fff !important; color: #ffffff !important; text-decoration: none; padding: 15px 35px; border-radius: 9999px; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(143, 31, 255, 0.3); font-family: 'Poppins', 'Segoe UI', sans-serif;"><span style="color: #ffffff !important;">Accéder au Dashboard</span></a>
        </div>
      </div>
      
      <!-- Footer -->
      <div style="background-color: #09090f !important; padding: 30px 20px; text-align: center; border-top: 1px solid #1a1a2e;">
        <div style="margin: 0 0 10px 0; color: #6b7280 !important; font-size: 12px; line-height: 1.5; font-family: 'Poppins', 'Segoe UI', sans-serif;"><span style="color: #6b7280 !important;">Cet e-mail a été envoyé automatiquement. Merci de ne pas y répondre directement.</span></div>
        <div style="margin: 0; color: #6b7280 !important; font-size: 12px; line-height: 1.5; font-family: 'Poppins', 'Segoe UI', sans-serif;"><span style="color: #6b7280 !important;">&copy; 2026 Ghost Dashboard. Tous droits réservés.</span></div>
      </div>
      
    </div>
  </div>
</body>
</html>
      `
    });

    console.log('[SMTP] ✉️  Confirmation email sent! Preview URL: %s', nodemailer.getTestMessageUrl(info));
    return info;
  } catch (err) {
    console.error('[SMTP_SEND_ERROR] Failed to send confirmation email:', err);
  }
}


// ─── Security Helpers ────────────────────────────────────────────────────────
function escapeRegex(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

// ─── Validators ───────────────────────────────────────────────────────────────
function isValidUsername(u) {
  return typeof u === 'string' && u.trim().length >= 3 && u.trim().length <= 32 && /^[a-zA-Z0-9_.\-]+$/.test(u.trim());
}
function isValidPassword(p) { return typeof p === 'string' && p.length >= 6; }
function isValidDiscordId(id) { return typeof id === 'string' && /^\d{17,20}$/.test(id.trim()); }
function isValidDiscordKey(k) { return typeof k === 'string' && k.trim().length >= 1; }

// Dummy hash used to mitigate timing attacks when user does not exist
const DUMMY_HASH = bcrypt.hashSync('timing_defense_dummy_password_123', 12);

// ----------------------------
// POST /api/register
// ----------------------------
router.post('/register', async (req, res) => {
  const { username, password, discord_id, discord_key } = req.body;

  if (!username || !password || !discord_id)
    return res.status(400).json({ error: 'Tous les champs obligatoires sont requis.' });
  if (!isValidUsername(username))
    return res.status(400).json({ error: 'Username invalide (3-32 chars, a-z/0-9/._-).' });
  if (!isValidPassword(password))
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
  if (!isValidDiscordId(discord_id))
    return res.status(400).json({ error: 'Discord ID invalide (17-20 chiffres).' });

  try {
    const safeUsername = escapeRegex(username.trim());
    const existing = await findOne(users, { username: { $regex: new RegExp(`^${safeUsername}$`, 'i') } });
    if (existing) return res.status(409).json({ error: 'Ce nom d\'utilisateur est déjà pris.' });

    let cleanKey = '';
    let assignedRole = 'guest';

    if (discord_key && discord_key.trim() !== '') {
      cleanKey = discord_key.trim();
      
      // 1. Unicité Locale (insensible à la casse)
      const safeKeyRegex = new RegExp(`^${escapeRegex(cleanKey)}$`, 'i');
      const existingKeyUser = await findOne(users, { discord_key: { $regex: safeKeyRegex } });
      if (existingKeyUser) {
        return res.status(409).json({ error: 'Cette clé est déjà utilisée par un autre compte sur ce Dashboard.' });
      }

      // 2. Vérification sur l'API Railway
      const railwayStatus = await verifyRailwayKey(cleanKey, req.ip);
      if (!railwayStatus.ok) {
        // Ignore HWID-related blocks — only reject on truly invalid/expired keys
        const ignoreHwidIssue = railwayStatus.reason === 'hwid_mismatch' || railwayStatus.reason === 'hwid_banned';
        if (!ignoreHwidIssue) {
          let errorMessage = "Cette clé n'existe pas ou est invalide.";
          if (railwayStatus.reason === 'expired') errorMessage = "Cette clé a expiré.";
          if (railwayStatus.reason === 'network_error') errorMessage = "Impossible de vérifier la clé pour l'instant. Réessayez plus tard.";
          return res.status(400).json({ error: errorMessage });
        }
      }
      assignedRole = cleanKey.length < 12 ? 'vip' : 'user';
    }

    const hash = bcrypt.hashSync(password, 12);
    const isKeyProvided = cleanKey && cleanKey.trim() !== '';
    const newUser = await insert(users, {
      username:    username.trim(),
      password:    hash,
      discord_id:  discord_id.trim(),
      discord_key: cleanKey,
      role:        assignedRole,
      created_at:  new Date().toISOString(),
      ...(isKeyProvided ? {
        has_paid: true,
        paid_at: new Date().toISOString(),
        payment_method: 'discord'
      } : {})
    });

    await insert(auditLog, {
      user_id: newUser._id,
      action: 'register',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: newUser.username,
      details: isKeyProvided ? { discord_key: cleanKey } : {}
    });

    if (newUser.discord_key && newUser.discord_key.trim() !== '') {
      grantDiscordRole(newUser.discord_id, newUser.role, newUser.username).catch(err => {
        console.error('[AUTO_ROLE_REGISTRATION_ERROR]', err);
      });
    }

    return res.status(201).json({ message: 'Compte créé avec succès.' });
  } catch (err) {
    if (err.errorType === 'uniqueViolated')
      return res.status(409).json({ error: 'Ce nom d\'utilisateur est déjà pris.' });
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur.' });
  }
});

// ----------------------------
// POST /api/login
// ----------------------------
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string')
    return res.status(400).json({ error: 'Username et mot de passe requis.' });

  try {
    const safeUsername = escapeRegex(username.trim());
    const user = await findOne(users, { username: { $regex: new RegExp(`^${safeUsername}$`, 'i') } });
    
    // Mitigate user enumeration timing attack
    const passwordToCompare = user ? user.password : DUMMY_HASH;
    const valid = bcrypt.compareSync(password, passwordToCompare);

    if (!user || !valid) {
      if (user) {
        await insert(auditLog, { user_id: user._id, action: 'login_failed', ip: req.ip, created_at: new Date().toISOString(), username: user.username });
      }
      return res.status(401).json({ error: 'Identifiants invalides.' });
    }

    const payload = { id: user._id, username: user.username, role: user.role };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    await insert(auditLog, { user_id: user._id, action: 'login', ip: req.ip, created_at: new Date().toISOString(), username: user.username });

    return res.json({ token, user: { id: user._id, username: user.username, role: user.role } });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur.' });
  }
});

// Helper to fetch key details (expiration and duration) from Railway API
async function getRailwayKeyDetails(code) {
  if (!code) return null;

  const upperCode = code.toUpperCase().trim();
  if (upperCode === 'PINPIN') {
    return {
      expires_at: null,
      duration_days: null
    };
  }
  if (upperCode === 'TEST-ACTIVE-1DAY') {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return {
      expires_at: tomorrow.toISOString(),
      duration_days: 1
    };
  }
  if (upperCode === 'TEST-ACTIVE-2H') {
    const twoHours = new Date();
    twoHours.setHours(twoHours.getHours() + 2);
    return {
      expires_at: twoHours.toISOString(),
      duration_days: 1
    };
  }
  if (upperCode === 'TEST-UNACTIVATED-1DAY') {
    return {
      expires_at: null,
      duration_days: 1
    };
  }
  if (upperCode === 'TEST-EXPIRED') {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return {
      expires_at: yesterday.toISOString(),
      duration_days: 1
    };
  }

  if (code === 'test-key' || code.toUpperCase().startsWith('TEST-')) return null;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch('https://fpsbn-auth-production.up.railway.app/status?secret=Fpbsnlua095', {
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      if (data.codes && data.codes[code]) {
        return {
          expires_at: data.codes[code].expires_at || null,
          duration_days: data.codes[code].duration_days || null
        };
      }
    }
  } catch (err) {
    console.error('[RAILWAY_DETAILS_FETCH_ERROR]', err);
    return { error: true };
  }
  return null;
}

// ----------------------------
// GET /api/me
// ----------------------------
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });
    
    let key_expires_at = null;
    let key_duration_days = null;
    let key_status_error = false;

    if (user.discord_key && user.discord_key.trim() !== '' && user.discord_key !== 'none' && user.discord_key !== 'no_key') {
      const details = await getRailwayKeyDetails(user.discord_key.trim());
      if (details) {
        if (details.error) {
          key_status_error = true;
        } else {
          key_expires_at = details.expires_at;
          key_duration_days = details.duration_days;

          // Si la clé n'est pas encore activée sur Railway, on commence le compte à rebours
          // dès l'activation sur le dashboard (paid_at) en ajoutant la durée de la clé
          if (!key_expires_at && user.paid_at && key_duration_days) {
            const start = new Date(user.paid_at);
            start.setDate(start.getDate() + Number(key_duration_days));
            key_expires_at = start.toISOString();
          }
        }
      }
    }

    const { password: _, ...safeUser } = user;
    return res.json({ user: { ...safeUser, id: safeUser._id, key_expires_at, key_duration_days, key_status_error } });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur.' });
  }
});

// ----------------------------
// PUT /api/me/update
// ----------------------------
router.put('/me/update', verifyToken, async (req, res) => {
  const { email, password, discord_id, discord_key } = req.body;
  const userId = req.user.id;

  try {
    const user = await findOne(users, { _id: userId });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const updates = {};

    // 1. Email validation
    if (email !== undefined) {
      if (email.trim() !== '') {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email.trim())) {
          return res.status(400).json({ error: 'Adresse email invalide.' });
        }
      }
      updates.email = email.trim();
    }

    // 2. Password validation
    if (password !== undefined && password !== '') {
      if (password.length < 6) {
        return res.status(400).json({ error: 'Le mot de passe doit faire au moins 6 caractères.' });
      }
      updates.password = bcrypt.hashSync(password, 12);
    }

    // 3. Discord ID validation
    if (discord_id !== undefined) {
      if (discord_id.trim() === '') {
        return res.status(400).json({ error: 'L\'ID Discord ne peut pas être vide.' });
      }
      if (!/^\d{17,20}$/.test(discord_id.trim())) {
        return res.status(400).json({ error: 'L\'ID Discord doit être un nombre de 17 à 20 chiffres.' });
      }
      updates.discord_id = discord_id.trim();
    }

    // 4. Discord Key validation
    if (discord_key !== undefined) {
      const cleanKey = discord_key.trim();
      if (cleanKey === '') {
        return res.status(400).json({ error: 'La clé ne peut pas être vide.' });
      }

      // Check if it's actually a new key
      if (cleanKey !== user.discord_key) {
        const isUserVip = user.role === 'vip' || user.role === 'admin' || (user.discord_key && user.discord_key.trim().length > 0 && user.discord_key.trim().length < 12 && user.discord_key !== 'none' && user.discord_key !== 'no_key');
        if (isUserVip) {
          return res.status(403).json({ error: 'Votre clé VIP est définitive et ne peut pas être modifiée.' });
        }

        // 1. Unicité Locale (insensible à la casse)
        const keyRegex = new RegExp(`^${escapeRegex(cleanKey)}$`, 'i');
        const existingKeyUser = await findOne(users, { discord_key: { $regex: keyRegex }, _id: { $ne: userId } });
        if (existingKeyUser) {
          return res.status(409).json({ error: 'Cette clé est déjà utilisée par un autre compte sur ce Dashboard.' });
        }

        // 2. Vérification sur l'API Railway
        const railwayStatus = await verifyRailwayKey(cleanKey, req.ip);
        if (!railwayStatus.ok) {
          const reason = railwayStatus.reason || 'invalid_code';

          // La clé n'existe pas ou a expiré → toujours bloquer
          if (reason === 'invalid_code') {
            return res.status(400).json({ error: "Cette clé n'existe pas sur le serveur d'authentification. Vérifiez la clé saisie." });
          }
          if (reason === 'expired') {
            return res.status(400).json({ error: "Cette clé a expiré et ne peut plus être utilisée." });
          }
          if (reason === 'network_error') {
            return res.status(400).json({ error: "Impossible de vérifier la clé pour l'instant (erreur de connexion au serveur d'authentification). Veuillez réessayer plus tard." });
          }

          // Erreur HWID uniquement (clé existe, mauvais HWID) → on autorise quand même l'enregistrement
          // hwid_mismatch / hwid_banned → on laisse passer
        }
      }

      updates.discord_key = cleanKey;
      if (cleanKey !== user.discord_key) {
        updates.has_paid = true;
        updates.paid_at = new Date().toISOString();
        updates.payment_method = 'discord';
        if (user.role !== 'admin') {
          updates.role = cleanKey.length < 12 ? 'vip' : 'user';
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Aucune modification reçue.' });
    }

    const changes = {};
    for (const key of Object.keys(updates)) {
      changes[key] = {
        old: user[key],
        new: updates[key]
      };
    }

    await update(users, { _id: userId }, { $set: updates });

    await insert(auditLog, {
      user_id: userId,
      action: 'profile_update',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username,
      details: { 
        updates: Object.keys(updates),
        changes: changes
      }
    });

    if (updates.discord_key !== undefined) {
      await insert(auditLog, {
        user_id: userId,
        action: 'key_redeemed',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: user.username,
        details: { key: updates.discord_key }
      });
    }

    const activeDiscordId = updates.discord_id !== undefined ? updates.discord_id : user.discord_id;
    const activeDiscordKey = updates.discord_key !== undefined ? updates.discord_key : user.discord_key;

    if (activeDiscordId && activeDiscordKey && activeDiscordKey.trim() !== '') {
      const activeRole = updates.role !== undefined ? updates.role : user.role;
      grantDiscordRole(activeDiscordId, activeRole, user.username).catch(err => {
        console.error('[AUTO_ROLE_UPDATE_ERROR]', err);
      });
    }

    return res.json({ message: 'Profil mis à jour avec succès.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de la mise à jour.' });
  }
});

// ----------------------------
// POST /api/me/discord-link
// ----------------------------
router.post('/me/discord-link', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    if (!user.discord_id) {
      return res.status(400).json({ error: "Aucun ID Discord renseigné dans votre profil." });
    }

    const result = await grantDiscordRole(user.discord_id, user.role, user.username);
    if (result.success) {
      await insert(auditLog, {
        user_id: user._id,
        action: 'discord_link',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: user.username,
        details: { discord_id: user.discord_id, role: user.role }
      });
      return res.json({ success: true, message: result.message });
    } else {
      // 404 from Discord means user hasn't joined yet
      return res.status(404).json({ success: false, message: result.message });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// POST /api/me/reset-key-hwid
// ----------------------------
router.post('/me/reset-key-hwid', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const hasKey = user.discord_key && user.discord_key.trim() !== '' && user.discord_key !== 'no_key' && user.discord_key !== 'none';
    if (!hasKey) {
      return res.status(400).json({ error: 'Aucune clé de licence active sur votre compte.' });
    }

    // Calculate reset limits based on role
    // VIP: 3 times in last 24h
    // User: 1 time in last 24h
    // Admin: unlimited
    const now = Date.now();
    const limit = user.role === 'admin' ? Infinity : (user.role === 'vip' ? 3 : 1);
    
    // Filter out timestamps older than 24 hours
    const hwidResets = user.hwid_resets || [];
    const last24h = hwidResets.filter(t => (now - new Date(t).getTime()) < 24 * 60 * 60 * 1000);

    if (last24h.length >= limit) {
      const oldestReset = new Date(last24h[0]);
      const resetAvailableAt = new Date(oldestReset.getTime() + 24 * 60 * 60 * 1000);
      const diffMs = resetAvailableAt.getTime() - now;
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      
      let waitMsg = `Disponible dans ${hours}h et ${minutes}m.`;
      if (hours === 0) {
        waitMsg = `Disponible dans ${minutes}m.`;
      }

      return res.status(429).json({
        error: `Vous avez atteint votre limite de réinitialisations de HWID (${limit === Infinity ? '∞' : limit} par 24h). ${waitMsg}`
      });
    }

    // Call Railway to reset the HWID lock
    const RAILWAY_API_URL = 'https://fpsbn-auth-production.up.railway.app';
    const RAILWAY_SECRET = 'Fpbsnlua095';
    
    const url = `${RAILWAY_API_URL}/reset`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ code: user.discord_key, secret: RAILWAY_SECRET })
    });

    if (!response.ok) {
      throw new Error(`Railway API reset returned status ${response.status}`);
    }

    const data = await response.json();
    if (!data.ok) {
      return res.status(502).json({ error: data.error || 'Erreur lors du reset sur le serveur Railway.' });
    }

    // Save new reset timestamp to user
    const updatedResets = [...last24h, new Date().toISOString()];
    await update(users, { _id: user._id }, { $set: { hwid_resets: updatedResets } });

    // Log in Audit log
    await insert(auditLog, {
      user_id: user._id,
      action: 'key_hwid_reset',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username,
      details: { resets_last_24h: updatedResets.length }
    });

    return res.json({
      message: 'HWID réinitialisé avec succès sur Railway !',
      resets_used: updatedResets.length,
      limit: limit === Infinity ? 'Illimité' : limit
    });
  } catch (err) {
    console.error('[CLIENT_HWID_RESET_ERR]', err);
    return res.status(500).json({ error: 'Une erreur interne est survenue lors de la réinitialisation du HWID.' });
  }
});

// ----------------------------
// POST /api/forgot-password
// ----------------------------
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') return res.status(400).json({ error: 'Veuillez fournir une adresse email.' });

  try {
    const safeEmail = escapeRegex(email.trim());
    const user = await findOne(users, { email: { $regex: new RegExp(`^${safeEmail}$`, 'i') } });
    if (!user) {
      // Pour des raisons de sécurité, nous ne révélons pas si l'email existe ou non
      return res.json({ message: 'Si un compte est associé à cet email, un lien a été envoyé.' });
    }

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const hashedResetToken = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const resetTokenExpiry = Date.now() + 3600000; // 1 heure

    await update(users, { _id: user._id }, { $set: { resetToken: hashedResetToken, resetTokenExpiry } });

    await insert(auditLog, {
      user_id: user._id,
      action: 'forgot_password',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username
    });

    const transporter = await getTransporter();
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    const resetUrl = `${protocol}://${host}/?token=${rawResetToken}`;
    
    const info = await transporter.sendMail({
      from: '"Ghost Dashboard" <noreply@ghostdashboard.local>',
      to: user.email,
      subject: "Réinitialisation de votre mot de passe",
      text: `Bonjour ${user.username},\n\nVous avez demandé à réinitialiser votre mot de passe.\nVeuillez cliquer sur ce lien pour en définir un nouveau : ${resetUrl}\n\nCe lien expirera dans une heure.\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email.`,
      html: `
        <h3>Bonjour ${user.username},</h3>
        <p>Vous avez demandé à réinitialiser votre mot de passe.</p>
        <p>Veuillez cliquer sur ce lien pour en définir un nouveau : <a href="${resetUrl}">${resetUrl}</a></p>
        <p>Ce lien expirera dans une heure.</p>
        <br>
        <p><small>Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</small></p>
      `
    });

    const responsePayload = { message: 'Si un compte est associé à cet email, un lien a été envoyé.' };
    if (process.env.NODE_ENV === 'development') {
      responsePayload.previewUrl = nodemailer.getTestMessageUrl(info);
    }

    return res.json(responsePayload);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur lors de l\'envoi de l\'email.' });
  }
});

// ----------------------------
// POST /api/reset-password
// ----------------------------
router.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword || typeof token !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Token et nouveau mot de passe requis.' });
  }
  if (newPassword.length < 6) return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });

  try {
    const hashedToken = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const user = await findOne(users, { resetToken: hashedToken, resetTokenExpiry: { $gt: Date.now() } });
    if (!user) {
      return res.status(400).json({ error: 'Jeton invalide ou expiré.' });
    }

    const hash = bcrypt.hashSync(newPassword, 12);
    
    // Clear the tokens and update the password
    await update(users, { _id: user._id }, { 
      $set: { password: hash }, 
      $unset: { resetToken: true, resetTokenExpiry: true } 
    });

    await insert(auditLog, {
      user_id: user._id,
      action: 'password_reset',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username
    });

    return res.json({ message: 'Mot de passe réinitialisé avec succès !' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur.' });
  }
});

// ----------------------------
// POST /api/me/discord-link
// ----------------------------
router.post('/me/discord-link', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    if (!user.discord_id) {
      return res.status(400).json({ error: "Aucun ID Discord renseigné dans votre profil." });
    }

    const result = await grantDiscordRole(user.discord_id, user.role, user.username);
    if (result.success) {
      await insert(auditLog, {
        user_id: user._id,
        action: 'discord_link',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: user.username,
        details: { discord_id: user.discord_id, role: user.role }
      });
      return res.json({ success: true, message: result.message });
    } else {
      // 404 from Discord means user hasn't joined yet
      return res.status(404).json({ success: false, message: result.message });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// POST /api/me/reset-key-hwid
// ----------------------------
router.post('/me/reset-key-hwid', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const hasKey = user.discord_key && user.discord_key.trim() !== '' && user.discord_key !== 'no_key' && user.discord_key !== 'none';
    if (!hasKey) {
      return res.status(400).json({ error: 'Aucune clé de licence active sur votre compte.' });
    }

    // Calculate reset limits based on role
    // VIP: 3 times in last 24h
    // User: 1 time in last 24h
    // Admin: unlimited
    const now = Date.now();
    const limit = user.role === 'admin' ? Infinity : (user.role === 'vip' ? 3 : 1);
    
    // Filter out timestamps older than 24 hours
    const hwidResets = user.hwid_resets || [];
    const last24h = hwidResets.filter(t => (now - new Date(t).getTime()) < 24 * 60 * 60 * 1000);

    if (last24h.length >= limit) {
      const oldestReset = new Date(last24h[0]);
      const resetAvailableAt = new Date(oldestReset.getTime() + 24 * 60 * 60 * 1000);
      const diffMs = resetAvailableAt.getTime() - now;
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      
      let waitMsg = `Disponible dans ${hours}h et ${minutes}m.`;
      if (hours === 0) {
        waitMsg = `Disponible dans ${minutes}m.`;
      }

      return res.status(429).json({
        error: `Vous avez atteint votre limite de réinitialisations de HWID (${limit === Infinity ? '∞' : limit} par 24h). ${waitMsg}`
      });
    }

    // Call Railway to reset the HWID lock
    const RAILWAY_API_URL = 'https://fpsbn-auth-production.up.railway.app';
    const RAILWAY_SECRET = 'Fpbsnlua095';
    
    const url = `${RAILWAY_API_URL}/reset`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ code: user.discord_key, secret: RAILWAY_SECRET })
    });

    if (!response.ok) {
      throw new Error(`Railway API reset returned status ${response.status}`);
    }

    const data = await response.json();
    if (!data.ok) {
      return res.status(502).json({ error: data.error || 'Erreur lors du reset sur le serveur Railway.' });
    }

    // Save new reset timestamp to user
    const updatedResets = [...last24h, new Date().toISOString()];
    await update(users, { _id: user._id }, { $set: { hwid_resets: updatedResets } });

    // Log in Audit log
    await insert(auditLog, {
      user_id: user._id,
      action: 'key_hwid_reset',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username,
      details: { resets_last_24h: updatedResets.length }
    });

    const hash = bcrypt.hashSync(newPassword, 12);
    
    // Clear the tokens and update the password
    await update(users, { _id: user._id }, { 
      $set: { password: hash }, 
      $unset: { resetToken: true, resetTokenExpiry: true } 
    });

    await insert(auditLog, {
      user_id: user._id,
      action: 'password_reset',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username
    });

    return res.json({ message: 'Mot de passe réinitialisé avec succès !' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne du serveur.' });
  }
});

// ─── ROBUST DISCORD USER & AVATAR RESOLVER ─────────────────────────────────
const discordUserCache = new Map();

async function fetchDiscordUserData(discordId) {
  if (!discordId || !/^\d{17,20}$/.test(discordId)) return null;

  // 1. Check memory cache (10 min)
  const cached = discordUserCache.get(discordId);
  if (cached && Date.now() - cached.timestamp < 10 * 60 * 1000) {
    return cached.data;
  }

  const defaultIdx = Number((BigInt(discordId) >> 22n) % 6n);
  const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;

  let result = {
    avatarUrl: defaultUrl,
    avatarDecorationUrl: null,
    bannerUrl: null,
    nameplateUrl: null,
    username: null
  };

  // 2. Try Discord Bot API if token is configured
  const token = process.env.DISCORD_BOT_TOKEN;
  if (token && token !== '397742357379809291') {
    try {
      const res = await fetch(`https://discord.com/api/v9/users/${discordId}`, {
        headers: { 'Authorization': `Bot ${token}` }
      });
      if (res.ok) {
        const d = await res.json();
        if (d.avatar) {
          const ext = d.avatar.startsWith('a_') ? 'gif' : 'png';
          result.avatarUrl = `https://cdn.discordapp.com/avatars/${discordId}/${d.avatar}.${ext}?size=128`;
        }
        if (d.avatar_decoration_data && d.avatar_decoration_data.asset) {
          result.avatarDecorationUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${d.avatar_decoration_data.asset}.png`;
        }
        if (d.banner) {
          const ext = d.banner.startsWith('a_') ? 'gif' : 'png';
          result.bannerUrl = `https://cdn.discordapp.com/banners/${discordId}/${d.banner}.${ext}?size=256`;
        }
        result.username = d.username;
        discordUserCache.set(discordId, { data: result, timestamp: Date.now() });
        return result;
      }
    } catch (e) {
      console.error('[DISCORD_BOT_FETCH_ERR]', e.message);
    }
  }

  // 3. Fallback: Public Discord Resolver (japi.rest)
  try {
    const japiRes = await fetch(`https://japi.rest/discord/v1/user/${discordId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    if (japiRes.ok) {
      const japiJson = await japiRes.json();
      if (japiJson && japiJson.data) {
        const jd = japiJson.data;
        if (jd.avatarURL) {
          result.avatarUrl = jd.avatarURL;
        } else if (jd.avatar) {
          const ext = jd.avatar.startsWith('a_') ? 'gif' : 'png';
          result.avatarUrl = `https://cdn.discordapp.com/avatars/${discordId}/${jd.avatar}.${ext}?size=128`;
        }
        if (jd.avatar_decoration_data && jd.avatar_decoration_data.asset) {
          result.avatarDecorationUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${jd.avatar_decoration_data.asset}.png`;
        }
        if (jd.bannerURL) result.bannerUrl = jd.bannerURL;
        result.username = jd.username || jd.tag;

        discordUserCache.set(discordId, { data: result, timestamp: Date.now() });
        return result;
      }
    }
  } catch (e) {}

  // 4. Fallback: Lanyard
  try {
    const lRes = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`);
    if (lRes.ok) {
      const lJson = await lRes.json();
      if (lJson.success && lJson.data && lJson.data.discord_user) {
        const ld = lJson.data.discord_user;
        if (ld.avatar) {
          const ext = ld.avatar.startsWith('a_') ? 'gif' : 'png';
          result.avatarUrl = `https://cdn.discordapp.com/avatars/${discordId}/${ld.avatar}.${ext}?size=128`;
        }
        if (ld.avatar_decoration_data && ld.avatar_decoration_data.asset) {
          result.avatarDecorationUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${ld.avatar_decoration_data.asset}.png`;
        }
        result.username = ld.username;
        discordUserCache.set(discordId, { data: result, timestamp: Date.now() });
        return result;
      }
    }
  } catch (e) {}

  // 5. Fallback: Database
  try {
    const dbUser = await findOne(users, { discord_id: discordId });
    if (dbUser && dbUser.discord_avatar) {
      const ext = dbUser.discord_avatar.startsWith('a_') ? 'gif' : 'png';
      result.avatarUrl = `https://cdn.discordapp.com/avatars/${discordId}/${dbUser.discord_avatar}.${ext}?size=128`;
    }
  } catch (e) {}

  discordUserCache.set(discordId, { data: result, timestamp: Date.now() });
  return result;
}

const handleDiscordAvatarRedirect = async (req, res) => {
  const discordId = req.params.id;
  if (!/^\d{17,20}$/.test(discordId)) {
    return res.redirect('https://cdn.discordapp.com/embed/avatars/0.png');
  }

  const data = await fetchDiscordUserData(discordId);
  if (data && data.avatarUrl) {
    return res.redirect(data.avatarUrl);
  }
  const index = Number((BigInt(discordId) >> 22n) % 6n);
  return res.redirect(`https://cdn.discordapp.com/embed/avatars/${index}.png`);
};

const handleDiscordUserJson = async (req, res) => {
  const discordId = req.params.id;
  if (!/^\d{17,20}$/.test(discordId)) {
    return res.status(400).json({ error: 'ID Discord invalide' });
  }

  const data = await fetchDiscordUserData(discordId);
  return res.json(data || {
    avatarUrl: `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(discordId) >> 22n) % 6n)}.png`,
    avatarDecorationUrl: null,
    bannerUrl: null,
    nameplateUrl: null,
    username: null
  });
};

router.get('/discord-avatar/:id', handleDiscordAvatarRedirect);
router.get('/auth/discord-avatar/:id', handleDiscordAvatarRedirect);

router.get('/discord-user/:id', handleDiscordUserJson);
router.get('/auth/discord-user/:id', handleDiscordUserJson);


// ----------------------------
// GET /api/products (Public)
// ----------------------------
router.get('/products', async (req, res) => {
  try {
    const allProducts = await find(products, {});
    const ORDER = ['ghost_lua', 'ghost_vip'];
    allProducts.sort((a, b) => {
      const ai = ORDER.indexOf(a.id);
      const bi = ORDER.indexOf(b.id);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
    return res.json({ products: allProducts });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur lors de la récupération des produits.' });
  }
});

// ----------------------------
// GET /api/mirage/config (Public)
// ----------------------------
router.get('/mirage/config', async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig } = require('../db');
    let config = await findOne(mirageConfig, { targetKey });
    if (!config && targetKey !== 'global') {
      config = await findOne(mirageConfig, { targetKey: 'global' });
    }
    if (!config) {
      config = {
        targetKey: 'global',
        theme: 'Ghost Neon',
        r: 168, g: 85, b: 247, hex: '#a855f7',
        banner_url: 'https://i.imgur.com/tg5UQQ9.jpeg',
        title: 'GHOST',
        hide_title: false,
        font: 0,
        border_style: 'anim'
      };
    }
    return res.json({ ok: true, config });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erreur serveur.' });
  }
});

// ----------------------------
// GET /api/mirage/banner.png (Public)
// ----------------------------
router.get('/mirage/banner.png', async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig } = require('../db');
    let config = await findOne(mirageConfig, { targetKey });
    if (!config && targetKey !== 'global') {
      config = await findOne(mirageConfig, { targetKey: 'global' });
    }
    const defaultBanner = 'https://i.imgur.com/tg5UQQ9.jpeg';
    let bannerUrl = (config && config.banner_url) ? config.banner_url : defaultBanner;

    // Filter out known deleted / removed imgur URLs
    if (bannerUrl.includes('7YVfT6X') || bannerUrl.includes('6U8pT9S') || bannerUrl.includes('vH4v9Z0') || bannerUrl.includes('5J3mD8N') || bannerUrl.includes('removed.png')) {
      bannerUrl = defaultBanner;
    }

    if (bannerUrl.startsWith('data:image/')) {
      const parts = bannerUrl.split(',');
      const meta = parts[0];
      const base64Data = parts[1];
      const mime = meta.split(';')[0].replace('data:', '') || 'image/jpeg';
      const buffer = Buffer.from(base64Data, 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.send(buffer);
    }

    try {
      const resp = await fetch(bannerUrl);
      if (resp.ok && !resp.url.includes('removed.png')) {
        const ab = await resp.arrayBuffer();
        const buffer = Buffer.from(ab);
        if (buffer.length > 1000) {
          res.setHeader('Content-Type', resp.headers.get('content-type') || 'image/jpeg');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Access-Control-Allow-Origin', '*');
          return res.send(buffer);
        }
      }
    } catch (e) {
      console.error('Error fetching banner remote URL:', e);
    }

    // Fallback directly to binary buffer of default banner (never redirect)
    try {
      const defResp = await fetch(defaultBanner);
      if (defResp.ok) {
        const ab = await defResp.arrayBuffer();
        const buffer = Buffer.from(ab);
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Access-Control-Allow-Origin', '*');
        return res.send(buffer);
      }
    } catch (e) {
      console.error('Error fetching default banner:', e);
    }

    return res.status(500).send('Banner not available');
  } catch (err) {
    console.error('Error serving banner:', err);
    return res.status(500).send('Error');
  }
});

// ----------------------------
// GET /api/mirage/get_theme (Public)
// ----------------------------
router.get('/mirage/get_theme', async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig } = require('../db');
    let config = await findOne(mirageConfig, { targetKey });
    if (!config && targetKey !== 'global') {
      config = await findOne(mirageConfig, { targetKey: 'global' });
    }
    if (!config) {
      config = {
        theme: 'Mirage Cloud',
        r: 0, g: 112, b: 243, hex: '#0070f3',
        title: 'NEGRO',
        hide_title: false,
        font: 0,
        mirage_font: "'Orbitron', sans-serif",
        mirage_style: 'neon',
        mirage_size: 28,
        mirage_spacing: 1,
        mirage_pos: 'center',
        mirage_hidden: false
      };
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.json({
      theme: config.theme || 'Mirage Cloud',
      r: Number(config.r) ?? 0,
      g: Number(config.g) ?? 112,
      b: Number(config.b) ?? 243,
      hex: config.hex || '#0070f3',
      title: config.title || 'NEGRO',
      hide_title: !!config.hide_title,
      font: Number(config.font) || 0,
      mirage_font: config.mirage_font || "'Orbitron', sans-serif",
      mirage_style: config.mirage_style || 'neon',
      mirage_size: Number(config.mirage_size || 28),
      mirage_spacing: Number(config.mirage_spacing !== undefined ? config.mirage_spacing : 1),
      mirage_pos: config.mirage_pos || 'center',
      mirage_hidden: !!config.mirage_hidden
    });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// ----------------------------
// POST /api/mirage/config (Public / Semi-Public with key or global)
// ----------------------------
router.post('/mirage/config', async (req, res) => {
  try {
    const {
      targetKey = 'global', theme, r, g, b, hex, banner_url, raw_banner_url,
      title, hide_title, font, border_style,
      mirage_font, mirage_style, mirage_size, mirage_spacing, mirage_pos, mirage_hidden, mirage_aura
    } = req.body;
    const cleanTarget = String(targetKey).trim();
    const { mirageConfig, update, insert } = require('../db');

    let cleanBannerUrl = (banner_url || 'https://i.imgur.com/tg5UQQ9.jpeg').trim();
    if (cleanBannerUrl.includes('7YVfT6X') || cleanBannerUrl.includes('6U8pT9S') || cleanBannerUrl.includes('vH4v9Z0') || cleanBannerUrl.includes('5J3mD8N') || cleanBannerUrl.includes('removed.png')) {
      cleanBannerUrl = 'https://i.imgur.com/tg5UQQ9.jpeg';
    }

    const data = {
      targetKey: cleanTarget,
      theme: theme || 'Custom',
      r: Number(r !== undefined ? r : 0),
      g: Number(g !== undefined ? g : 112),
      b: Number(b !== undefined ? b : 243),
      hex: hex || '#0070f3',
      banner_url: cleanBannerUrl,
      raw_banner_url: raw_banner_url || cleanBannerUrl,
      title: title || 'NEGRO',
      hide_title: Boolean(hide_title),
      font: Number(font || 0),
      border_style: border_style || 'anim',
      mirage_font: mirage_font || "'Orbitron', sans-serif",
      mirage_style: mirage_style || 'neon',
      mirage_size: Number(mirage_size || 28),
      mirage_spacing: Number(mirage_spacing !== undefined ? mirage_spacing : 1),
      mirage_pos: mirage_pos || 'center',
      mirage_hidden: Boolean(mirage_hidden),
      mirage_aura: mirage_aura !== undefined ? Boolean(mirage_aura) : true,
      updated_at: new Date().toISOString()
    };

    const existing = await findOne(mirageConfig, { targetKey: cleanTarget });
    if (existing) {
      await update(mirageConfig, { targetKey: cleanTarget }, { $set: data });
    } else {
      await insert(mirageConfig, data);
    }

    return res.json({ ok: true, message: 'Configuration Mirage Cloud enregistrée avec succès !', config: data });
  } catch (err) {
    console.error('[MIRAGE_CONFIG_POST_ERR]', err);
    return res.status(500).json({ ok: false, error: 'Erreur serveur.' });
  }
});

// ----------------------------
// POST /api/promocodes/validate (Public)
// ----------------------------
router.post('/promocodes/validate', async (req, res) => {
  const { code, productId, productName, price } = req.body;
  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: 'Code promo requis.' });
  }

  try {
    const cleanCode = code.trim().toUpperCase();
    const promo = await findOne(promocodes, { code: cleanCode });
    if (!promo) {
      return res.status(404).json({ error: 'Code promo invalide.' });
    }

    if (promo.active === false) {
      return res.status(400).json({ error: 'Ce code promo est temporairement désactivé.' });
    }

    if (promo.expiry_date) {
      const now = new Date();
      const expiry = new Date(promo.expiry_date);
      // Include the entire day of expiry
      expiry.setHours(23, 59, 59, 999);
      if (now > expiry) {
        return res.status(410).json({ error: 'Ce code promo a expiré.' });
      }
    }

    if (promo.max_uses !== null && promo.max_uses !== undefined && Number(promo.uses) >= Number(promo.max_uses)) {
      return res.status(410).json({ error: 'Ce code promo a atteint sa limite maximale d\'utilisations.' });
    }

    // Check target product restriction if specified
    if (promo.target_product && promo.target_product !== 'all') {
      const currentProd = (productId || productName || '').toLowerCase();
      const target = promo.target_product.toLowerCase();
      const matches = currentProd.includes(target) || target.includes(currentProd);
      if (!matches) {
        const readableTarget = promo.target_product_name || promo.target_product;
        return res.status(400).json({ error: `Ce code promo est réservé au produit "${readableTarget}".` });
      }
    }

    // Check minimum cart amount
    const parsedPrice = price ? parseFloat(price) : null;
    if (promo.min_amount && parsedPrice !== null && parsedPrice < Number(promo.min_amount)) {
      return res.status(400).json({ error: `Ce code promo nécessite un montant d'achat minimum de ${Number(promo.min_amount).toFixed(2)} €.` });
    }

    // Calculate discount
    let discountAmount = 0;
    let finalPrice = parsedPrice;
    if (parsedPrice !== null) {
      if (promo.type === 'percentage') {
        discountAmount = Math.round((parsedPrice * (Number(promo.value) / 100)) * 100) / 100;
      } else {
        discountAmount = Math.min(parsedPrice, Number(promo.value));
      }
      finalPrice = Math.max(0, Math.round((parsedPrice - discountAmount) * 100) / 100);
    }

    return res.json({
      valid: true,
      promocode: {
        code: promo.code,
        type: promo.type,
        value: promo.value,
        target_product: promo.target_product || 'all',
        min_amount: promo.min_amount || null,
        discount_amount: discountAmount,
        final_price: finalPrice
      }
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur lors de la validation du code promo.' });
  }
});

// ----------------------------
// ----------------------------
// POST /api/payments/register-note
// Enregistre la note PayPal en attente pour le polling
// ----------------------------
router.post('/payments/register-note', verifyToken, async (req, res) => {
  const { note, productName, pricePaid, durationDays } = req.body;
  if (!note) return res.status(400).json({ error: 'Note requise.' });
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    if (productName && productName.toUpperCase().includes('VIP')) {
      if (!['user', 'vip', 'admin'].includes(user.role)) {
        return res.status(403).json({ error: 'Vous devez posséder le Ghost Lua pour acheter le grade VIP.' });
      }
    }

    let parsedDuration = null;
    if (durationDays !== undefined && durationDays !== null && durationDays !== '') {
      parsedDuration = Number(durationDays);
      if (isNaN(parsedDuration)) parsedDuration = null;
    } else if (productName) {
      const lowerName = productName.toLowerCase();
      if (lowerName.includes('1 jour') || lowerName.includes('1jour') || lowerName.includes('(1d)')) parsedDuration = 1;
      else if (lowerName.includes('7 jour') || lowerName.includes('7jour') || lowerName.includes('(7d)')) parsedDuration = 7;
      else if (lowerName.includes('30 jour') || lowerName.includes('30jour') || lowerName.includes('(30d)')) parsedDuration = 30;
    }

    await update(users, { _id: req.user.id }, {
      $set: { 
        paypal_pending_note: note.trim(), 
        paypal_pending_product: productName || 'Ghost Lua',
        paypal_pending_amount: pricePaid ? parseFloat(pricePaid).toFixed(2) : null,
        paypal_pending_duration_days: parsedDuration,
        paypal_confirmed: false 
      }
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

// ----------------------------
// GET /api/payments/check-stripe
// Vérifie si le paiement Stripe de l'utilisateur a été confirmé via Webhook
// ----------------------------
router.get('/payments/check-stripe', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.json({ confirmed: false });
    const hasKey = user.discord_key && user.discord_key.trim() !== '' && user.discord_key !== 'no_key' && user.discord_key !== 'none';
    if (user.has_paid || hasKey || user.role === 'admin' || user.pending_vip) {
      return res.json({ confirmed: true, key: user.discord_key, pending_vip: !!user.pending_vip });
    }
    return res.json({ confirmed: false });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

// ----------------------------
// GET /api/payments/check-note
// Vérifie si le paiement PayPal avec cette note a été confirmé
// ----------------------------
router.get('/payments/check-note', async (req, res) => {
  const { note } = req.query;
  if (!note) return res.status(400).json({ error: 'Note requise.' });
  try {
    const user = await findOne(users, { paypal_pending_note: note.trim() });
    if (!user) return res.json({ confirmed: false });
    if (user.paypal_confirmed || user.has_paid) {
      return res.json({ confirmed: true, pending_vip: !!user.pending_vip });
    }
    return res.json({ confirmed: false });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

// ----------------------------
// POST /api/admin/confirm-paypal
// Confirme manuellement un paiement PayPal depuis le panel admin
// ----------------------------
router.post('/admin/confirm-paypal', verifyToken, async (req, res) => {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Accès refusé.' });
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId requis.' });
  try {
    const user = await findOne(users, { _id: userId });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const productName = user.paypal_pending_product || 'Ghost Lua';
    const isVip = productName.toUpperCase().includes('VIP');

    const RAILWAY_API_URL = process.env.RAILWAY_API_URL || 'https://fpsbn-auth-production.up.railway.app';
    const RAILWAY_SECRET = process.env.RAILWAY_SECRET || 'Fpbsnlua095';
    let newKey = null;

    if (!isVip) {
      const durationDays = user.paypal_pending_duration_days || null;
      try {
        const response = await fetch(`${RAILWAY_API_URL}/generate`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count: 1, duration_days: durationDays, secret: RAILWAY_SECRET })
        });
        const data = await response.json();
        newKey = (data.codes && data.codes[0]) || data.code || null;
      } catch(e) { console.error('[RAILWAY_KEYGEN_ERR]', e); }
    }

    const assignedRole = isVip ? (user.role === 'admin' ? 'admin' : 'vip') : (user.role === 'admin' ? 'admin' : 'user');

    await update(users, { _id: user._id }, {
      $set: {
        has_paid: true,
        paid_at: new Date().toISOString(),
        paypal_confirmed: true,
        payment_method: 'paypal',
        role: assignedRole,
        pending_vip: isVip,
        ...(newKey ? { discord_key: newKey } : {})
      }
    });

    let amount = user.paypal_pending_amount || null;
    if (!amount) {
      const prod = await findOne(products, { name: productName }) || await findOne(products, { id: isVip ? 'ghost_vip' : 'ghost_lua' });
      amount = prod ? prod.price : (isVip ? '7.99' : '19.99');
    }

    await insert(auditLog, {
      user_id: user._id,
      action: 'payment_confirmed',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username,
      details: { 
        key_generated: newKey || user.discord_key || '', 
        method: 'paypal_manual',
        amount: amount,
        product: productName
      }
    });

    if (user.discord_id) {
      grantDiscordRole(user.discord_id, assignedRole, user.username).catch(console.error);
    }

    return res.json({ ok: true, message: 'Paiement confirmé.', key: newKey });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

// ----------------------------
// POST /api/payments/confirm
// Vérification d'un paiement existant (Sécurisé : ne génère plus de clé à la volée sans paiement)
// ----------------------------
router.post('/payments/confirm', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const paymentEmail = req.body.payment_email || user.payment_email || null;
    const paymentMethod = req.body.payment_method || user.payment_method || 'stripe';
    const productName = req.body.product_name || 'Ghost Lua';

    // Si le paiement a déjà été validé légitimement par Stripe Webhook ou PayPal Watcher
    const hasKey = user.discord_key && user.discord_key.trim() !== '' && user.discord_key !== 'no_key' && user.discord_key !== 'none';
    if (user.has_paid && hasKey) {
      if (paymentEmail && paymentEmail !== user.payment_email) {
        await update(users, { _id: user._id }, { $set: { payment_email: paymentEmail } });
      }

      if (paymentEmail && !user.payment_email_sent) {
        const shopId = user.shop_id || `GHOST-${(user._id || '').substring(0, 4).toUpperCase()}`;
        sendConfirmationEmail(paymentEmail, user.username, user.discord_key, productName, paymentMethod, shopId)
          .then(() => {
            update(users, { _id: user._id }, { $set: { payment_email_sent: true } }).catch(err => {
              console.error('[DB_UPDATE_ERROR] Failed to set payment_email_sent:', err);
            });
          })
          .catch(err => {
            console.error('[EMAIL_SEND_FAIL] Async send fail:', err);
          });
      }

      return res.json({
        confirmed: true,
        message: 'Votre clé de licence est active.',
        key: user.discord_key,
        already_had_key: true
      });
    }

    // Si l'utilisateur est en attente de création de sa clé VIP après paiement vérifié
    if (user.has_paid && user.pending_vip) {
      return res.json({
        confirmed: true,
        pending_vip: true,
        message: 'Paiement VIP confirmé ! Vous pouvez créer votre clé personnalisée.'
      });
    }

    // Le paiement n'a pas encore été reçu/validé par le serveur
    return res.status(400).json({
      confirmed: false,
      error: 'Votre paiement est en attente de confirmation par notre passerelle sécurisée.'
    });
  } catch (err) {
    console.error('[PAYMENT_CONFIRM_ERR]', err);
    return res.status(500).json({ error: 'Erreur interne lors de la vérification du paiement.' });
  }
});

// ----------------------------
// POST /api/payments/create-vip-key
// Permet à un acheteur VIP vérifié de créer sa clé personnalisée après paiement
// ----------------------------
router.post('/payments/create-vip-key', verifyToken, async (req, res) => {
  const { customKey, confirmKey, paymentMethod, paymentEmail } = req.body;
  if (!customKey || typeof customKey !== 'string') {
    return res.status(400).json({ error: 'Veuillez renseigner une clé personnalisée.' });
  }

  const cleanKey = customKey.trim();
  const cleanConfirm = (confirmKey || '').trim();

  if (cleanKey.length < 2) {
    return res.status(400).json({ error: 'La clé VIP doit contenir au moins 2 caractères.' });
  }

  if (cleanKey.length > 32) {
    return res.status(400).json({ error: 'La clé VIP ne doit pas dépasser 32 caractères.' });
  }

  if (!/^[a-zA-Z0-9_\-\.]+$/.test(cleanKey)) {
    return res.status(400).json({ error: 'La clé ne peut contenir que des lettres, chiffres, tirets, underscores ou points.' });
  }

  if (cleanConfirm && cleanKey !== cleanConfirm) {
    return res.status(400).json({ error: 'La clé et la confirmation de la clé ne correspondent pas.' });
  }

  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    // SÉCURITÉ : Vérification que l'utilisateur a réellement payé pour le VIP
    const isAllowedVip = user.role === 'admin' || user.pending_vip === true || (user.has_paid && user.role === 'vip' && (!user.discord_key || user.discord_key.length >= 12));
    if (!isAllowedVip) {
      return res.status(403).json({ error: 'Vous devez acheter le grade VIP avant de pouvoir créer votre clé personnalisée.' });
    }

    // 1. Vérification de l'unicité locale (insensible à la casse)
    const keyRegex = new RegExp(`^${escapeRegex(cleanKey)}$`, 'i');
    const existingKeyUser = await findOne(users, { discord_key: { $regex: keyRegex } });
    if (existingKeyUser) {
      return res.status(409).json({ error: 'Cette clé VIP est déjà utilisée par un autre membre. Veuillez en choisir une autre.' });
    }

    // 2. Vérification et enregistrement sur l'API Railway
    const RAILWAY_API_URL = process.env.RAILWAY_API_URL || 'https://fpsbn-auth-production.up.railway.app';
    const RAILWAY_SECRET = process.env.RAILWAY_SECRET || 'Fpbsnlua095';

    // 2a. Pré-vérification de la présence de la clé sur Railway API /status
    try {
      const statusRes = await fetch(`${RAILWAY_API_URL}/status?secret=${encodeURIComponent(RAILWAY_SECRET)}`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        const codes = Object.keys(statusData.codes || {});
        const keyAlreadyExists = codes.some(c => c.toLowerCase() === cleanKey.toLowerCase());
        if (keyAlreadyExists) {
          return res.status(409).json({ error: 'Cette clé existe déjà sur le serveur d\'authentification. Veuillez en choisir une autre.' });
        }
      }
    } catch (statusErr) {
      console.warn('[RAILWAY_STATUS_PRECHECK_WARN]', statusErr);
    }

    // 2b. Création effective de la clé sur Railway API via POST /add
    try {
      const addRes = await fetch(`${RAILWAY_API_URL}/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanKey, duration_days: null, secret: RAILWAY_SECRET })
      });

      const addData = await addRes.json().catch(() => ({}));
      if (!addRes.ok || addData.ok === false || addData.reason === 'already_exists') {
        console.warn('[RAILWAY_VIP_KEY_ADD_REJECTED]', addRes.status, addData);
        if (addData.reason === 'already_exists' || addRes.status === 409 || addRes.status === 400 || (addData.error && addData.error.toLowerCase().includes('already'))) {
          return res.status(409).json({ error: 'Cette clé existe déjà sur le serveur d\'authentification. Veuillez en choisir une autre.' });
        }
        return res.status(500).json({ error: addData.error || 'Erreur lors de l\'enregistrement de la clé sur le serveur d\'authentification.' });
      }
    } catch (railwayErr) {
      console.error('[RAILWAY_VIP_KEY_ADD_ERR]', railwayErr);
      return res.status(500).json({ error: 'Impossible de contacter le serveur d\'authentification pour valider votre clé.' });
    }

    // 3. Mise à jour de l'utilisateur avec son rôle VIP et sa nouvelle clé (et effacement du flag pending_vip)
    const emailToSave = paymentEmail || user.payment_email || null;
    const methodToSave = paymentMethod || user.payment_method || 'stripe';
    const newRole = user.role === 'admin' ? 'admin' : 'vip';

    await update(users, { _id: user._id }, {
      $set: {
        discord_key: cleanKey,
        role: newRole,
        has_paid: true,
        pending_vip: false,
        paid_at: new Date().toISOString(),
        payment_method: methodToSave,
        ...(emailToSave ? { payment_email: emailToSave } : {})
      }
    });

    // 4. Log dans l'audit
    await insert(auditLog, {
      user_id: user._id,
      action: 'vip_custom_key_created',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: user.username,
      details: {
        key: cleanKey,
        role: newRole,
        method: methodToSave
      }
    });

    // 5. Attribution immédiate du rôle Discord VIP si discord_id est renseigné
    if (user.discord_id) {
      grantDiscordRole(user.discord_id, 'vip', user.username).catch(err => {
        console.error('[AUTO_VIP_ROLE_GRANT_ERR]', err);
      });
    }

    // 6. Envoi de l'email de confirmation
    if (emailToSave && !user.payment_email_sent) {
      const shopId = user.shop_id || `GHOST-${(user._id || '').substring(0, 4).toUpperCase()}`;
      sendConfirmationEmail(emailToSave, user.username, cleanKey, 'Ghost V.I.P', methodToSave, shopId)
        .then(() => {
          update(users, { _id: user._id }, { $set: { payment_email_sent: true } }).catch(() => {});
        })
        .catch(err => console.error('[EMAIL_SEND_ERR]', err));
    }

    return res.json({
      ok: true,
      message: 'Votre clé VIP personnalisée a été activée avec succès !',
      key: cleanKey,
      role: newRole
    });
  } catch (err) {
    console.error('[CREATE_VIP_KEY_ERR]', err);
    return res.status(500).json({ error: 'Erreur interne lors de la création de la clé VIP.' });
  }
});

// ----------------------------
// GET /api/me/discord-avatar
// ----------------------------
router.get('/me/discord-avatar', verifyToken, async (req, res) => {
  try {
    const user = await findOne(users, { _id: req.user.id });
    if (!user || !user.discord_id) {
      return res.json({ avatarUrl: null });
    }

    const token = process.env.DISCORD_BOT_TOKEN;
    if (token && token !== '397742357379809291') {
      const response = await fetch(`https://discord.com/api/v9/users/${user.discord_id}`, {
        headers: { 'Authorization': `Bot ${token}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        let avatarUrl = null;
        if (data.avatar) {
          const ext = data.avatar.startsWith('a_') ? 'gif' : 'png';
          avatarUrl = `https://cdn.discordapp.com/avatars/${user.discord_id}/${data.avatar}.${ext}?size=128`;
        }
        let avatarDecorationUrl = null;
        if (data.avatar_decoration_data && data.avatar_decoration_data.asset) {
          avatarDecorationUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${data.avatar_decoration_data.asset}.png`;
        }
        let nameplateUrl = null;
        if (data.collectibles && data.collectibles.nameplate && data.collectibles.nameplate.asset) {
          let assetPath = data.collectibles.nameplate.asset;
          if (assetPath.endsWith('/')) {
            assetPath = assetPath.slice(0, -1);
          }
          nameplateUrl = `https://cdn.discordapp.com/assets/collectibles/${assetPath}/static.png`;
        }
        return res.json({ avatarUrl, avatarDecorationUrl, nameplateUrl });
      }
    }

    if (user.discord_avatar) {
      const ext = user.discord_avatar.startsWith('a_') ? 'gif' : 'png';
      const avatarUrl = `https://cdn.discordapp.com/avatars/${user.discord_id}/${user.discord_avatar}.${ext}?size=128`;
      return res.json({ avatarUrl, avatarDecorationUrl: null, nameplateUrl: null });
    }

    const defaultIdx = Number((BigInt(user.discord_id) >> 22n) % 6n);
    const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
    return res.json({ avatarUrl: defaultUrl, avatarDecorationUrl: null, nameplateUrl: null });
  } catch (err) {
    console.error('[AVATAR_FETCH_ERR]', err);
    return res.json({ avatarUrl: null, avatarDecorationUrl: null, nameplateUrl: null });
  }
});

// ----------------------------
// GET /api/mirage/config (Public)
// ----------------------------
router.get('/mirage/config', async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig } = require('../db');
    let config = await findOne(mirageConfig, { targetKey });
    if (!config && targetKey !== 'global') {
      config = await findOne(mirageConfig, { targetKey: 'global' });
    }
    if (!config) {
      config = {
        targetKey: 'global',
        theme: 'Ghost Neon',
        r: 168, g: 85, b: 247, hex: '#a855f7',
        banner_url: 'https://i.imgur.com/tg5UQQ9.jpeg',
        title: 'GHOST',
        hide_title: false,
        font: 0,
        border_style: 'anim'
      };
    }
    return res.json({ ok: true, config });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erreur serveur.' });
  }
});

module.exports = router;
