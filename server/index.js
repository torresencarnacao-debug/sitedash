const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

// Init DB (runs schema + seed)
const db = require('./db');
const { findOne, update, users, auditLog } = db;

const authRoutes  = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paypalWatcher = require('./paypalMailWatcher');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Webhooks (Must be before express.json) ──────────────────────────────────
const webhookRoutes = require('./routes/webhookRoutes');
app.use('/api/webhooks', webhookRoutes);

// Trust reverse proxy (Railway, Cloudflare, Nginx)
app.set('trust proxy', true);

// ─── Security Headers Middleware ──────────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Helper to extract real client IP behind reverse proxies
function getClientIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp) return cfIp.trim();
  const realIp = req.headers['x-real-ip'];
  if (realIp) return realIp.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return String(req.ip || req.socket.remoteAddress || '127.0.0.1').trim();
}

// ─── Rate Limiter Middleware ───────────────────────────────────────────────────
const requestCounts = new Map();

// Periodic cleanup of rate-limiter map to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [ip, timestamps] of requestCounts.entries()) {
    const valid = timestamps.filter(t => now - t < 120 * 1000);
    if (valid.length === 0) {
      requestCounts.delete(ip);
    } else {
      requestCounts.set(ip, valid);
    }
  }
}, 60 * 1000);

function rateLimiter({ windowMs = 60 * 1000, max = 500, message = 'Trop de requêtes, veuillez réessayer plus tard.' }) {
  return (req, res, next) => {
    // Exempt Discord avatar/user proxies from counting towards rate limit
    const p = req.path || '';
    if (p.includes('/discord-avatar') || p.includes('/discord-user')) {
      return next();
    }

    const cleanIp = getClientIp(req);
    const now = Date.now();

    if (!requestCounts.has(cleanIp)) {
      requestCounts.set(cleanIp, []);
    }
    const timestamps = requestCounts.get(cleanIp).filter(time => now - time < windowMs);
    if (timestamps.length >= max) {
      return res.status(429).json({ error: message });
    }
    timestamps.push(now);
    requestCounts.set(cleanIp, timestamps);
    next();
  };
}

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Apply general rate limiter on API endpoints (Generous limit to avoid blocking admin/dashboard)
app.use('/api', rateLimiter({ windowMs: 60 * 1000, max: 500 }));

// Health check endpoint for Railway
app.get('/health', (req, res) => res.status(200).send('OK'));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '..', 'public')));

// ─── API Routes ────────────────────────────────────────────────────────────────
// Public Mirage Config endpoint (For FiveM Lua client query by key or fallback)
app.get('/api/mirage/config', async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig, findOne } = require('./db');
    let config = await findOne(mirageConfig, { targetKey });
    if (!config && targetKey !== 'global') {
      config = await findOne(mirageConfig, { targetKey: 'global' });
    }
    if (!config) {
      config = {
        targetKey: 'global',
        theme: 'Mirage Cloud',
        r: 0, g: 112, b: 243, hex: '#0070f3',
        banner_url: 'https://i.imgur.com/tg5UQQ9.jpeg',
        raw_banner_url: 'https://i.imgur.com/tg5UQQ9.jpeg',
        title: 'NEGRO',
        hide_title: false,
        font: 0,
        border_style: 'anim',
        mirage_font: "'Orbitron', sans-serif",
        mirage_style: 'neon',
        mirage_size: 28,
        mirage_spacing: 1,
        mirage_pos: 'center',
        mirage_hidden: false,
        mirage_aura: true
      };
    }
    return res.json({ ok: true, config });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erreur serveur.' });
  }
});

// FiveM In-game Banner Stream: returns raw PNG/JPEG buffer directly to Susano.LoadTextureFromBuffer
const handleMirageBanner = async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig, findOne } = require('./db');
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

    // Base64 Data URL (e.g. uploaded via Mirage Control Center)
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

    // Direct HTTP/HTTPS Image URL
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

    // Fallback directly to binary buffer of default banner (never redirect to avoid Susano 302 failure)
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
};
app.get('/api/mirage/banner.png', handleMirageBanner);
app.get('/banner.png', handleMirageBanner);

// FiveM In-game Theme JSON: matches Menu.LoadLocalTheme() expectations { r, g, b, hex, theme }
const handleMirageTheme = async (req, res) => {
  try {
    const targetKey = (req.query.key || req.query.code || 'global').trim();
    const { mirageConfig, findOne } = require('./db');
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
        font: 0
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
};
app.get('/api/mirage/get_theme', handleMirageTheme);
app.get('/get_theme', handleMirageTheme);

app.use('/api', authRoutes);
app.use('/api/admin', adminRoutes);

// ─── SPA Fallback ──────────────────────────────────────────────────────────────
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'dashboard.html'));
});
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
});
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ─── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Server running at http://localhost:${PORT}`);
  console.log(`📊 Dashboard  → http://localhost:${PORT}/dashboard`);
  console.log(`👑 Admin Panel → http://localhost:${PORT}/admin`);
  console.log(`🔑 Default Admin: admin / Admin@1234\n`);

  // ─── Surveillance PayPal Gmail ───────────────────────────────────────────────
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    setTimeout(() => {
      try {
        paypalWatcher.init({ findOne, update, users });
        paypalWatcher.startWatcher(
          process.env.GMAIL_USER,
          process.env.GMAIL_APP_PASSWORD
        );
      } catch (err) {
        console.error('[PAYPAL_WATCHER_START_ERROR]', err.message);
      }
    }, 5000);
  }
});
