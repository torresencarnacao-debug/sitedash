// ─── Shared Key Verification Helper ──────────────────────────────────────────
require('dotenv').config();

const RAILWAY_API_URL = process.env.RAILWAY_API_URL || 'https://fpsbn-auth-production.up.railway.app';
const RAILWAY_SECRET = process.env.RAILWAY_SECRET || 'Fpbsnlua095';

async function verifyRailwayKey(code, ip) {
  if (!code || typeof code !== 'string') {
    return { ok: false, reason: 'invalid_code' };
  }

  const cleanCode = code.trim();
  if (!cleanCode) {
    return { ok: false, reason: 'invalid_code' };
  }

  // Only allow test keys in explicit non-production test mode
  if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_KEYS === 'true') {
    if (cleanCode === 'test-key' || cleanCode.toUpperCase().startsWith('TEST-')) {
      return { ok: true };
    }
  }

  try {
    const response = await fetch(`${RAILWAY_API_URL}/status?secret=${encodeURIComponent(RAILWAY_SECRET)}`);
    
    // If Railway app is offline/deleted (Application not found), treat as network_error to block fake redeems
    if (response.status === 404) {
      console.error(`[SECURITY WARNING] Serveur Railway hors ligne (404). Accès refusé pour la clé: ${cleanCode}`);
      return { ok: false, reason: 'network_error' };
    }

    if (!response.ok) {
      throw new Error(`Railway status API returned status ${response.status}`);
    }

    const data = await response.json();
    if (data.codes && data.codes[cleanCode]) {
      const codeInfo = data.codes[cleanCode];
      // Vérifier si la clé est expirée
      if (codeInfo.expires_at && new Date(codeInfo.expires_at) < new Date()) {
        return { ok: false, reason: 'expired' };
      }
      return { ok: true };
    } else {
      return { ok: false, reason: 'invalid_code' };
    }
  } catch (err) {
    console.error('[RAILWAY_KEY_CHECK_ERROR]', err);
    return { ok: false, reason: 'network_error' };
  }
}

module.exports = {
  verifyRailwayKey
};
