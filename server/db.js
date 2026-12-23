const Datastore = require('@seald-io/nedb');
const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config();

const DB_DIR = path.join(__dirname, '..', 'data');

// ─── Collections ─────────────────────────────────────────────────────────────
const users = new Datastore({
  filename: path.join(DB_DIR, 'users.db'),
  autoload: true
});
const auditLog = new Datastore({
  filename: path.join(DB_DIR, 'audit.db'),
  autoload: true
});
const products = new Datastore({
  filename: path.join(DB_DIR, 'products.db'),
  autoload: true
});
const promocodes = new Datastore({
  filename: path.join(DB_DIR, 'promocodes.db'),
  autoload: true
});
const mirageConfig = new Datastore({
  filename: path.join(DB_DIR, 'mirage.db'),
  autoload: true
});

// ─── Indexes ─────────────────────────────────────────────────────────────────
users.ensureIndex({ fieldName: 'username', unique: true });
products.ensureIndex({ fieldName: 'id', unique: true });
promocodes.ensureIndex({ fieldName: 'code', unique: true });
mirageConfig.ensureIndex({ fieldName: 'targetKey', unique: true });

// ─── Promisified helpers ──────────────────────────────────────────────────────
function findOne(db, query) {
  return new Promise((resolve, reject) => {
    db.findOne(query, (err, doc) => { if (err) reject(err); else resolve(doc); });
  });
}
function find(db, query, sort = {}) {
  return new Promise((resolve, reject) => {
    let cursor = db.find(query);
    if (Object.keys(sort).length) cursor = cursor.sort(sort);
    cursor.exec((err, docs) => { if (err) reject(err); else resolve(docs); });
  });
}
function insert(db, doc) {
  return new Promise((resolve, reject) => {
    db.insert(doc, (err, newDoc) => { if (err) reject(err); else resolve(newDoc); });
  });
}
function update(db, query, update, options = {}) {
  return new Promise((resolve, reject) => {
    db.update(query, update, options, (err, n) => { if (err) reject(err); else resolve(n); });
  });
}
function remove(db, query, options = {}) {
  return new Promise((resolve, reject) => {
    db.remove(query, options, (err, n) => { if (err) reject(err); else resolve(n); });
  });
}
function count(db, query) {
  return new Promise((resolve, reject) => {
    db.count(query, (err, n) => { if (err) reject(err); else resolve(n); });
  });
}

// ─── Seed admin ───────────────────────────────────────────────────────────────
async function seedAdmin() {
  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@1234';

  const existing = await findOne(users, { role: 'admin' });
  if (!existing) {
    const hash = bcrypt.hashSync(adminPassword, 12);
    await insert(users, {
      username:    adminUsername,
      password:    hash,
      discord_id:  '000000000000000000',
      discord_key: 'admin-default-key',
      role:        'admin',
      created_at:  new Date().toISOString()
    });
    console.log(`[DB] Admin created → username: "${adminUsername}", password: "${adminPassword}"`);
  }

}

