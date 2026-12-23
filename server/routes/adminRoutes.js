const express = require('express');
const { users, auditLog, products, promocodes, mirageConfig, find, findOne, update, remove, insert, count } = require('../db');
const { verifyToken, requireAdmin } = require('../auth');
const { grantDiscordRole } = require('../discord');
const { verifyRailwayKey } = require('../keyVerifier');

const router = express.Router();
router.use(verifyToken, requireAdmin);

// ----------------------------
// GET /api/admin/stats
// ----------------------------
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const weekStart  = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const dayStart   = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const [totalUsers, totalVIPs, totalAdmins, todayUsers, weekUsers, recentLogins] = await Promise.all([
      count(users,    { role: 'user' }),
      count(users,    { role: 'vip' }),
      count(users,    { role: 'admin' }),
      count(users,    { role: { $in: ['user', 'vip'] }, created_at: { $gte: todayStart } }),
      count(users,    { role: { $in: ['user', 'vip'] }, created_at: { $gte: weekStart } }),
      count(auditLog, { action: 'login', created_at: { $gte: dayStart } }),
    ]);

    return res.json({ totalUsers, totalVIPs, totalAdmins, todayUsers, weekUsers, recentLogins });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// GET /api/admin/users
// ----------------------------
router.get('/users', async (req, res) => {
  try {
    const allUsers = await find(users, {}, { created_at: -1 });
    const safe = allUsers.map(({ password, ...u }) => ({ ...u, id: u._id }));
    return res.json({ users: safe });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// DELETE /api/admin/users/:id
// ----------------------------
router.delete('/users/:id', async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id)
    return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' });

  try {
    const user = await findOne(users, { _id: id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    // Supprimer automatiquement la clé associée sur Railway si elle existe
    if (user.discord_key) {
      try {
        await railwayRequest('/delete', 'POST', { code: user.discord_key });
        console.log(`[USER_DELETE] Key ${user.discord_key} deleted from Railway for user ${user.username}`);
      } catch (err) {
        console.error(`[USER_DELETE_KEY_ERR] Failed to delete key ${user.discord_key} from Railway:`, err);
      }
    }

    await remove(users, { _id: id });

    const details = { target_user: user.username };
    if (user.discord_key) {
      details.deleted_key = user.discord_key;
    }
    await insert(auditLog, { 
      user_id: req.user.id, 
      action: 'admin_delete_user', 
      ip: req.ip, 
      created_at: new Date().toISOString(), 
      username: req.user.username,
      details
    });

    return res.json({ message: 'Utilisateur supprimé avec succès.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// PATCH /api/admin/users/:id/role
// ----------------------------
router.patch('/users/:id/role', async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  if (!['user', 'vip', 'admin'].includes(role))
    return res.status(400).json({ error: 'Rôle invalide (user, vip ou admin).' });
  if (id === req.user.id)
    return res.status(400).json({ error: 'Vous ne pouvez pas modifier votre propre rôle.' });

  try {
    const user = await findOne(users, { _id: id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    await update(users, { _id: id }, { $set: { role } });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_change_role',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { target_user: user.username, role }
    });

    return res.json({ message: `Rôle mis à jour : "${role}".` });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// PUT /api/admin/users/:id (Modification complète)
// ----------------------------
router.put('/users/:id', async (req, res) => {
  const { id } = req.params;
  const { username, discord_id, discord_key, role } = req.body;

  if (id === req.user.id)
    return res.status(400).json({ error: 'Vous ne pouvez pas modifier vos propres informations via ce panel.' });

  try {
    const user = await findOne(users, { _id: id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const updates = {};
    if (username !== undefined) {
      const u = username.trim();
      if (u.length < 3 || u.length > 32 || !/^[a-zA-Z0-9_.\-]+$/.test(u)) {
        return res.status(400).json({ error: 'Username invalide (3-32 chars, a-z/0-9/._-).' });
      }
      const existing = await findOne(users, { username: { $regex: new RegExp(`^${escapeRegex(u)}$`, 'i') }, _id: { $ne: id } });
      if (existing) return res.status(409).json({ error: 'Ce nom d\'utilisateur est déjà pris.' });
      updates.username = u;
    }

    if (discord_id !== undefined) {
      const did = discord_id.trim();
      if (!/^\d{17,20}$/.test(did)) {
        return res.status(400).json({ error: 'Discord ID invalide (17-20 chiffres).' });
      }
      updates.discord_id = did;
    }

    if (discord_key !== undefined) {
      const dk = discord_key.trim();

      // Clé vide = retrait de la clé (le compte devient guest)
      if (dk === '') {
        updates.discord_key = '';
        updates.has_paid = false;
        updates.payment_method = null;
      } else if (dk !== user.discord_key) {
        const existingKey = await findOne(users, { discord_key: dk, _id: { $ne: id } });
        if (existingKey) return res.status(409).json({ error: 'Cette clé est déjà utilisée par un autre compte.' });

        // Vérification sur l'API Railway (sauf pour none/no_key)
        if (dk !== 'none' && dk !== 'no_key') {
          const railwayStatus = await verifyRailwayKey(dk, req.ip);
          if (!railwayStatus.ok) {
            const reason = railwayStatus.reason || 'invalid_code';
            if (reason === 'invalid_code') {
              return res.status(400).json({ error: "Cette clé n'existe pas sur le serveur d'authentification Railway." });
            }
            if (reason === 'expired') {
              return res.status(400).json({ error: "Cette clé a expiré sur le serveur d'authentification Railway." });
            }
            if (reason === 'network_error') {
              return res.status(400).json({ error: "Impossible de vérifier la clé pour l'instant (erreur de connexion au serveur d'authentification)." });
            }
          }
        }

        updates.discord_key = dk;
        updates.has_paid = true;
        updates.paid_at = new Date().toISOString();
        updates.payment_method = 'discord';
      }
    }

    if (role !== undefined) {
      if (!['user', 'vip', 'admin'].includes(role)) {
        return res.status(400).json({ error: 'Rôle invalide (user, vip ou admin).' });
      }
      updates.role = role;
    }

    // Force matching role based on key type for non-admin accounts
    const targetRole = updates.role !== undefined ? updates.role : user.role;
    const targetKey = updates.discord_key !== undefined ? updates.discord_key : user.discord_key;
    if (targetRole !== 'admin') {
      const cleanKey = targetKey ? targetKey.trim() : '';
      if (cleanKey !== '' && cleanKey !== 'none' && cleanKey !== 'no_key') {
        const isVip = cleanKey.length < 12;
        updates.role = isVip ? 'vip' : 'user';
      } else {
        updates.role = 'guest';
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

    await update(users, { _id: id }, { $set: updates });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_edit_user',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { 
        target_user: user.username, 
        updates: Object.keys(updates),
        changes: changes
      }
    });

    const activeDiscordId = updates.discord_id !== undefined ? updates.discord_id : user.discord_id;
    const activeDiscordKey = updates.discord_key !== undefined ? updates.discord_key : user.discord_key;

    if (activeDiscordId && activeDiscordKey && activeDiscordKey.trim() !== '') {
      const activeRole = updates.role !== undefined ? updates.role : user.role;
      grantDiscordRole(activeDiscordId, activeRole, user.username).catch(err => {
        console.error('[AUTO_ROLE_ADMIN_EDIT_ERROR]', err);
      });
    }

    return res.json({ message: 'Utilisateur mis à jour avec succès.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// GET /api/admin/users/:id/transactions
// ----------------------------
router.get('/users/:id/transactions', async (req, res) => {
  const { id } = req.params;
  try {
    const user = await findOne(users, { _id: id });
    if (!user) return res.status(404).json({ error: 'Utilisateur non trouvé.' });

    const allLogs = await find(auditLog, {}, { created_at: -1 });

    const userLogs = allLogs.filter(log => {
      if (log.user_id === user._id) return true;
      if (log.details && log.details.target_user === user.username) return true;
      if (log.details && Array.isArray(log.details.target_users) && log.details.target_users.includes(user.username)) return true;
      return false;
    });

    const transactionActions = [
      'payment_confirmed',
      'admin_dissociate_key_on_delete',
      'admin_delete_multiple_keys',
      'key_ip_reset'
    ];

    const transactions = userLogs
      .filter(log => transactionActions.includes(log.action))
      .map(log => ({
        id: log._id,
        action: log.action,
        created_at: log.created_at,
        ip: log.ip,
        details: log.details || {}
      }));

    return res.json({ transactions });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// GET /api/admin/logs
// ----------------------------
router.get('/logs', async (req, res) => {
  try {
    const logs = await find(auditLog, {}, { created_at: -1 });
    return res.json({ logs: logs.slice(0, 100) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// GET /api/admin/products
// ----------------------------
router.get('/products', async (req, res) => {
  try {
    const allProducts = await find(products, {});
    return res.json({ products: allProducts });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// POST /api/admin/products
// ----------------------------
router.post('/products', async (req, res) => {
  try {
    const newProduct = req.body;
    if (!newProduct.id) {
      newProduct.id = 'prod_' + Math.random().toString(36).substring(2, 9);
    }
    await insert(products, newProduct);
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_add_product',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { product_id: newProduct.id, name: newProduct.name, price: newProduct.price }
    });
    return res.json({ message: 'Produit ajouté.', product: newProduct });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// PUT /api/admin/products/:id
// ----------------------------
router.put('/products/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const updates = req.body;
    delete updates._id; // avoid updating nedb internal id
    
    await update(products, { id }, { $set: updates });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_edit_product',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { product_id: id, name: updates.name, updates: Object.keys(updates) }
    });
    return res.json({ message: 'Produit mis à jour.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// DELETE /api/admin/products/:id
// ----------------------------
router.delete('/products/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await remove(products, { id });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_delete_product',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { product_id: id }
    });
    return res.json({ message: 'Produit supprimé.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

function escapeRegex(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

// ─── PROXY RAILWAY API ────────────────────────────────────────────────────────
const RAILWAY_API_URL = process.env.RAILWAY_API_URL || 'https://fpsbn-auth-production.up.railway.app';
const RAILWAY_SECRET = process.env.RAILWAY_SECRET || 'Fpbsnlua095';

async function railwayRequest(endpoint, method = 'GET', body = null) {
  let url = `${RAILWAY_API_URL}${endpoint}`;
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json'
    }
  };
  if (method === 'GET') {
    const separator = url.includes('?') ? '&' : '?';
    url += `${separator}secret=${encodeURIComponent(RAILWAY_SECRET)}`;
  } else if (body) {
    options.body = JSON.stringify({ ...body, secret: RAILWAY_SECRET });
  }
  
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`Railway API returned status ${response.status}`);
  }
  return await response.json();
}

// GET status (codes, banned_ips, logs)
router.get('/railway/status', async (req, res) => {
  try {
    const data = await railwayRequest('/status', 'GET');
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Impossible de joindre le serveur Railway.' });
  }
});

// POST generate keys
router.post('/railway/generate', async (req, res) => {
  const { count, duration_days } = req.body;
  try {
    const data = await railwayRequest('/generate', 'POST', { count, duration_days });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_generate_keys',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { count, duration_days }
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de génération sur Railway.' });
  }
});

// POST add manual key
router.post('/railway/add', async (req, res) => {
  const { code, duration_days } = req.body;
  try {
    const data = await railwayRequest('/add', 'POST', { code, duration_days });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_add_key',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code, duration_days }
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur d\'ajout sur Railway.' });
  }
});

// POST delete key
router.post('/railway/delete', async (req, res) => {
  const { code } = req.body;
  try {
    const data = await railwayRequest('/delete', 'POST', { code });
    
    // Log key deletion globally
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_delete_key',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code }
    });

    // Dissocier automatiquement l'utilisateur ayant cette clé localement
    const userToDissociate = await findOne(users, { discord_key: code });
    if (userToDissociate) {
      const updates = {
        discord_key: '',
        has_paid: false,
        payment_method: ''
      };
      if (userToDissociate.role !== 'admin') {
        updates.role = 'guest';
      }
      await update(users, { _id: userToDissociate._id }, { $set: updates });
      await insert(auditLog, {
        user_id: req.user.id, // L'admin effectuant la suppression
        action: 'admin_dissociate_key_on_delete',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: req.user.username,
        details: { code, target_user: userToDissociate.username }
      });
    }

    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de suppression sur Railway.' });
  }
});

// POST delete multiple keys
router.post('/railway/delete-multiple', async (req, res) => {
  const { codes } = req.body;
  if (!Array.isArray(codes) || codes.length === 0) {
    return res.status(400).json({ error: 'Aucune clé fournie.' });
  }

  try {
    const results = [];
    const dissociatedUsers = [];

    for (const code of codes) {
      try {
        await railwayRequest('/delete', 'POST', { code });
        results.push({ code, status: 'deleted' });

        // Dissocier l'utilisateur localement
        const userToDissociate = await findOne(users, { discord_key: code });
        if (userToDissociate) {
          const updates = {
            discord_key: '',
            has_paid: false,
            payment_method: ''
          };
          if (userToDissociate.role !== 'admin') {
            updates.role = 'guest';
          }
          await update(users, { _id: userToDissociate._id }, { $set: updates });
          dissociatedUsers.push(userToDissociate.username);
        }
      } catch (err) {
        console.error(`[RAILWAY_MULTI_DELETE_ERR] Failed to delete ${code}:`, err);
        results.push({ code, status: 'failed', error: err.message || 'Erreur Railway' });
      }
    }

    if (results.some(r => r.status === 'deleted')) {
      const deletedCodes = results.filter(r => r.status === 'deleted').map(r => r.code);
      await insert(auditLog, {
        user_id: req.user.id,
        action: 'admin_delete_multiple_keys',
        ip: req.ip,
        created_at: new Date().toISOString(),
        username: req.user.username,
        details: { codes: deletedCodes, target_users: dissociatedUsers }
      });
    }

    return res.json({ message: 'Traitement des suppressions terminé.', results });
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(500).json({ error: 'Erreur interne lors de la suppression groupée.' });
  }
});

// POST reset key lock IP
router.post('/railway/reset', async (req, res) => {
  const { code } = req.body;
  try {
    const data = await railwayRequest('/reset', 'POST', { code });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_reset_key',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code }
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de reset sur Railway.' });
  }
});

// POST reset-all keys
router.post('/railway/reset-all', async (req, res) => {
  try {
    const data = await railwayRequest('/reset-all', 'POST');
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_reset_all_keys',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de reset global sur Railway.' });
  }
});

// POST ban IP
router.post('/railway/ban', async (req, res) => {
  const { ip } = req.body;
  try {
    const data = await railwayRequest('/ban-ip', 'POST', { ip });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_ban_ip',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { banned_ip: ip }
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de bannissement IP sur Railway.' });
  }
});

// POST unban IP
router.post('/railway/unban', async (req, res) => {
  const { ip } = req.body;
  try {
    const data = await railwayRequest('/unban-ip', 'POST', { ip });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_unban_ip',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { unbanned_ip: ip }
    });
    return res.json(data);
  } catch (err) {
    console.error('[RAILWAY_PROXY_ERR]', err);
    return res.status(502).json({ error: 'Erreur de débannissement IP sur Railway.' });
  }
});

// ----------------------------
// ----------------------------
// GET /api/admin/promocodes
// ----------------------------
router.get('/promocodes', async (req, res) => {
  try {
    const allPromo = await find(promocodes, {}, { created_at: -1 });
    const now = new Date();

    // Compute live status helper
    const enriched = allPromo.map(p => {
      let status = 'active';
      let statusLabel = 'Actif';
      let statusColor = '#10b981';

      if (p.active === false) {
        status = 'disabled';
        statusLabel = 'Désactivé';
        statusColor = '#94a3b8';
      } else if (p.expiry_date && new Date(p.expiry_date) < now) {
        status = 'expired';
        statusLabel = 'Expiré';
        statusColor = '#f59e0b';
      } else if (p.max_uses !== null && p.max_uses !== undefined && Number(p.uses) >= Number(p.max_uses)) {
        status = 'depleted';
        statusLabel = 'Épuisé';
        statusColor = '#ef4444';
      }

      return {
        ...p,
        status,
        statusLabel,
        statusColor
      };
    });

    return res.json({ promocodes: enriched });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// POST /api/admin/promocodes
// ----------------------------
router.post('/promocodes', async (req, res) => {
  try {
    const { code, type, value, max_uses, expiry_date, target_product, min_amount, active } = req.body;
    if (!code || !type || value === undefined) {
      return res.status(400).json({ error: 'Champs obligatoires manquants (code, type, valeur).' });
    }
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length < 2 || cleanCode.length > 32 || !/^[A-Z0-9_\-]+$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Code invalide (2-32 caractères alphanumériques).' });
    }

    const numValue = Number(value);
    if (isNaN(numValue) || numValue <= 0) {
      return res.status(400).json({ error: 'La valeur de la réduction doit être un nombre positif.' });
    }
    if (type === 'percentage' && numValue > 100) {
      return res.status(400).json({ error: 'Le pourcentage ne peut pas dépasser 100%.' });
    }

    const existing = await findOne(promocodes, { code: cleanCode });
    if (existing) {
      return res.status(409).json({ error: 'Ce code promotionnel existe déjà.' });
    }

    const newPromo = {
      code: cleanCode,
      type: type === 'fixed' ? 'fixed' : 'percentage',
      value: numValue,
      max_uses: max_uses ? Number(max_uses) : null,
      uses: 0,
      expiry_date: expiry_date || null,
      target_product: target_product || 'all',
      min_amount: min_amount ? Number(min_amount) : null,
      active: active !== false,
      created_at: new Date().toISOString()
    };

    const saved = await insert(promocodes, newPromo);
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_add_promocode',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code: cleanCode, discount: numValue, type, target_product }
    });
    return res.json({ message: 'Code promotionnel créé avec succès.', promocode: saved });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// PUT /api/admin/promocodes/:id
// ----------------------------
router.put('/promocodes/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { code, type, value, max_uses, expiry_date, target_product, min_amount, active } = req.body;
    const cleanCode = code ? code.trim().toUpperCase() : undefined;
    
    if (cleanCode) {
      const existing = await findOne(promocodes, { code: cleanCode, _id: { $ne: id } });
      if (existing) {
        return res.status(409).json({ error: 'Ce code promotionnel existe déjà.' });
      }
    }

    const numValue = value !== undefined ? Number(value) : undefined;
    if (numValue !== undefined && (isNaN(numValue) || numValue <= 0)) {
      return res.status(400).json({ error: 'La valeur de la réduction doit être un nombre positif.' });
    }
    if (type === 'percentage' && numValue > 100) {
      return res.status(400).json({ error: 'Le pourcentage ne peut pas dépasser 100%.' });
    }

    const updates = {
      ...(cleanCode ? { code: cleanCode } : {}),
      ...(type ? { type } : {}),
      ...(numValue !== undefined ? { value: numValue } : {}),
      max_uses: max_uses ? Number(max_uses) : null,
      expiry_date: expiry_date || null,
      target_product: target_product || 'all',
      min_amount: min_amount ? Number(min_amount) : null,
      ...(active !== undefined ? { active: Boolean(active) } : {})
    };

    await update(promocodes, { _id: id }, { $set: updates });
    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_edit_promocode',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code: cleanCode, updates }
    });
    return res.json({ message: 'Code promotionnel mis à jour avec succès.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// PATCH /api/admin/promocodes/:id/toggle
// ----------------------------
router.patch('/promocodes/:id/toggle', async (req, res) => {
  const { id } = req.params;
  try {
    const promo = await findOne(promocodes, { _id: id });
    if (!promo) return res.status(404).json({ error: 'Code promo non trouvé.' });

    const newStatus = promo.active === false ? true : false;
    await update(promocodes, { _id: id }, { $set: { active: newStatus } });

    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_toggle_promocode',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { code: promo.code, active: newStatus }
    });

    return res.json({ message: `Code promo ${newStatus ? 'activé' : 'désactivé'}.`, active: newStatus });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// DELETE /api/admin/promocodes/:id
// ----------------------------
router.delete('/promocodes/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const promo = await findOne(promocodes, { _id: id });
    if (!promo) return res.status(404).json({ error: 'Code promo non trouvé.' });

    await remove(promocodes, { _id: id });
    await insert(auditLog, { user_id: req.user.id, action: 'admin_delete_promocode', ip: req.ip, created_at: new Date().toISOString(), username: req.user.username, details: { code: promo.code } });
    return res.json({ message: 'Code promotionnel supprimé avec succès.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erreur interne.' });
  }
});

// ----------------------------
// GET /api/admin/mirage/config
// Récupère la config Mirage (globale ou par targetKey)
// ----------------------------
router.get('/mirage/config', async (req, res) => {
  try {
    const targetKey = (req.query.targetKey || 'global').trim();
    let config = await findOne(mirageConfig, { targetKey });
    
    // Si pas de config spécifique pour cette clé, chercher le fallback 'global'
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
        border_style: 'anim',
        mirage_font: "'Orbitron', sans-serif",
        mirage_style: 'neon',
        mirage_size: 28,
        mirage_spacing: 1,
        mirage_pos: 'center',
        mirage_hidden: false,
        updated_at: new Date().toISOString()
      };
    }

    // Récupérer la liste des utilisateurs ayant une clé pour le sélecteur
    const allUsers = await find(users, { discord_key: { $exists: true, $ne: '' } });
    const keysList = allUsers
      .filter(u => u.discord_key && u.discord_key !== 'no_key' && u.discord_key !== 'none')
      .map(u => ({
        username: u.username,
        role: u.role,
        key: u.discord_key
      }));

    return res.json({ config, keysList });
  } catch (err) {
    console.error('[MIRAGE_CONFIG_GET_ERR]', err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

// ----------------------------
// POST /api/admin/mirage/config
// Sauvegarde la config Mirage (globale ou pour une clé spécifique)
// ----------------------------
router.post('/mirage/config', async (req, res) => {
  try {
    const {
      targetKey = 'global', theme, r, g, b, hex, banner_url, raw_banner_url,
      title, hide_title, font, border_style,
      mirage_font, mirage_style, mirage_size, mirage_spacing, mirage_pos, mirage_hidden, mirage_aura
    } = req.body;
    const cleanTarget = String(targetKey).trim();

    let cleanBannerUrl = (banner_url || 'https://i.imgur.com/tg5UQQ9.jpeg').trim();
    if (cleanBannerUrl.includes('7YVfT6X') || cleanBannerUrl.includes('6U8pT9S') || cleanBannerUrl.includes('vH4v9Z0') || cleanBannerUrl.includes('5J3mD8N') || cleanBannerUrl.includes('removed.png')) {
      cleanBannerUrl = 'https://i.imgur.com/tg5UQQ9.jpeg';
    }

    const data = {
      targetKey: cleanTarget,
      theme: theme || 'Custom',
      r: Number(r !== undefined ? r : 168),
      g: Number(g !== undefined ? g : 85),
      b: Number(b !== undefined ? b : 247),
      hex: hex || '#a855f7',
      banner_url: cleanBannerUrl,
      raw_banner_url: raw_banner_url || cleanBannerUrl,
      title: title || 'GHOST',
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
      updated_at: new Date().toISOString(),
      updated_by: req.user.username
    };

    const existing = await findOne(mirageConfig, { targetKey: cleanTarget });
    if (existing) {
      await update(mirageConfig, { targetKey: cleanTarget }, { $set: data });
    } else {
      await insert(mirageConfig, data);
    }

    await insert(auditLog, {
      user_id: req.user.id,
      action: 'admin_mirage_config_update',
      ip: req.ip,
      created_at: new Date().toISOString(),
      username: req.user.username,
      details: { targetKey: cleanTarget, hex: data.hex, title: data.title }
    });

    return res.json({ ok: true, message: 'Configuration Mirage Cloud enregistrée avec succès !', config: data });
  } catch (err) {
    console.error('[MIRAGE_CONFIG_POST_ERR]', err);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
});

module.exports = router;