// ─── Seed Products ─────────────────────────────────────────────────────────────
async function seedProducts() {
  const prodCount = await count(products, {});
  if (prodCount === 0) {
    await insert(products, {
        id: 'ghost_lua',
        name: 'Ghost Lua',
        icon: 'fa-solid fa-ghost',
        image: 'ghost_lua.jpg',
        badge: 'Exclusif',
        category: 'utilities',
        frameworks: ['LUA', 'ONLINE', 'SUSANO'],
        shortDesc: 'Le LUA ultime pour Susano : un script spécialement conçu pour Susano.',
        longDesc: 'Ghost Lua est le cheat de référence conçu spécialement pour Susano et FiveM. Équipé d\'un bypass indétectable par la majorité des anti-cheats, il vous offre un contrôle absolu : ESP complet, Aimbot 3D, God Mode, Spawner d\'armes et de véhicules, ainsi qu\'un Trigger Executor puissant.',
        version: '2.4.0',
        escrow: 'Non',
        dependencies: 'Aucune',
        price: '19.99',
        stripeLink: 'https://buy.stripe.com/bJe6oJ50EceP1Vqbmz9Ve00',
        features: [
            'Aimbot 3D customisé, Silent Aim & ESP (Joueurs, Véhicules)',
            'Bypass des anti-cheats FiveM populaires',
            'God Mode complet, No Clip & Téléportations',
            'Support technique premium & mises à jour régulières'
        ]
    });
    console.log(`[DB] Default product (Ghost FiveM Menu) seeded.`);
  }

  // Ensure GHOST V.I.P is seeded
  const vipProduct = await findOne(products, { id: 'ghost_vip' });
  if (!vipProduct) {
    await insert(products, {
        id: 'ghost_vip',
        name: 'GHOST V.I.P',
        icon: 'fa-solid fa-crown',
        image: 'ghost_vip.jpg',
        badge: 'VIP',
        category: 'utilities',
        frameworks: ['FiveM', 'Role Discord', 'Options Menu'],
        shortDesc: 'Un rôle Discord unique avec des options exclusives supplémentaires sur le menu.',
        longDesc: 'GHOST V.I.P vous octroie un rôle Discord exclusif au sein de notre communauté ainsi que des options supplémentaires directement intégrées au menu en jeu. Bénéficiez d\'un bypass de dernière génération, de fonctionnalités premium et d\'un accès prioritaire.',
        version: '1.0.0',
        escrow: 'Non',
        dependencies: 'Aucune',
        price: '7.99',
        stripeLink: 'https://buy.stripe.com/4gM7sN3WAgv57fK4Yb9Ve01',
        features: [
            'Rôle Discord exclusif et salon VIP dédié',
            'Options et fonctionnalités supplémentaires sur le menu',
            'Bypass Anti-Cheat VIP renforcé & prioritaire',
            'Support client direct & prioritaire 24/7',
            'Accès anticipé à toutes les futures mises à jour'
        ]
    });
    console.log(`[DB] Product (GHOST V.I.P) seeded.`);
    // Force/update price of ghost_vip to 7.99 in database
    await update(products, { id: 'ghost_vip' }, { $set: { price: '7.99' } });
    console.log(`[DB] Product GHOST V.I.P price updated to 7.99.`);
  }

  // Force/update ghost_vip metadata on startup
  await update(products, { id: 'ghost_vip' }, {
    $set: {
      name: 'GHOST V.I.P',
      badge: 'VIP',
      frameworks: ['FiveM', 'Role Discord', 'Options Menu'],
      shortDesc: 'Un rôle Discord unique avec des options exclusives supplémentaires sur le menu.',
      longDesc: 'GHOST V.I.P vous octroie un rôle Discord exclusif au sein de notre communauté ainsi que des options supplémentaires directement intégrées au menu en jeu. Bénéficiez d\'un bypass de dernière génération, de fonctionnalités premium et d\'un accès prioritaire.',
      features: [
        'Rôle Discord exclusif et salon VIP dédié',
        'Options et fonctionnalités supplémentaires sur le menu',
        'Bypass Anti-Cheat VIP renforcé & prioritaire',
        'Support client direct & prioritaire 24/7',
        'Accès anticipé à toutes les futures mises à jour'
      ]
    }
  });
  console.log(`[DB] Product GHOST V.I.P details updated.`);

  const ghostLuaDurations = [
    { id: '1d', label: '1 Jour', price: '2.99', days: 1, stripeLink: 'https://buy.stripe.com/6oU28t1Os0w77fKaiv9Ve02' },
    { id: '7d', label: '7 Jours', price: '7.99', days: 7, stripeLink: 'https://buy.stripe.com/fZu00l78M6UvfMgeyL9Ve03' },
    { id: '30d', label: '30 Jours', price: '14.99', days: 30, stripeLink: 'https://buy.stripe.com/aFa7sN3WAa6Hbw0cqD9Ve04' },
    { id: 'life', label: 'Lifetime', price: '19.99', days: null, stripeLink: 'https://buy.stripe.com/bJe6oJ50EceP1Vqbmz9Ve00', popular: true }
  ];

  // Force/update ghost_lua metadata in database to match the new FiveM cheat details
  await update(products, { id: 'ghost_lua' }, {
    $set: {
      name: 'Ghost Lua',
      price: '2.99',
      badge: 'Exclusif',
      durations: ghostLuaDurations,
      frameworks: ['LUA', 'ONLINE', 'SUSANO'],
      shortDesc: 'Le LUA ultime pour Susano : un script spécialement conçu pour Susano.',
      longDesc: 'Ghost Lua est le cheat de référence conçu spécialement pour Susano et FiveM. Équipé d\'un bypass indétectable par la majorité des anti-cheats, il vous offre un contrôle absolu : ESP complet, Aimbot 3D, God Mode, Spawner d\'armes et de véhicules, ainsi qu\'un Trigger Executor puissant.',
      features: [
        'Aimbot 3D customisé, Silent Aim & ESP (Joueurs, Véhicules)',
        'Bypass des anti-cheats FiveM populaires',
        'God Mode complet, No Clip & Téléportations',
        'Support technique premium & mises à jour régulières'
      ]
    }
  });
  // Remove fivem_fresh and duplicate GHOST_VIP if they were previously inserted
  await remove(products, { id: 'fivem_fresh' });
  await remove(products, { id: 'GHOST_VIP' });
  await remove(products, { image: 'ghost_vip.png' });
}

seedAdmin().catch(console.error);
seedProducts().catch(console.error);

module.exports = { users, auditLog, products, promocodes, mirageConfig, findOne, find, insert, update, remove, count };
