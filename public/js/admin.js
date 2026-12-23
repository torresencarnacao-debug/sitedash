// ─── AUTH GUARD ───────────────────────────────────────────────────────────────
const API = window.location.protocol === 'file:' ? 'http://localhost:3000' : '';
let token = localStorage.getItem('token');
let currentUser = (() => { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } })();

// Redirect to login if not authenticated or not admin
if (!token || !currentUser || currentUser.role !== 'admin') {
  localStorage.clear();
  window.location.href = 'admin-login.html';
}

// ─── WRAP TABLE SCROLLERS ─────────────────────────────────────────────────────
// Ensures the horizontal scrollbar stays inside the rounded .table-wrapper border.
// Pattern: outer .table-wrapper (overflow:hidden + border-radius) clips the scrollbar.
//          inner .table-scroll (overflow-x:auto) provides the actual scroll.
function wrapTableScrollers() {
  document.querySelectorAll('.table-wrapper').forEach(wrapper => {
    // Skip if already wrapped or if it has inline overflow-y (transactions table)
    if (wrapper.querySelector('.table-scroll')) return;
    const inner = document.createElement('div');
    inner.className = 'table-scroll';
    while (wrapper.firstChild) inner.appendChild(wrapper.firstChild);
    wrapper.appendChild(inner);
  });
}
document.addEventListener('DOMContentLoaded', wrapTableScrollers);

// ─── STATE ────────────────────────────────────────────────────────────────────
let allUsers = [];
let railwayCodes = {};
let allProducts = [];
let deleteTargetId = null;
let roleTargetId = null;
let railwayKeysExpanded = false;
let railwayLogs = [];
let railwayLogsExpanded = false;
let allLogs = [];



// ─── INIT ─────────────────────────────────────────────────────────────────────
async function init() {
  // Set admin info in navbar
  const avatarChar = currentUser.username.charAt(0).toUpperCase();
  document.getElementById('nav-avatar').textContent = avatarChar;
  document.getElementById('nav-username').textContent = currentUser.username;

  const navRole = document.getElementById('nav-role');
  if (navRole) {
    navRole.innerHTML = `<span class="badge badge-admin" style="font-size: 0.65rem; padding: 2px 8px; display: inline-flex; align-items: center; gap: 3px;">👑 ADMIN</span>`;
  }
  
  // Set sidebar info
  const sidebarAvatar = document.getElementById('sidebar-avatar');
  if (sidebarAvatar) sidebarAvatar.textContent = avatarChar;
  const sidebarUsername = document.getElementById('sidebar-username');
  if (sidebarUsername) sidebarUsername.innerHTML = `${currentUser.username} <span class="badge badge-admin" style="margin-left: 6px; transform: scale(0.85); display: inline-block; vertical-align: middle;">👑 ADMIN</span>`;
  const sidebarSinceDate = document.getElementById('sidebar-since-date');
  if (sidebarSinceDate) {
    const createdDate = currentUser.created_at ? new Date(currentUser.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '19 mai 2026';
    sidebarSinceDate.textContent = createdDate;
  }

  // Load avatar image via Discord Bot proxy
  loadDiscordAvatar(currentUser.discord_id, currentUser.username, 'nav-avatar', 'sidebar-avatar');

  await loadData();
  await loadLogs();
}

async function loadData() {
  await Promise.all([loadStats(), loadUsers()]);
}

// ─── API HELPER ───────────────────────────────────────────────────────────────
async function apiFetch(url, options = {}) {
  const targetUrl = url.startsWith('/') ? `${API}${url}` : url;
  const res = await fetch(targetUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  if (res.status === 401 || res.status === 403) {
    // Token expiré ou accès refusé → redirection vers login
    localStorage.clear();
    window.location.href = 'admin-login.html';
    return null;
  }
  return res;
}

// ─── STATS ────────────────────────────────────────────────────────────────────
// ─── TABS NAVIGATION ──────────────────────────────────────────────────────────
let activeTab = 'users';
function switchAdminTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab-pane').forEach(p => p.style.display = 'none');
  document.querySelectorAll('.sidebar-nav a').forEach(b => b.classList.remove('active'));
  
  if (tabName === 'users') {
    document.getElementById('pane-users').style.display = 'block';
    document.getElementById('tab-btn-users').classList.add('active');
    loadData();
  } else if (tabName === 'customers') {
    document.getElementById('pane-customers').style.display = 'block';
    document.getElementById('tab-btn-customers').classList.add('active');
    loadData();
  } else if (tabName === 'railway') {
    document.getElementById('pane-railway').style.display = 'block';
    document.getElementById('tab-btn-railway').classList.add('active');
    loadRailwayData();
  } else if (tabName === 'products') {
    document.getElementById('pane-products').style.display = 'block';
    document.getElementById('tab-btn-products').classList.add('active');
    loadProducts();
    loadPromocodes();
  } else if (tabName === 'mirage') {
    document.getElementById('pane-mirage').style.display = 'block';
    document.getElementById('tab-btn-mirage').classList.add('active');
    const iframe = document.getElementById('mirage-iframe');
    if (iframe && (!iframe.src || iframe.src.indexOf('token=') === -1)) {
      iframe.src = `mirage-control.html?token=${encodeURIComponent(token || '')}`;
    }
  }
}

function reloadMirageFrame() {
  const iframe = document.getElementById('mirage-iframe');
  if (iframe) {
    iframe.src = `mirage-control.html?token=${encodeURIComponent(token || '')}&t=${Date.now()}`;
    showToast('Mirage Control Center actualisé', 'info');
  }
}

function toggleAuditLogs() {
  const wrapper = document.getElementById('logs-table-wrapper');
  const icon = document.getElementById('logs-toggle-icon');
  const btn = document.getElementById('logs-toggle-btn');
  if (!wrapper || !icon) return;

  if (wrapper.style.display === 'none') {
    wrapper.style.display = 'block';
    icon.style.transform = 'rotate(90deg)';
    if (btn) btn.innerHTML = '👁️ Replier';
  } else {
    wrapper.style.display = 'none';
    icon.style.transform = 'rotate(0deg)';
    if (btn) btn.innerHTML = '👁️ Déplier';
  }
}

// ─── STATS ────────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const res = await apiFetch('/api/admin/stats');
    if (!res) return;
    const data = await res.json();
    document.getElementById('stat-total').textContent  = data.totalUsers ?? '—';
    document.getElementById('stat-vips').textContent   = data.totalVIPs ?? '—';
    document.getElementById('stat-admins').textContent = data.totalAdmins ?? '—';
  } catch {
    console.error('Failed to load stats');
  }

  // Check Railway service availability
  try {
    const res = await apiFetch('/api/admin/railway/status');
    const el = document.getElementById('stat-railway');
    const icon = document.getElementById('railway-status-icon');
    if (res && res.ok) {
      el.textContent = 'En Ligne';
      el.style.color = '#10b981';
      icon.style.color = '#10b981';
    } else {
      el.textContent = 'Indisponible';
      el.style.color = '#ef4444';
      icon.style.color = '#ef4444';
    }
  } catch {
    const el = document.getElementById('stat-railway');
    el.textContent = 'Hors Ligne';
    el.style.color = '#ef4444';
  }
}

// ─── USERS TABLE ─────────────────────────────────────────────────────────────
async function loadUsers() {
  try {
    const [usersRes, railwayRes] = await Promise.all([
      apiFetch('/api/admin/users'),
      apiFetch('/api/admin/railway/status').catch(() => null)
    ]);
    if (!usersRes) return;
    const data = await usersRes.json();
    allUsers = data.users || [];

    railwayCodes = {};
    if (railwayRes && railwayRes.ok) {
      const railwayData = await railwayRes.json();
      if (railwayData.codes) {
        railwayCodes = railwayData.codes;
      }
    }

    document.getElementById('users-count').textContent = `${allUsers.length} utilisateur(s) enregistré(s)`;
    renderUsers(allUsers);
    if (typeof renderCustomers === 'function') renderCustomers();
  } catch {
    showAdminAlert('Erreur lors du chargement des utilisateurs.', 'error');
  }
}

function renderUsers(users) {
  const tbody = document.getElementById('users-tbody');
  if (users.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 40px;">Aucun utilisateur trouvé.</td></tr>`;
    return;
  }

  tbody.innerHTML = users.map(u => {
    const isSelf = u.id === currentUser.id;
    let roleBadge = `<span class="badge badge-user">👤 User</span>`;
    if (u.role === 'admin') roleBadge = `<span class="badge badge-admin">👑 Admin</span>`;
    if (u.role === 'vip') roleBadge = `<span class="badge badge-vip">⭐ VIP</span>`;

    // Railway IP for this user's key
    const rwInfo   = railwayCodes[u.discord_key];
    const lockedIp = rwInfo && rwInfo.locked_ip ? rwInfo.locked_ip : null;
    let ipContent = `<span style="color:var(--text-muted); font-size:0.8rem;">—</span>`;

    if (lockedIp) {
      ipContent = `
        <div style="display:inline-flex; align-items:center; gap:6px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); padding:2px 8px; border-radius:6px;">
          <code style="font-size:0.75rem; color:#fbbf24; font-weight:600;">${escHtml(lockedIp)}</code>
          <button class="btn btn-ghost btn-xs" onclick="resetRailwayLock('${escHtml(u.discord_key)}')" style="padding:1px 4px; font-size:0.68rem; color:var(--accent-3); line-height:1;" title="Déverrouiller l'IP">🔓</button>
        </div>`;
    } else if (u.discord_key) {
      ipContent = `<span class="badge" style="background:rgba(16,185,129,0.15); color:#10b981; border:1px solid rgba(16,185,129,0.3); font-size:0.7rem; white-space:nowrap;">✅ Libre</span>`;
    }

    const defaultIdx = (u.discord_id && /^\d+$/.test(u.discord_id)) ? Number((BigInt(u.discord_id) >> 22n) % 6n) : 0;
    const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
    const avatarUrl = u.discord_id && /^\d+$/.test(u.discord_id) ? `${API}/api/discord-avatar/${u.discord_id}` : defaultUrl;

    const actionBtns = `
      <div class="table-actions" style="justify-content: flex-end; gap: 6px;">
        <button class="btn btn-primary btn-sm user-profile-btn" onclick="showUserProfile('${u.id}')" title="Voir le profil complet" style="padding: 6px 12px; font-size: 0.78rem; display: inline-flex; align-items: center; gap: 5px;">
          <i class="fa-solid fa-user"></i> Profil
        </button>
        ${isSelf ? '' : `
          <button class="btn btn-ghost btn-sm" onclick="openEditUserModal('${u.id}', '${escHtml(u.username)}', '${escHtml(u.discord_id)}', '${escHtml(u.discord_key)}', '${u.role}')" title="Modifier" style="padding: 6px 10px; font-size: 0.78rem;">
            ✏️
          </button>
          <button class="btn btn-danger btn-sm" onclick="openDeleteModal('${u.id}', '${escHtml(u.username)}')" title="Supprimer" style="padding: 6px 10px; font-size: 0.78rem;">
            🗑️
          </button>
        `}
      </div>
    `;

    return `
      <tr>
        <td>
          <div style="display:flex; align-items:center; gap:10px; cursor:pointer;" onclick="showUserProfile('${u.id}')" title="Voir le profil">
            <div class="avatar" style="width:30px; height:30px; flex-shrink:0; background:transparent;">
              <img class="user-avatar-img" data-discord-id="${escHtml(u.discord_id)}" src="${avatarUrl}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;" onerror="this.onerror=null; this.src='${defaultUrl}';" />
            </div>
            <div style="display:flex; flex-direction:column; line-height:1.2;">
              <span style="font-weight:600; color:var(--text-primary); font-size:0.9rem;">${escHtml(u.username)}</span>
              ${isSelf ? '<span style="font-size:0.68rem; color:var(--accent-3); font-weight:600;">(vous)</span>' : ''}
            </div>
          </div>
        </td>
        <td>
          <div style="display:flex; align-items:center; gap:6px;">
            <code style="font-size:0.8rem; color:var(--accent-3); font-family:monospace;">${escHtml(u.discord_id || '—')}</code>
            ${u.discord_id ? `<button class="btn btn-ghost btn-xs" onclick="copyAdminKey('${escHtml(u.discord_id)}', this)" title="Copier l'ID" style="padding:2px 5px; font-size:0.68rem;">📋</button>` : ''}
          </div>
        </td>
        <td>${roleBadge}</td>
        <td>${ipContent}</td>
        <td style="text-align: right; padding-right: 20px;">${actionBtns}</td>
      </tr>
    `;
  }).join('');

  // Asynchronously fetch real avatars and decorations from our multi-tier resolver + direct client fallback
  if (!window.discordAvatarCache) {
    window.discordAvatarCache = new Map();
  }

  users.forEach(u => {
    if (u.discord_id && /^\d+$/.test(u.discord_id)) {
      if (window.discordAvatarCache.has(u.discord_id)) {
        const cachedUrl = window.discordAvatarCache.get(u.discord_id);
        if (cachedUrl) {
          document.querySelectorAll(`img[data-discord-id="${u.discord_id}"]`).forEach(img => {
            img.src = cachedUrl;
          });
        }
        return;
      }

      fetch(`${API}/api/discord-user/${u.discord_id}`)
        .then(res => res.json())
        .then(data => {
          if (data && data.avatarUrl && !data.avatarUrl.includes('embed/avatars')) {
            window.discordAvatarCache.set(u.discord_id, data.avatarUrl);
            document.querySelectorAll(`img[data-discord-id="${u.discord_id}"]`).forEach(img => {
              img.src = data.avatarUrl;
            });
          } else {
            fetch(`https://japi.rest/discord/v1/user/${u.discord_id}`)
              .then(r => r.json())
              .then(j => {
                if (j && j.data && j.data.avatarURL) {
                  window.discordAvatarCache.set(u.discord_id, j.data.avatarURL);
                  document.querySelectorAll(`img[data-discord-id="${u.discord_id}"]`).forEach(img => {
                    img.src = j.data.avatarURL;
                  });
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {
          fetch(`https://japi.rest/discord/v1/user/${u.discord_id}`)
            .then(r => r.json())
            .then(j => {
              if (j && j.data && j.data.avatarURL) {
                window.discordAvatarCache.set(u.discord_id, j.data.avatarURL);
                document.querySelectorAll(`img[data-discord-id="${u.discord_id}"]`).forEach(img => {
                  img.src = j.data.avatarURL;
                });
              }
            })
            .catch(() => {});
        });
    }
  });
}

// ─── USER PROFILE MODAL LOGIC ────────────────────────────────────────────────
let currentProfileUserId = null;

function showUserProfile(userId) {
  const u = allUsers.find(user => user.id === userId);
  if (!u) return;
  currentProfileUserId = userId;

  const isSelf = u.id === currentUser.id;

  // Set avatar & deco
  const defaultIdx = (u.discord_id && /^\d+$/.test(u.discord_id)) ? Number((BigInt(u.discord_id) >> 22n) % 6n) : 0;
  const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
  const avatarUrl = u.discord_id && /^\d+$/.test(u.discord_id) ? `${API}/api/discord-avatar/${u.discord_id}` : defaultUrl;

  const avatarEl = document.getElementById('uprofile-avatar');
  const decoEl = document.getElementById('uprofile-avatar-decoration');
  if (avatarEl) avatarEl.src = avatarUrl;
  if (decoEl) {
    decoEl.style.display = 'none';
    decoEl.src = '';
  }

  if (u.discord_id && /^\d+$/.test(u.discord_id)) {
    apiFetch(`/api/discord-user/${u.discord_id}`)
      .then(res => res ? res.json() : null)
      .then(data => {
        if (data && data.avatarUrl && !data.avatarUrl.includes('embed/avatars')) {
          if (avatarEl) avatarEl.src = data.avatarUrl;
          if (data.avatarDecorationUrl && decoEl) {
            decoEl.src = data.avatarDecorationUrl;
            decoEl.style.display = 'block';
          }
        } else {
          // Direct fallback to japi
          fetch(`https://japi.rest/discord/v1/user/${u.discord_id}`)
            .then(r => r.json())
            .then(j => {
              if (j && j.data && j.data.avatarURL) {
                if (avatarEl) avatarEl.src = j.data.avatarURL;
                if (j.data.avatar_decoration_data && j.data.avatar_decoration_data.asset && decoEl) {
                  decoEl.src = `https://cdn.discordapp.com/avatar-decoration-presets/${j.data.avatar_decoration_data.asset}.png`;
                  decoEl.style.display = 'block';
                }
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        fetch(`https://japi.rest/discord/v1/user/${u.discord_id}`)
          .then(r => r.json())
          .then(j => {
            if (j && j.data && j.data.avatarURL) {
              if (avatarEl) avatarEl.src = j.data.avatarURL;
              if (j.data.avatar_decoration_data && j.data.avatar_decoration_data.asset && decoEl) {
                decoEl.src = `https://cdn.discordapp.com/avatar-decoration-presets/${j.data.avatar_decoration_data.asset}.png`;
                decoEl.style.display = 'block';
              }
            }
          })
          .catch(() => {});
      });
  }

  // Username & isSelf
  const usernameEl = document.getElementById('uprofile-username');
  if (usernameEl) usernameEl.textContent = u.username;
  const selfBadge = document.getElementById('uprofile-is-self');
  if (selfBadge) selfBadge.style.display = isSelf ? 'inline-flex' : 'none';

  // Created at
  const createdEl = document.getElementById('uprofile-created-at');
  if (createdEl) {
    createdEl.textContent = u.created_at ? new Date(u.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
  }

  // Shop ID
  const shopId = u.shop_id || `GHOST-${(u.id || '').substring(0, 4).toUpperCase()}`;
  const shopIdEl = document.getElementById('uprofile-shop-id');
  if (shopIdEl) shopIdEl.textContent = `ID Compte : ${shopId}`;

  // Role Badge in header & in grid
  let roleBadge = `<span class="badge badge-user">👤 Utilisateur standard</span>`;
  if (u.role === 'admin') roleBadge = `<span class="badge badge-admin">👑 Administrateur</span>`;
  if (u.role === 'vip') roleBadge = `<span class="badge badge-vip">⭐ VIP</span>`;

  const topRoleBadge = document.getElementById('uprofile-badge-role');
  if (topRoleBadge) topRoleBadge.innerHTML = roleBadge;
  const roleDisplay = document.getElementById('uprofile-role-display');
  if (roleDisplay) roleDisplay.innerHTML = roleBadge;

  // Discord ID
  const discordIdEl = document.getElementById('uprofile-discord-id');
  if (discordIdEl) discordIdEl.textContent = u.discord_id || 'Non renseigné';

  // Discord Key
  const keyEl = document.getElementById('uprofile-key');
  const copyKeyBtn = document.getElementById('uprofile-copy-key-btn');
  if (u.discord_key) {
    if (keyEl) keyEl.innerHTML = `<code style="background: rgba(168,85,247,0.12); color: var(--accent-1); padding: 3px 8px; border-radius: 4px; font-weight: bold;">${escHtml(u.discord_key)}</code>`;
    if (copyKeyBtn) copyKeyBtn.style.display = 'inline-flex';
  } else {
    if (keyEl) keyEl.innerHTML = `<span style="color: var(--text-muted); font-style: italic;">Aucune clé associée</span>`;
    if (copyKeyBtn) copyKeyBtn.style.display = 'none';
  }

  // Railway IP
  const rwInfo = railwayCodes[u.discord_key];
  const lockedIp = rwInfo && rwInfo.locked_ip ? rwInfo.locked_ip : null;
  const ipDisplayEl = document.getElementById('uprofile-ip-display');
  const ipActionsEl = document.getElementById('uprofile-ip-actions');

  if (lockedIp) {
    if (ipDisplayEl) {
      ipDisplayEl.innerHTML = `
        <code style="font-size: 0.9rem; color: #fbbf24; font-weight: bold; background: rgba(245,158,11,0.1); padding: 4px 8px; border-radius: 4px; border: 1px solid rgba(245,158,11,0.25);">${escHtml(lockedIp)}</code>
        <span class="badge" style="background: rgba(245,158,11,0.15); color: #fbbf24; font-size: 0.7rem;">🔒 Verrouillée</span>
      `;
    }
    if (ipActionsEl) {
      ipActionsEl.innerHTML = `
        <button class="btn btn-ghost btn-xs" onclick="resetProfileIP('${escHtml(u.discord_key)}', this)" style="padding: 4px 10px; font-size: 0.75rem; color: var(--accent-3); border-color: rgba(6, 182, 212, 0.3);">
          🔓 Libérer l'IP
        </button>
        <button class="btn btn-ghost btn-xs" onclick="copyAdminKey('${escHtml(lockedIp)}', this)" style="padding: 4px 8px; font-size: 0.75rem;">
          📋 Copier
        </button>
      `;
    }
  } else if (u.discord_key) {
    if (ipDisplayEl) {
      ipDisplayEl.innerHTML = `<span class="badge" style="background: rgba(16,185,129,0.15); color: #10b981; border: 1px solid rgba(16,185,129,0.3); font-size: 0.78rem; padding: 4px 10px;">✅ Libre (Aucune IP verrouillée)</span>`;
    }
    if (ipActionsEl) ipActionsEl.innerHTML = '';
  } else {
    if (ipDisplayEl) {
      ipDisplayEl.innerHTML = `<span style="color: var(--text-muted); font-size: 0.85rem;">Non configuré (Compte sans clé)</span>`;
    }
    if (ipActionsEl) ipActionsEl.innerHTML = '';
  }

  // Payment Method
  const paymentMethodEl = document.getElementById('uprofile-payment-method');
  if (paymentMethodEl) {
    if (u.has_paid) {
      const method = u.payment_method || (u.paypal_confirmed || u.paypal_pending_note ? 'paypal' : 'stripe');
      if (method === 'paypal') {
        paymentMethodEl.innerHTML = `<span class="badge" style="background: rgba(0, 112, 186, 0.12); color: #0070ba; border: 1px solid rgba(0, 112, 186, 0.3);"><img src="img/paypal.png" alt="PayPal" style="width: 12px; height: 12px; object-fit: contain; margin-right: 4px; vertical-align: middle;"> PayPal</span>`;
      } else if (method === 'discord') {
        paymentMethodEl.innerHTML = `<span class="badge" style="background: rgba(88, 101, 242, 0.15); color: #5865f2; border: 1px solid rgba(88, 101, 242, 0.3);">👾 Discord</span>`;
      } else {
        paymentMethodEl.innerHTML = `<span class="badge" style="background: rgba(99, 91, 255, 0.15); color: #7c73ff; border: 1px solid rgba(99, 91, 255, 0.3);"><img src="img/stripe.png" alt="Stripe" style="width: 12px; height: 12px; object-fit: contain; margin-right: 4px; vertical-align: middle;"> Stripe</span>`;
      }
    } else {
      paymentMethodEl.innerHTML = `<span class="badge" style="background: rgba(156,163,175,0.15); color: #9ca3af; border: 1px solid rgba(156,163,175,0.3);">Gratuit / Inscription</span>`;
    }
  }

  // Access Status
  const accessStatusEl = document.getElementById('uprofile-access-status');
  if (accessStatusEl) {
    if (u.has_paid || u.role === 'vip' || u.role === 'admin') {
      const dateText = u.paid_at ? `depuis le ${new Date(u.paid_at).toLocaleDateString('fr-FR')}` : 'Actif';
      accessStatusEl.innerHTML = `<span class="badge" style="background: rgba(16,185,129,0.15); color: #10b981; border: 1px solid rgba(16,185,129,0.3);">✅ Actif (${dateText})</span>`;
    } else {
      accessStatusEl.innerHTML = `<span class="badge" style="background: rgba(239,68,68,0.12); color: #ef4444; border: 1px solid rgba(239,68,68,0.25);">Compte Standard</span>`;
    }
  }

  // Edit / Delete Buttons in modal
  const editBtn = document.getElementById('uprofile-edit-btn');
  const deleteBtn = document.getElementById('uprofile-delete-btn');
  if (editBtn) editBtn.style.display = isSelf ? 'none' : 'inline-flex';
  if (deleteBtn) deleteBtn.style.display = isSelf ? 'none' : 'inline-flex';

  openModal('user-profile-modal');
}

function copyProfileField(elementId, btn) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const text = el.textContent.trim();
  if (!text) return;
  copyAdminKey(text, btn);
}

function copyProfileKey(btn) {
  const u = allUsers.find(user => user.id === currentProfileUserId);
  if (!u || !u.discord_key) return;
  copyAdminKey(u.discord_key, btn);
}

async function resetProfileIP(key, btn) {
  if (!key) return;
  const origText = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Reset...';
  try {
    await resetRailwayLock(key);
    await loadData();
    showUserProfile(currentProfileUserId);
  } catch(e) {
    btn.innerHTML = origText;
    btn.disabled = false;
  }
}

function openEditFromProfile() {
  const u = allUsers.find(user => user.id === currentProfileUserId);
  if (!u) return;
  closeModal('user-profile-modal');
  openEditUserModal(u.id, u.username, u.discord_id, u.discord_key, u.role);
}

function openDeleteFromProfile() {
  const u = allUsers.find(user => user.id === currentProfileUserId);
  if (!u) return;
  closeModal('user-profile-modal');
  openDeleteModal(u.id, u.username);
}

function renderCustomers() {
  const tbody = document.getElementById('customers-tbody');
  const searchInput = document.getElementById('search-customers-input');
  const term = searchInput ? searchInput.value.toLowerCase() : '';

  // Show all created accounts
  let customers = allUsers;

  if (term) {
    customers = customers.filter(u => {
      const uShopId = u.shop_id || `GHOST-${(u.id || '').substring(0, 4).toUpperCase()}`;
      return uShopId.toLowerCase().includes(term) || u.username.toLowerCase().includes(term);
    });
  }

  const countEl = document.getElementById('customers-count');
  if (countEl) countEl.textContent = `${customers.length} compte(s) trouvé(s)`;

  if (customers.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color: var(--text-muted); padding: 40px;">Aucun compte trouvé.</td></tr>`;
    return;
  }

  tbody.innerHTML = customers.map(u => {
    const keyBadge = u.discord_key 
      ? `<code style="background: rgba(168,85,247,0.1); color: var(--accent-1); padding: 2px 6px; border-radius: 4px; font-size: 0.8rem;">${escHtml(u.discord_key)}</code>`
      : `<span style="color: var(--text-muted); font-size: 0.8rem;">Aucune</span>`;

    const defaultIdx = (u.discord_id && /^\d+$/.test(u.discord_id)) ? Number((BigInt(u.discord_id) >> 22n) % 6n) : 0;
    const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
    const avatarUrl = u.discord_id && /^\d+$/.test(u.discord_id) ? `${API}/api/discord-avatar/${u.discord_id}` : defaultUrl;

    const shopId = u.shop_id || `GHOST-${(u.id || '').substring(0, 4).toUpperCase()}`;

    return `
      <tr style="cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.05)'" onmouseout="this.style.background='transparent'">
        <td onclick="showCustomerDetails('${u.id}')">
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="avatar" style="width:28px; height:28px; flex-shrink:0; background:transparent;">
              <img class="user-avatar-img" data-discord-id="${escHtml(u.discord_id)}" src="${avatarUrl}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;" onerror="this.onerror=null; this.src='${defaultUrl}';" />
            </div>
            <strong>${escHtml(u.username)}</strong>
          </div>
        </td>
        <td onclick="showCustomerDetails('${u.id}')" style="font-family: monospace; color: var(--accent-1); font-weight: bold;">${escHtml(shopId)}</td>
        <td onclick="showCustomerDetails('${u.id}')"><span style="font-size: 0.85rem; color: var(--text-primary);"><i class="fa-regular fa-envelope" style="color:var(--text-muted); margin-right:6px;"></i>${escHtml(u.payment_email || 'Non renseigné')}</span></td>
        <td onclick="showCustomerDetails('${u.id}')">${keyBadge}</td>
        <td>
          <div class="table-actions">
            <button class="btn btn-ghost btn-sm" onclick="showCustomerDetails('${u.id}')" title="Voir la fiche">
              👁️ Fiche
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ─── MODAL CUSTOMER DETAILS ──────────────────────────────────────────────────
let currentDetailUserId = null;
function showCustomerDetails(userId) {
  const user = allUsers.find(u => u.id === userId);
  if (!user) return;
  currentDetailUserId = userId;

  const modalTitle = document.querySelector('#customer-details-modal .modal-title');
  if (modalTitle) {
    modalTitle.textContent = user.has_paid ? "👤 Fiche de l'Acheteur" : "👤 Fiche de l'Utilisateur";
  }

  const defaultIdx = (user.discord_id && /^\d+$/.test(user.discord_id)) ? Number((BigInt(user.discord_id) >> 22n) % 6n) : 0;
  const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
  const avatarUrl = user.discord_id && /^\d+$/.test(user.discord_id) ? `${API}/api/auth/discord-avatar/${user.discord_id}` : defaultUrl;

  const detailAvatar = document.getElementById('detail-avatar');
  const detailDeco = document.getElementById('detail-avatar-decoration');
  const detailUsername = document.getElementById('detail-username');

  detailAvatar.src = avatarUrl;
  if (detailDeco) {
    detailDeco.style.display = 'none';
    detailDeco.src = '';
  }

  if (user.discord_id && /^\d+$/.test(user.discord_id)) {
    apiFetch(`/api/discord-user/${user.discord_id}`)
      .then(res => {
        if (!res) return null;
        return res.json();
      })
      .then(data => {
        if (data) {
          if (data.avatarUrl) detailAvatar.src = data.avatarUrl;
          if (data.avatarDecorationUrl && detailDeco) {
            detailDeco.src = data.avatarDecorationUrl;
            detailDeco.style.display = 'block';
          }
        }
      })
      .catch(err => console.error('[AVATAR_DECO_ERR]', err));
  }
  if (detailUsername) {
    detailUsername.textContent = user.username;
  }
  
  let roleText = '👤 User';
  if (user.role === 'admin') roleText = '👑 Admin';
  if (user.role === 'vip') roleText = '⭐ VIP';
  document.getElementById('detail-role').textContent = roleText;

  const shopId = user.shop_id || `GHOST-${(user.id || '').substring(0, 4).toUpperCase()}`;
  document.getElementById('detail-shop-id').textContent = shopId;
  
  document.getElementById('detail-discord-id').textContent = user.discord_id || '—';
  document.getElementById('detail-email').textContent = user.payment_email || 'Non renseigné';
  
  const paidDate = user.paid_at ? new Date(user.paid_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  document.getElementById('detail-paid-at').textContent = paidDate;
  
  const createdDate = user.created_at ? new Date(user.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  document.getElementById('detail-created-at').textContent = createdDate;

  // Moyen de paiement avec de magnifiques logos SVG officiels
  const methodEl = document.getElementById('detail-payment-method');
  if (methodEl) {
    if (user.has_paid) {
      const method = user.payment_method || (user.paypal_confirmed || user.paypal_pending_note ? 'paypal' : 'stripe');
      if (method === 'paypal') {
        methodEl.innerHTML = `
          <span class="badge" style="background: rgba(0, 112, 186, 0.1); color: #0070ba; border: 1px solid rgba(0, 112, 186, 0.25); font-weight: 700; font-size: 0.85rem; padding: 6px 12px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 0 10px rgba(0, 112, 186, 0.05);">
            <img src="img/paypal.png" alt="PayPal" style="width: 14px; height: 14px; object-fit: contain; background: #fff; padding: 1px; border-radius: 2px;">
            PayPal
          </span>`;
      } else if (method === 'discord') {
        methodEl.innerHTML = `
          <span class="badge" style="background: rgba(88, 101, 242, 0.15); color: #5865f2; border: 1px solid rgba(88, 101, 242, 0.3); font-weight: 700; font-size: 0.85rem; padding: 6px 12px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 0 10px rgba(88, 101, 242, 0.05);">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 127.14 96.36" width="14" height="14" style="fill: #5865f2;"><path d="M107.7,8.07A105.15,105.15,0,0,0,77.26,0a77.19,77.19,0,0,0-3.3,6.83A96.67,96.67,0,0,0,53.22,6.83,77.19,77.19,0,0,0,49.88,0,105.15,105.15,0,0,0,19.44,8.07C3.66,31.58-1.86,54.65,1,77.53A105.73,105.73,0,0,0,32,96.36a77.7,77.7,0,0,0,6.63-10.85,68.43,68.43,0,0,1-10.5-5c.88-.65,1.72-1.33,2.53-2a75.7,75.7,0,0,0,72.93,0c.81.71,1.65,1.39,2.53,2a68.43,68.43,0,0,1-10.5,5,77.7,77.7,0,0,0,6.63,10.85,105.73,105.73,0,0,0,31-18.83C129.07,54.65,123.56,31.58,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53S36.18,40.36,42.45,40.36,53.83,46,53.83,53,48.72,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.24,60,73.24,53S78.41,40.36,84.69,40.36,96.07,46,96.07,53,91,65.69,84.69,65.69Z"/></svg>
            Discord
          </span>`;
      } else {
        methodEl.innerHTML = `
          <span class="badge" style="background: rgba(99, 91, 255, 0.15); color: #7c73ff; border: 1px solid rgba(99, 91, 255, 0.3); font-weight: 700; font-size: 0.85rem; padding: 6px 12px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 0 10px rgba(99, 91, 255, 0.05);">
            <img src="img/stripe.png" alt="Stripe" style="width: 14px; height: 14px; object-fit: contain; border-radius: 2px;">
            Stripe
          </span>`;
      }
    } else {
      methodEl.innerHTML = `
        <span class="badge" style="background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.25); font-weight: 700; font-size: 0.85rem; padding: 6px 12px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;">
          ❌ Non payé
        </span>`;
    }
  }


  const keyBadge = user.discord_key 
    ? `<code style="background: rgba(168,85,247,0.1); color: var(--accent-1); padding: 4px 8px; border-radius: 4px; font-size: 0.9rem;">${escHtml(user.discord_key)}</code>`
    : `<span style="color: var(--text-muted); font-size: 0.9rem;">Aucune</span>`;
  document.getElementById('detail-key').innerHTML = keyBadge;

  // Afficher la note PayPal en attente si présente
  const noteRow = document.getElementById('detail-paypal-note-row');
  const confirmBtn = document.getElementById('confirm-paypal-btn');
  if (user.paypal_pending_note && !user.paypal_confirmed && !user.has_paid) {
    document.getElementById('detail-paypal-note').textContent = user.paypal_pending_note;
    if (noteRow) noteRow.style.display = 'block';
    if (confirmBtn) confirmBtn.style.display = 'inline-flex';
  } else {
    if (noteRow) noteRow.style.display = 'none';
    if (confirmBtn) confirmBtn.style.display = 'none';
  }

  // Charger l'historique des transactions de l'acheteur
  const tbody = document.getElementById('detail-transactions-tbody');
  const countEl = document.getElementById('detail-tx-count');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 16px; color: var(--text-muted);"><span class="spinner"></span> Chargement...</td></tr>`;
  }
  if (countEl) countEl.textContent = '0';

  apiFetch(`/api/admin/users/${userId}/transactions`)
    .then(res => {
      if (!res) return null;
      return res.json();
    })
    .then(data => {
      if (!data || !data.transactions) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 16px; color: var(--error);">Erreur de chargement.</td></tr>`;
        return;
      }

      const txs = data.transactions;
      if (countEl) countEl.textContent = txs.length;

      if (txs.length === 0) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 16px; color: var(--text-muted); font-style: italic;">Aucune transaction</td></tr>`;
        return;
      }

      if (tbody) {
        tbody.innerHTML = txs.map(tx => {
          const dateStr = new Date(tx.created_at).toLocaleString('fr-FR', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
          });

          let actionBadge = '';
          let detailsHtml = '';

          if (tx.action === 'payment_confirmed') {
            const method = tx.details.method || 'stripe';
            if (method === 'paypal_manual') {
              actionBadge = `<span class="badge" style="background: rgba(0, 112, 186, 0.1); color: #0070ba; border: 1px solid rgba(0, 112, 186, 0.25); font-weight: bold;">PayPal (Manuel)</span>`;
            } else if (method === 'paypal') {
              actionBadge = `<span class="badge" style="background: rgba(0, 112, 186, 0.1); color: #0070ba; border: 1px solid rgba(0, 112, 186, 0.25); font-weight: bold;">PayPal</span>`;
            } else if (method === 'discord') {
              actionBadge = `<span class="badge" style="background: rgba(88, 101, 242, 0.15); color: #5865f2; border: 1px solid rgba(88, 101, 242, 0.3); font-weight: bold;">Discord</span>`;
            } else {
              actionBadge = `<span class="badge" style="background: rgba(99, 91, 255, 0.15); color: #7c73ff; border: 1px solid rgba(99, 91, 255, 0.3); font-weight: bold;">Stripe</span>`;
            }
            const amountVal = tx.details.amount || '19.99';
            const amountStr = `<strong style="color: #22c55e; margin-right: 8px;">${escHtml(amountVal)} €</strong>`;
            detailsHtml = `${amountStr}<span style="font-size: 0.75rem; color: var(--text-primary); margin-right: 4px;">Clé:</span><code style="font-size: 0.75rem; color: var(--accent-1); font-family: monospace;">${escHtml(tx.details.key_generated || '—')}</code>`;
          } else if (tx.action === 'key_hwid_reset') {
            actionBadge = `<span class="badge badge-guest" style="font-weight: bold;">Reset HWID</span>`;
            detailsHtml = `<span style="font-size: 0.75rem; color: var(--text-secondary);">IP réinitialisée</span>`;
          } else if (tx.action === 'admin_dissociate_key_on_delete') {
            actionBadge = `<span class="badge badge-danger" style="font-weight: bold;">Clé Révoquée</span>`;
            detailsHtml = `<span style="font-size: 0.75rem; color: var(--text-muted); text-decoration: line-through;">${escHtml(tx.details.code || '—')}</span>`;
          } else if (tx.action === 'admin_delete_multiple_keys') {
            actionBadge = `<span class="badge badge-danger" style="font-weight: bold;">Clé Supprimée</span>`;
            detailsHtml = `<span style="font-size: 0.75rem; color: var(--text-muted);">Action groupée</span>`;
          } else {
            actionBadge = `<span class="badge badge-guest">${escHtml(tx.action)}</span>`;
            detailsHtml = `<span style="font-size: 0.75rem; color: var(--text-secondary);">${escHtml(JSON.stringify(tx.details))}</span>`;
          }

          return `
            <tr style="border-bottom: 1px solid rgba(255,255,255,0.03);">
              <td style="padding: 10px 12px; font-size: 0.75rem; white-space: nowrap; color: var(--text-secondary);">${dateStr}</td>
              <td style="padding: 10px 12px; vertical-align: middle;">${actionBadge}</td>
              <td style="padding: 10px 12px; vertical-align: middle; line-height: 1.2;">${detailsHtml}</td>
            </tr>
          `;
        }).join('');
      }
    })
    .catch(err => {
      console.error(err);
      if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 16px; color: var(--error);">Erreur de chargement.</td></tr>`;
    });

  openModal('customer-details-modal');
}

async function confirmPaypalPayment() {
  if (!currentDetailUserId) return;
  const btn = document.getElementById('confirm-paypal-btn');
  btn.disabled = true;
  btn.textContent = 'Confirmation...';
  try {
    const res = await apiFetch('/api/admin/confirm-paypal', {
      method: 'POST',
      body: JSON.stringify({ userId: currentDetailUserId })
    });
    if (!res) return;
    const data = await res.json();
    if (res.ok) {
      showAdminAlert(`✅ Paiement confirmé ! Clé générée : ${data.key || 'N/A'}`, 'success');
      closeModal('customer-details-modal');
      await loadUsers();
    } else {
      showAdminAlert(data.error || 'Erreur lors de la confirmation.', 'error');
    }
  } catch(e) {
    showAdminAlert('Erreur réseau.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '✅ Confirmer paiement PayPal';
  }
}

// ─── SEARCH / FILTER ─────────────────────────────────────────────────────────
function getCleanValueBadge(value) {
  const val = value || 'Banner:Banner:True';
  if (val === 'Fpsbn:Fpsbn:True') {
    return `<span class="badge badge-fpsbn">🚀 FPSBN Premium</span>`;
  }
  if (val === 'Banner:Banner:True') {
    return `<span class="badge badge-banner-premium">✨ Banner Premium</span>`;
  }
  
  // Generic parsing for any other values that might be added
  const parts = val.split(':');
  if (parts.length >= 3 && parts[2].toLowerCase() === 'true') {
    const name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    return `<span class="badge badge-banner-premium">✨ ${escHtml(name)} Premium</span>`;
  }
  if (parts.length >= 3 && parts[2].toLowerCase() === 'false') {
    const name = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    return `<span class="badge badge-user">${escHtml(name)} Standard</span>`;
  }
  
  // Basic fallback
  return `<span class="badge badge-user">${escHtml(val)}</span>`;
}

function filterUsers() {
  const q = document.getElementById('search-input').value.toLowerCase().trim();
  const filtered = allUsers.filter(u => {
    const rwInfo = railwayCodes[u.discord_key];
    const lockedIp = rwInfo && rwInfo.locked_ip ? rwInfo.locked_ip.toLowerCase() : '';
    return (
      u.username.toLowerCase().includes(q) ||
      u.discord_id.includes(q) ||
      u.role.includes(q) ||
      (u.discord_key && u.discord_key.toLowerCase().includes(q)) ||
      lockedIp.includes(q)
    );
  });
  renderUsers(filtered);
}

function filterRailwayKeys() {
  const input = document.getElementById('search-keys-input');
  const q = input ? input.value.toLowerCase().trim() : '';
  if (!q) {
    renderRailwayKeys(railwayCodes);
    return;
  }

  const filtered = {};
  Object.keys(railwayCodes).forEach(code => {
    const info = railwayCodes[code];
    const valLabel = info.value === "Fpsbn:Fpsbn:True" ? "Fpsbn Premium" : (info.value || 'Banner:Banner:True');
    if (
      code.toLowerCase().includes(q) ||
      (info.locked_ip && info.locked_ip.toLowerCase().includes(q)) ||
      (info.player_name && info.player_name.toLowerCase().includes(q)) ||
      valLabel.toLowerCase().includes(q)
    ) {
      filtered[code] = info;
    }
  });

  renderRailwayKeys(filtered);
}

function toggleRailwayKeysExpand() {
  railwayKeysExpanded = !railwayKeysExpanded;
  filterRailwayKeys();
}


// ─── DELETE ───────────────────────────────────────────────────────────────────
function openDeleteModal(id, username) {
  deleteTargetId = id;
  document.getElementById('delete-username').textContent = username;
  document.getElementById('delete-modal').classList.add('active');
}
async function confirmDelete() {
  if (!deleteTargetId) return;
  try {
    const res = await apiFetch(`/api/admin/users/${deleteTargetId}`, { method: 'DELETE' });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) { showAdminAlert(data.error, 'error'); return; }
    showAdminAlert('Utilisateur supprimé avec succès.', 'success');
    closeModal('delete-modal');
    await loadData();
  } catch {
    showAdminAlert('Erreur lors de la suppression.', 'error');
  }
}

// ─── EDIT USER MODAL ──────────────────────────────────────────────────────────
function openEditUserModal(id, username, discordId, discordKey, role) {
  document.getElementById('edit-user-id').value = id;
  document.getElementById('edit-username').value = username;
  document.getElementById('edit-discord-id').value = discordId;
  document.getElementById('edit-discord-key').value = discordKey;
  document.getElementById('edit-role').value = role;
  document.getElementById('edit-user-modal').classList.add('active');
}

async function submitEditUser() {
  const id = document.getElementById('edit-user-id').value;
  const username = document.getElementById('edit-username').value.trim();
  const discord_id = document.getElementById('edit-discord-id').value.trim();
  const discord_key = document.getElementById('edit-discord-key').value.trim();
  const role = document.getElementById('edit-role').value;

  const btn = document.getElementById('edit-user-btn');
  btn.disabled = true;
  btn.textContent = 'Enregistrement...';

  try {
    const res = await apiFetch(`/api/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ username, discord_id, discord_key, role })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de la mise à jour.', 'error');
      return;
    }
    showAdminAlert('Compte utilisateur modifié avec succès.', 'success');
    closeModal('edit-user-modal');
    await loadData();
  } catch {
    showAdminAlert('Une erreur est survenue lors de la communication serveur.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
  }
}

// ─── AUDIT LOGS ───────────────────────────────────────────────────────────────
async function loadLogs() {
  try {
    const res = await apiFetch('/api/admin/logs');
    if (!res) return;
    const data = await res.json();
    allLogs = data.logs || [];
    filterAndRenderLogs();
  } catch (e) {
    console.error('Failed to load logs', e);
  }
}

function filterAndRenderLogs() {
  const searchInput = document.getElementById('log-search');
  const catSelect = document.getElementById('log-category-filter');
  
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  const cat = catSelect ? catSelect.value : 'all';
  
  let filtered = allLogs;
  
  // 1. Filter by category
  if (cat !== 'all') {
    filtered = filtered.filter(log => {
      const act = log.action;
      if (cat === 'auth') {
        return ['login', 'login_failed', 'register', 'profile_update', 'password_reset', 'forgot_password'].includes(act);
      }
      if (cat === 'keys') {
        return ['key_redeemed', 'key_hwid_reset', 'admin_generate_keys', 'admin_add_key', 'admin_delete_key', 'admin_dissociate_key_on_delete', 'admin_delete_multiple_keys', 'admin_reset_key', 'admin_reset_all_keys'].includes(act);
      }
      if (cat === 'payments') {
        return ['payment_confirmed'].includes(act);
      }
      if (cat === 'admin') {
        return ['admin_edit_user', 'admin_change_role', 'admin_delete_user', 'admin_add_product', 'admin_edit_product', 'admin_delete_product', 'admin_add_promocode', 'admin_edit_promocode', 'admin_delete_promocode', 'admin_ban_ip', 'admin_unban_ip'].includes(act);
      }
      if (cat === 'discord') {
        return ['discord_link', 'discord_role_granted'].includes(act);
      }
      return true;
    });
  }
  
  // 2. Filter by free text search (username, ip, action type label, or changes description)
  if (q !== '') {
    filtered = filtered.filter(log => {
      const username = (log.username || '').toLowerCase();
      const ip = (log.ip || '').toLowerCase();
      const action = (log.action || '').toLowerCase();
      
      const actionMap = {
        register: 'inscription',
        login: 'connexion',
        login_failed: 'échec connexion',
        profile_update: 'maj profil',
        password_reset: 'réinit mdp',
        key_redeemed: 'clé enregistrée',
        key_hwid_reset: 'reset hwid',
        payment_confirmed: 'paiement',
        admin_delete_user: 'suppr utilisateur',
        admin_change_role: 'changement rôle',
        admin_edit_user: 'modif utilisateur',
        admin_add_product: 'ajout produit',
        admin_edit_product: 'modif produit',
        admin_delete_product: 'suppr produit',
        admin_generate_keys: 'génér clés',
        admin_add_key: 'ajout clé',
        admin_delete_key: 'suppr clé',
        admin_dissociate_key_on_delete: 'dissociation clé',
        admin_delete_multiple_keys: 'suppr clés',
        admin_add_promocode: 'ajout promo',
        admin_edit_promocode: 'modif promo',
        admin_delete_promocode: 'suppr promo',
        admin_reset_key: 'reset hwid',
        admin_reset_all_keys: 'Reset HWID global',
        admin_ban_ip: 'ban ip',
        admin_unban_ip: 'unban ip',
        discord_link: 'rôle discord',
        discord_role_granted: 'rôle discord',
        forgot_password: 'demande mdp'
      };
      
      const actionLabel = (actionMap[log.action] || '').toLowerCase();
      
      let detailsText = '';
      if (log.details) {
        if (typeof log.details === 'string') {
          detailsText = log.details.toLowerCase();
        } else {
          detailsText = JSON.stringify(log.details).toLowerCase();
        }
      }
      
      return username.includes(q) || 
             ip.includes(q) || 
             action.includes(q) || 
             actionLabel.includes(q) ||
             detailsText.includes(q);
    });
  }
  
  renderLogs(filtered);
}

function clearLogFilters() {
  const searchInput = document.getElementById('log-search');
  const catSelect = document.getElementById('log-category-filter');
  
  if (searchInput) searchInput.value = '';
  if (catSelect) catSelect.value = 'all';
  
  filterAndRenderLogs();
}

function renderLogs(logs) {
  const tbody = document.getElementById('logs-tbody');
  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:30px;">Aucun log disponible.</td></tr>`;
    return;
  }
  
  const actionIcons = {
    register:          { icon: '✨', label: 'Inscription' },
    login:             { icon: '🔐', label: 'Connexion' },
    login_failed:      { icon: '⚠️', label: 'Échec connexion' },
    profile_update:    { icon: '👤', label: 'MàJ Profil' },
    password_reset:    { icon: '🔑', label: 'Réinit. MdP' },
    key_redeemed:      { icon: '🎫', label: 'Clé enregistrée' },
    key_hwid_reset:      { icon: '🌐', label: 'Reset HWID (Client)' },
    payment_confirmed: { icon: '💰', label: 'Paiement' },
    admin_delete_user: { icon: '🗑️', label: 'Suppr. Utilisateur' },
    admin_change_role: { icon: '🔄', label: 'Changement Rôle' },
    admin_edit_user:   { icon: '✍️', label: 'Modif. Utilisateur' },
    admin_add_product: { icon: '📦', label: 'Ajout Produit' },
    admin_edit_product:{ icon: '✏️', label: 'Modif. Produit' },
    admin_delete_product: { icon: '❌', label: 'Suppr. Produit' },
    admin_generate_keys: { icon: '⚙️', label: 'Génér. Clés' },
    admin_add_key:     { icon: '➕', label: 'Ajout Clé' },
    admin_delete_key:  { icon: '➖', label: 'Suppr. Clé' },
    admin_dissociate_key_on_delete: { icon: '🔌', label: 'Dissociation Clé' },
    admin_delete_multiple_keys: { icon: '🗑️', label: 'Suppr. Clés (Lot)' },
    admin_add_promocode: { icon: '🏷️', label: 'Ajout Promo' },
    admin_edit_promocode: { icon: '📝', label: 'Modif. Promo' },
    admin_delete_promocode: { icon: '🛑', label: 'Suppr. Promo' },
    admin_reset_key:   { icon: '🔄', label: 'Reset HWID (Admin)' },
    admin_reset_all_keys: { icon: '🔁', label: 'Reset HWID Global' },
    admin_ban_ip:      { icon: '🚫', label: 'Ban IP' },
    admin_unban_ip:    { icon: '🔓', label: 'Unban IP' },
    discord_link:      { icon: '👾', label: 'Rôle Discord' },
    discord_role_granted: { icon: '👾', label: 'Rôle Discord' },
    forgot_password:   { icon: '✉️', label: 'Demande MdP' }
  };

  const codeStyle = `background:rgba(255,255,255,0.08); padding:2px 6px; border-radius:4px; font-family:monospace; border:1px solid rgba(255,255,255,0.12); color:var(--text-primary); font-size:0.75rem; display:inline-block; white-space:nowrap;`;
  const codeHtml = (str) => `<code style="${codeStyle}">${str}</code>`;
  
  const tagStyle = (bg, color, border) => `background:${bg}; color:${color}; border:1px solid ${border}; padding:2px 8px; border-radius:4px; font-size:0.7rem; font-weight:600; display:inline-block; white-space:nowrap;`;

  function formatDetails(log) {
    const details = log.details || {};
    const fieldTranslations = {
      username: 'nom d\'utilisateur',
      discord_id: 'identifiant Discord',
      discord_key: 'clé Railway',
      role: 'grade/rôle',
      password: 'mot de passe',
      email: 'adresse e-mail',
      has_paid: 'accès activé',
      paid_at: 'date de paiement',
      payment_method: 'moyen de paiement',
      hwid_resets: 'limite réinitialisations',
      payment_email: 'e-mail de paiement',
      payment_email_sent: 'e-mail de confirmation',
      discord_avatar: 'avatar Discord',
      discord_avatar_decoration: "décoration d'avatar",
      created_at: 'date de création',
      paypal_confirmed: 'PayPal confirmé',
      paypal_pending_note: 'note PayPal en attente',
      shop_id: 'ID boutique'
    };

    function formatChangesText(changes, updates) {
      if (!updates || updates.length === 0) return 'aucune modif';
      
      const actualChanges = updates.filter(u => {
        if (u === 'paid_at') return false; // Exclure le changement de date de paiement des logs
        const change = changes ? changes[u] : null;
        if (!change) return false;
        let oldVal = change.old;
        let newVal = change.new;
        if (oldVal === undefined || oldVal === null) oldVal = '';
        if (newVal === undefined || newVal === null) newVal = '';
        return String(oldVal).trim() !== String(newVal).trim();
      });

      if (actualChanges.length === 0) return 'sauvegarde (sans modif)';

      const htmlParts = [];
      actualChanges.forEach(u => {
        const fieldLabel = fieldTranslations[u] || u;
        const change = changes[u];
        let oldVal = change.old;
        let newVal = change.new;
        if (oldVal === undefined || oldVal === null || oldVal === '') oldVal = 'vide';
        if (newVal === undefined || newVal === null || newVal === '') newVal = 'vide';
        
        if (u === 'password') {
          if (oldVal !== 'vide') oldVal = maskString(oldVal);
          if (newVal !== 'vide') newVal = maskString(newVal);
        }
        
        // Format dates nicely
        if ((u === 'paid_at' || u === 'created_at') && oldVal !== 'vide' && newVal !== 'vide') {
          try {
            if (oldVal !== 'vide' && oldVal.includes('-')) {
              oldVal = new Date(oldVal).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + new Date(oldVal).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
            }
            if (newVal !== 'vide' && newVal.includes('-')) {
              newVal = new Date(newVal).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' ' + new Date(newVal).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
            }
          } catch(e){}
        }

        if (typeof oldVal === 'boolean') oldVal = oldVal ? 'oui' : 'non';
        if (typeof newVal === 'boolean') newVal = newVal ? 'oui' : 'non';
        if (u === 'role') {
          oldVal = oldVal.toUpperCase();
          newVal = newVal.toUpperCase();
        }
        
        const changeText = `${escHtml(fieldLabel)} : <span style="opacity:0.7; text-decoration:line-through;">${escHtml(oldVal)}</span> ➔ <span style="color:#fff; font-weight:bold;">${escHtml(newVal)}</span>`;
        
        if (u === 'paid_at') {
          htmlParts.push({ isDate: true, content: changeText });
        } else {
          htmlParts.push({ isDate: false, content: changeText });
        }
      });

      let result = '';
      htmlParts.forEach((part, index) => {
        if (part.isDate) {
          if (result !== '') {
            result += '<br>⏰ ' + part.content;
          } else {
            result += '⏰ ' + part.content;
          }
        } else {
          if (result !== '') {
            const prevPart = htmlParts[index - 1];
            if (prevPart && prevPart.isDate) {
              result += '<br>' + part.content;
            } else {
              result += ', ' + part.content;
            }
          } else {
            result += part.content;
          }
        }
      });
      
      return result;
    }

    const userText = details.target_user ? `<span style="color:var(--text-primary); font-weight:600;">${escHtml(details.target_user)}</span>` : 'inconnu';

    switch (log.action) {
      case 'register':
        if (details.discord_key) {
          return `Inscription avec clé : ${codeHtml(escHtml(details.discord_key))}`;
        }
        return `Inscription (Invité)`;
      
      case 'login':
        return `Connexion réussie`;
      
      case 'login_failed':
        return `Échec connexion`;
      
      case 'profile_update': {
        const updates = details.updates || [];
        if (updates.length === 0) return `Profil sauvegardé (sans modif)`;
        return `Modif profil : ${formatChangesText(details.changes, updates)}`;
      }
      
      case 'password_reset':
        return `MdP réinitialisé`;
      
      case 'key_redeemed':
        return `Clé activée : ${codeHtml(escHtml(details.key))}`;
      
      case 'key_hwid_reset':
        return `Reset HWID (Client)`;
      
      case 'payment_confirmed': {
        const method = details.method || 'stripe';
        const amountVal = details.amount || '19.99';
        const amountText = ` de <strong style="color: #22c55e;">${escHtml(amountVal)} €</strong>`;
        const keyText = details.key_generated ? ` - Clé : ${codeHtml(escHtml(details.key_generated))}` : '';
        const methodLabel = method === 'paypal' ? 'PayPal' : method === 'paypal_manual' ? 'PayPal Manuel' : 'Stripe';
        const methodColor = method.startsWith('paypal') ? '#0070ba' : '#635bff';
        const methodBg = method.startsWith('paypal') ? 'rgba(0,112,186,0.15)' : 'rgba(99,91,255,0.15)';
        const methodBorder = method.startsWith('paypal') ? 'rgba(0,112,186,0.3)' : 'rgba(99,91,255,0.3)';
        return `Paiement${amountText} <span style="${tagStyle(methodBg, methodColor, methodBorder)}">${methodLabel}</span>${keyText}`;
      }
      
      case 'admin_delete_user': {
        const keyText = details.deleted_key ? ` (Clé : ${codeHtml(escHtml(details.deleted_key))})` : '';
        return `Suppr. ${userText}${keyText}`;
      }
      
      case 'admin_change_role': {
        let roleBadge = ``;
        if (details.role === 'admin') roleBadge = `<span style="${tagStyle('rgba(239,68,68,0.15)', '#ef4444', 'rgba(239,68,68,0.3)')}">👑 ADMIN</span>`;
        else if (details.role === 'vip') roleBadge = `<span style="${tagStyle('rgba(245,158,11,0.15)', '#f59e0b', 'rgba(245,158,11,0.3)')}">⭐ VIP</span>`;
        else if (details.role === 'user') roleBadge = `<span style="${tagStyle('rgba(16,185,129,0.15)', '#10b981', 'rgba(16,185,129,0.3)')}">👤 USER</span>`;
        else roleBadge = `<span style="${tagStyle('rgba(107,114,128,0.15)', '#9ca3af', 'rgba(107,114,128,0.3)')}">${escHtml((details.role || '').toUpperCase())}</span>`;
        return `Grade de ${userText} changé en ${roleBadge}`;
      }
      
      case 'admin_edit_user': {
        const updates = details.updates || [];
        if (updates.length === 0) return `Modif ${userText} (sans modif)`;
        return `Modif ${userText} : ${formatChangesText(details.changes, updates)}`;
      }
      
      case 'admin_add_product':
        return `Produit créé : <strong>${escHtml(details.name)}</strong> (${escHtml(details.price)} €)`;
      
      case 'admin_edit_product': {
        const updates = details.updates || [];
        return `Modif produit <strong>${escHtml(details.name)}</strong> (${escHtml(updates.join(', '))})`;
      }
      
      case 'admin_delete_product':
        return `Produit suppr. ID : ${codeHtml(escHtml(details.product_id))}`;
      
      case 'admin_generate_keys': {
        const duration = details.duration_days ? `${details.duration_days}j` : 'à vie';
        return `Génération de <strong>${escHtml(details.count)}</strong> clés (${duration})`;
      }
      
      case 'admin_add_key': {
        const duration = details.duration_days ? `${details.duration_days}j` : 'à vie';
        return `Clé ajoutée : ${codeHtml(escHtml(details.code))} (${duration})`;
      }
      
      case 'admin_delete_key':
        return `Clé suppr. : ${codeHtml(escHtml(details.code))}`;
      
      case 'admin_dissociate_key_on_delete':
        return `Clé ${codeHtml(escHtml(details.code))} déliée de ${userText}`;
      
      case 'admin_delete_multiple_keys': {
        const codesCount = details.codes ? details.codes.length : 0;
        return `Lot de <strong>${codesCount}</strong> clés suppr.`;
      }
      
      case 'admin_add_promocode': {
        const discountText = details.type === 'percent' ? `-${details.discount}%` : `-${details.discount} €`;
        return `Code promo créé : <strong>${escHtml(details.code)}</strong> (${discountText})`;
      }
      
      case 'admin_edit_promocode':
        return `Code promo ${codeHtml(escHtml(details.code))} modifié`;
      
      case 'admin_delete_promocode':
        return `Code promo ${codeHtml(escHtml(details.code))} suppr.`;
      
      case 'admin_reset_key':
        return `Reset HWID clé : ${codeHtml(escHtml(details.code))}`;
      
      case 'admin_reset_all_keys':
        return `Reset HWID global (toutes les clés)`;
      
      case 'admin_ban_ip':
        return `IP bannie : <strong>${escHtml(details.banned_ip)}</strong>`;
      
      case 'admin_unban_ip':
        return `IP débannie : <strong>${escHtml(details.unbanned_ip)}</strong>`;
      
      case 'discord_link': {
        let roleBadge = ``;
        if (details.role === 'admin') roleBadge = `<span style="${tagStyle('rgba(239,68,68,0.15)', '#ef4444', 'rgba(239,68,68,0.3)')}">👑 ADMIN</span>`;
        else if (details.role === 'vip') roleBadge = `<span style="${tagStyle('rgba(245,158,11,0.15)', '#f59e0b', 'rgba(245,158,11,0.3)')}">⭐ VIP</span>`;
        else if (details.role === 'user') roleBadge = `<span style="${tagStyle('rgba(16,185,129,0.15)', '#10b981', 'rgba(16,185,129,0.3)')}">👤 USER</span>`;
        else roleBadge = `<span style="${tagStyle('rgba(107,114,128,0.15)', '#9ca3af', 'rgba(107,114,128,0.3)')}">${escHtml((details.role || '').toUpperCase())}</span>`;
        return `Liaison Discord (${roleBadge})`;
      }
      
      case 'discord_role_granted': {
        let role = details.role_type || 'Customer';
        if (role.toLowerCase() === 'customer') role = 'Client';
        let roleBadge = '';
        if (role.toLowerCase() === 'vip') {
          roleBadge = `<span style="${tagStyle('rgba(245,158,11,0.15)', '#f59e0b', 'rgba(245,158,11,0.3)')}">⭐ VIP</span>`;
        } else if (role.toLowerCase() === 'admin') {
          roleBadge = `<span style="${tagStyle('rgba(239,68,68,0.15)', '#ef4444', 'rgba(239,68,68,0.3)')}">👑 ADMIN</span>`;
        } else if (role.toLowerCase() === 'client') {
          roleBadge = `<span style="${tagStyle('rgba(16,185,129,0.15)', '#10b981', 'rgba(16,185,129,0.3)')}">👤 CLIENT</span>`;
        } else {
          roleBadge = `<span style="${tagStyle('rgba(88,101,242,0.15)', '#5865f2', 'rgba(88,101,242,0.3)')}">${escHtml(role.toUpperCase())}</span>`;
        }
        return `Rôle Discord ${roleBadge} accordé`;
      }
      
      case 'forgot_password':
        return `Lien de récup. envoyé`;
      
      default:
        return Object.keys(details).length > 0 ? JSON.stringify(details) : '—';
    }
  }

  tbody.innerHTML = logs.map(log => {
    const info = actionIcons[log.action] || { icon: '📋', label: log.action };
    const cssClass = `log-${log.action}`;
    const formattedDets = formatDetails(log);
    
    // Target user extraction
    let targetUser = '—';
    if (log.details && log.details.target_user) {
      targetUser = log.details.target_user;
    }
    
    // Merge into a single html display on the same line
    let userCellHtml = '';
    if (log.username) {
      let authorHtml = '';
      if (log.username === 'admin') {
        authorHtml = `<span style="background:rgba(239,68,68,0.12); color:#ef4444; border:1px solid rgba(239,68,68,0.25); padding:2px 6px; border-radius:4px; font-weight:600; font-size:0.75rem;">👑 ${escHtml(log.username)}</span>`;
      } else {
        authorHtml = `<span style="background:rgba(255,255,255,0.06); color:var(--text-secondary); border:1px solid rgba(255,255,255,0.1); padding:2px 6px; border-radius:4px; font-weight:500; font-size:0.75rem;">👤 ${escHtml(log.username)}</span>`;
      }
      
      if (targetUser !== '—' && targetUser !== log.username) {
        const targetHtml = `<span style="background:rgba(59,130,246,0.12); color:#3b82f6; border:1px solid rgba(59,130,246,0.25); padding:2px 6px; border-radius:4px; font-weight:600; font-size:0.75rem;">🎯 ${escHtml(targetUser)}</span>`;
        userCellHtml = `${authorHtml} <span style="color:var(--text-muted); font-size:0.8rem; margin:0 4px;">➔</span> ${targetHtml}`;
      } else {
        userCellHtml = authorHtml;
      }
    } else {
      userCellHtml = '<span style="color:var(--text-muted)">—</span>';
    }
    
    return `
      <tr>
        <td>
          <span class="log-action ${cssClass}">
            ${info.icon} ${info.label}
          </span>
        </td>
        <td style="font-size:0.82rem; color:var(--text-secondary); max-width: 400px; word-break: break-word;">
          ${formattedDets}
        </td>
        <td style="white-space:nowrap; vertical-align:middle;">${userCellHtml}</td>
        <td style="font-family:monospace; font-size:0.8rem; color:var(--text-muted);">${log.ip || '—'}</td>
        <td style="font-size:0.8rem; color:var(--text-muted);">${formatDateTime(log.created_at)}</td>
      </tr>
    `;
  }).join('');
}

// ─── MODALS ───────────────────────────────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('active');
}
function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('active');
}
document.querySelectorAll('.modal-backdrop').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m) m.classList.remove('active'); });
});

// ─── ALERT ────────────────────────────────────────────────────────────────────
function showAdminAlert(msg, type = 'error') {
  const el = document.getElementById('admin-alert');
  if (el) {
    const icon = type === 'error' ? '⚠️' : type === 'success' ? '✅' : 'ℹ️';
    el.className = `alert alert-${type}`;
    el.innerHTML = `${icon} ${msg}`;
    el.style.display = 'flex';
    setTimeout(() => { el.style.display = 'none'; }, 4000);
  }

  if (window.showToast) {
    showToast(msg, type === 'error' ? 'error' : type === 'success' ? 'success' : 'info');
  }
}

// ─── LOGOUT ───────────────────────────────────────────────────────────────────
function logout() { localStorage.clear(); window.location.href = 'admin-login.html'; }

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function maskString(str) {
  if (!str) return '—';
  if (str.length <= 4) return '****';
  return str.slice(0, 3) + '•'.repeat(Math.min(str.length - 3, 8));
}
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function copyAdminKey(key, btn) {
  navigator.clipboard.writeText(key).then(() => {
    const orig = btn.textContent;
    btn.textContent = '✅';
    setTimeout(() => { btn.textContent = orig; }, 1500);
  });
}
function formatDate(d) {
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function formatDateTime(d) {
  return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ─── RAILWAY CONTROL FUNCTIONS ────────────────────────────────────────────────
async function loadRailwayData() {
  const tbodyKeys = document.getElementById('railway-keys-tbody');
  const tbodyIps = document.getElementById('railway-ips-tbody');
  const tbodyLogs = document.getElementById('railway-logs-tbody');

  tbodyKeys.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 20px;">Chargement en cours...</td></tr>`;
  tbodyIps.innerHTML = `<tr><td colspan="2" style="text-align:center; padding: 20px;">Chargement...</td></tr>`;
  tbodyLogs.innerHTML = `<tr><td colspan="4" style="text-align:center; padding: 20px;">Chargement...</td></tr>`;

  try {
    const res = await apiFetch('/api/admin/railway/status');
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de la récupération des données Railway.', 'error');
      return;
    }

    railwayCodes = data.codes || {};
    filterRailwayKeys();
    renderRailwayBannedIps(data.banned_ips || []);
    railwayLogs = data.logs || [];
    renderRailwayLogs(railwayLogs);
  } catch (err) {
    showAdminAlert('Impossible de charger les données de la clé Railway.', 'error');
  }
}


function renderRailwayKeys(codes) {
  const tbody = document.getElementById('railway-keys-tbody');
  const countEl = document.getElementById('railway-keys-count');
  const keys = Object.keys(codes);

  countEl.textContent = `${keys.length} clé(s) active(s) sur Railway`;

  // Reset selection states
  const masterCheckbox = document.getElementById('select-all-keys');
  if (masterCheckbox) masterCheckbox.checked = false;
  updateBulkDeleteButton();

  if (keys.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color: var(--text-muted); padding: 40px;">Aucune clé configurée sur Railway.</td></tr>`;
    const expandContainer = document.getElementById('railway-keys-expand-container');
    if (expandContainer) expandContainer.style.display = 'none';
    return;
  }

  // Determine if we should paginate/collapse
  const searchInput = document.getElementById('search-keys-input');
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  
  let displayKeys = keys;
  const isFiltering = q.length > 0;
  
  const expandContainer = document.getElementById('railway-keys-expand-container');
  const expandBtn = document.getElementById('railway-keys-expand-btn');

  if (!isFiltering && keys.length > 5) {
    if (expandContainer) expandContainer.style.display = 'block';
    if (!railwayKeysExpanded) {
      displayKeys = keys.slice(0, 5);
      if (expandBtn) expandBtn.innerHTML = `👁️ Déplier (${keys.length - 5} clés masquées)`;
    } else {
      if (expandBtn) expandBtn.innerHTML = `👁️ Replier`;
    }
  } else {
    if (expandContainer) expandContainer.style.display = 'none';
  }

  tbody.innerHTML = displayKeys.map(code => {
    const info = codes[code];
      
    const lockIpStr = info.locked_ip
      ? `<code style="color: var(--accent-3);">${escHtml(info.locked_ip)}</code>`
      : `<span style="color: var(--text-muted); font-style: italic;">Non verrouillé</span>`;

    const playerStr = info.player_name
      ? `<strong>${escHtml(info.player_name)}</strong>`
      : `<span style="color: var(--text-muted);">—</span>`;

    let expStr = `<span style="color: var(--text-muted);">Illimité</span>`;
    if (info.expires_at) {
      expStr = formatDate(info.expires_at);
    } else if (info.duration_days) {
      expStr = `<span style="color: var(--accent-3);">${info.duration_days} jour${info.duration_days > 1 ? 's' : ''} (non activée)</span>`;
    }

    // Actions
    const resetAction = info.locked_ip
      ? `<button class="btn btn-ghost btn-sm" onclick="resetRailwayLock('${escHtml(code)}')" title="Déverrouiller l'IP">🔓 Reset</button>`
      : `<button class="btn btn-ghost btn-sm" disabled style="opacity: 0.5;">🔓 Reset</button>`;

    const deleteAction = `<button class="btn btn-danger btn-sm" onclick="deleteRailwayKey('${escHtml(code)}')" title="Supprimer">🗑️</button>`;

    return `
      <tr>
        <td style="text-align: center;">
          <input type="checkbox" class="key-checkbox" value="${escHtml(code)}" onchange="updateBulkDeleteButton()">
        </td>
        <td><strong style="color: var(--text-primary); font-family: monospace;">${escHtml(code)}</strong></td>
        <td>${lockIpStr}</td>
        <td>${playerStr}</td>
        <td>${expStr}</td>
        <td>
          <div class="table-actions">
            ${resetAction}
            ${deleteAction}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function toggleSelectAllKeys(masterCheckbox) {
  const checkboxes = document.querySelectorAll('.key-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = masterCheckbox.checked;
  });
  updateBulkDeleteButton();
}

function updateBulkDeleteButton() {
  const checkboxes = document.querySelectorAll('.key-checkbox:checked');
  const btn = document.getElementById('bulk-delete-keys-btn');
  const masterCheckbox = document.getElementById('select-all-keys');
  
  if (!btn) return;
  
  if (checkboxes.length > 0) {
    btn.style.display = 'inline-flex';
    btn.textContent = `🗑️ Supprimer la sélection (${checkboxes.length})`;
  } else {
    btn.style.display = 'none';
  }

  const allCheckboxes = document.querySelectorAll('.key-checkbox');
  if (masterCheckbox && allCheckboxes.length > 0) {
    masterCheckbox.checked = (checkboxes.length === allCheckboxes.length);
  }
}

async function bulkDeleteSelectedKeys() {
  const checkboxes = document.querySelectorAll('.key-checkbox:checked');
  const codes = Array.from(checkboxes).map(cb => cb.value);
  
  if (codes.length === 0) {
    showAdminAlert('Aucune clé sélectionnée.', 'error');
    return;
  }
  
  const msg = codes.length === 1 
    ? `Supprimer définitivement la clé sélectionnée ?` 
    : `Supprimer définitivement les ${codes.length} clés sélectionnées ?`;
    
  if (!confirm(msg)) return;
  
  const btn = document.getElementById('bulk-delete-keys-btn');
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Suppression...';
  
  try {
    const res = await apiFetch('/api/admin/railway/delete-multiple', {
      method: 'POST',
      body: JSON.stringify({ codes })
    });
    
    if (!res) return;
    const data = await res.json();
    
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de la suppression groupée.', 'error');
      return;
    }
    
    const results = data.results || [];
    const deletedCount = results.filter(r => r.status === 'deleted').length;
    const failedCount = results.filter(r => r.status === 'failed').length;
    
    if (failedCount > 0) {
      showAdminAlert(`Suppression partielle : ${deletedCount} clés supprimées, ${failedCount} échecs.`, 'warning');
    } else {
      showAdminAlert(`Toutes les ${deletedCount} clés ont été supprimées avec succès !`, 'success');
    }
    
    await loadRailwayData();
    await loadStats();
    await loadUsers();
  } catch (err) {
    console.error(err);
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function renderRailwayBannedIps(banned_ips) {
  const tbody = document.getElementById('railway-ips-tbody');
  if (banned_ips.length === 0) {
    tbody.innerHTML = `<tr><td colspan="2" style="text-align:center; color: var(--text-muted); padding: 20px;">Aucune IP bannie.</td></tr>`;
    return;
  }

  tbody.innerHTML = banned_ips.map(ip => {
    return `
      <tr>
        <td><code style="font-size: 0.85rem; color: var(--error);">${escHtml(ip)}</code></td>
        <td>
          <button class="btn btn-ghost btn-sm" style="color: var(--success);" onclick="unbanRailwayIP('${escHtml(ip)}')" title="Débannir">✅ Débannir</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderRailwayLogs(logs) {
  const tbody = document.getElementById('railway-logs-tbody');
  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color: var(--text-muted); padding: 20px;">Aucun log sur Railway.</td></tr>`;
    const expandContainer = document.getElementById('railway-logs-expand-container');
    if (expandContainer) expandContainer.style.display = 'none';
    return;
  }

  const cappedLogs = logs.slice(0, 40);
  let displayLogs = cappedLogs;
  
  const expandContainer = document.getElementById('railway-logs-expand-container');
  const expandBtn = document.getElementById('railway-logs-expand-btn');

  if (cappedLogs.length > 5) {
    if (expandContainer) expandContainer.style.display = 'block';
    if (!railwayLogsExpanded) {
      displayLogs = cappedLogs.slice(0, 5);
      if (expandBtn) expandBtn.innerHTML = `👁️ Déplier (${cappedLogs.length - 5} logs masqués)`;
    } else {
      if (expandBtn) expandBtn.innerHTML = `👁️ Replier`;
    }
  } else {
    if (expandContainer) expandContainer.style.display = 'none';
  }

  tbody.innerHTML = displayLogs.map(log => {
    const timestampStr = formatDateTime(log.timestamp);
    const actionLabel = escHtml(log.action || 'LOG');
    let colorStyle = '';
    if (actionLabel.includes('FAIL')) colorStyle = 'color: var(--error);';
    if (actionLabel.includes('GEN') || actionLabel.includes('ADD')) colorStyle = 'color: var(--success);';

    return `
      <tr>
        <td><span style="font-weight:700; font-size:0.75rem; ${colorStyle}">${actionLabel}</span></td>
        <td><span style="font-size:0.8rem; color:var(--text-secondary);">${escHtml(log.message || '')}</span></td>
        <td><code style="font-size:0.75rem; color:var(--text-muted);">${escHtml(log.ip || '—')}</code></td>
        <td><span style="font-family:monospace; font-size:0.75rem; color:var(--text-muted);">${escHtml(log.code || '—')}</span></td>
      </tr>
    `;
  }).join('');
}

function toggleRailwayLogsExpand() {
  railwayLogsExpanded = !railwayLogsExpanded;
  renderRailwayLogs(railwayLogs);
}


function toggleCustomDurationInput(prefix) {
  const select = document.getElementById(`railway-${prefix}-duration-preset`);
  const container = document.getElementById(`railway-${prefix}-custom-container`);
  if (!select || !container) return;

  if (select.value === 'custom') {
    container.style.display = 'block';
    container.style.opacity = '0';
    container.style.transform = 'translateY(-10px)';
    setTimeout(() => {
      container.style.transition = 'all 0.3s ease';
      container.style.opacity = '1';
      container.style.transform = 'translateY(0)';
    }, 10);
  } else {
    container.style.display = 'none';
  }
}


// Actions wrappers
async function generateRailwayKeys() {
  const count = parseInt(document.getElementById('railway-gen-count').value) || 1;
  const preset = document.getElementById('railway-gen-duration-preset').value;
  let duration_days = null;

  if (preset === 'custom') {
    const daysVal = document.getElementById('railway-gen-days').value.trim();
    duration_days = daysVal === '' ? null : parseInt(daysVal);
  } else if (preset !== 'unlimited') {
    duration_days = parseInt(preset);
  }

  const btn = document.getElementById('railway-gen-btn');
  btn.disabled = true;
  btn.textContent = 'Génération...';

  try {
    const res = await apiFetch('/api/admin/railway/generate', {
      method: 'POST',
      body: JSON.stringify({ count, duration_days })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de la génération.', 'error');
      return;
    }
    showAdminAlert(`Génération réussie ! Clé(s) générée(s) : ${data.codes ? data.codes.join(', ') : ''}`, 'success');
    await loadRailwayData();
    await loadStats();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Générer les clés';
  }
}

async function addRailwayKey() {
  const code = document.getElementById('railway-add-code').value.trim();
  const preset = document.getElementById('railway-add-duration-preset').value;
  let duration_days = null;

  if (preset === 'custom') {
    const daysVal = document.getElementById('railway-add-days').value.trim();
    duration_days = daysVal === '' ? null : parseInt(daysVal);
  } else if (preset !== 'unlimited') {
    duration_days = parseInt(preset);
  }

  if (!code) {
    showAdminAlert('Veuillez entrer une clé.', 'error');
    return;
  }

  const btn = document.getElementById('railway-add-btn');
  btn.disabled = true;
  btn.textContent = 'Ajout...';

  try {
    const res = await apiFetch('/api/admin/railway/add', {
      method: 'POST',
      body: JSON.stringify({ code, duration_days })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de l\'ajout.', 'error');
      return;
    }
    showAdminAlert('Clé personnalisée ajoutée avec succès !', 'success');
    document.getElementById('railway-add-code').value = '';
    await loadRailwayData();
    await loadStats();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ajouter la clé';
  }
}

async function banRailwayIP() {
  const ip = document.getElementById('railway-ban-ip').value.trim();
  if (!ip) {
    showAdminAlert('Veuillez entrer une IP.', 'error');
    return;
  }

  const btn = document.getElementById('railway-ban-btn');
  btn.disabled = true;
  btn.textContent = 'Bannissement...';

  try {
    const res = await apiFetch('/api/admin/railway/ban', {
      method: 'POST',
      body: JSON.stringify({ ip })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur de bannissement.', 'error');
      return;
    }
    showAdminAlert(`IP ${ip} bannie avec succès sur Railway.`, 'success');
    document.getElementById('railway-ban-ip').value = '';
    await loadRailwayData();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Bannir l\'IP';
  }
}

async function unbanRailwayIP(ip) {
  try {
    const res = await apiFetch('/api/admin/railway/unban', {
      method: 'POST',
      body: JSON.stringify({ ip })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur de débannissement.', 'error');
      return;
    }
    showAdminAlert(`IP ${ip} débannie avec succès sur Railway.`, 'success');
    await loadRailwayData();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  }
}

async function resetRailwayLock(code) {
  try {
    const res = await apiFetch('/api/admin/railway/reset', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur de reset.', 'error');
      return;
    }
    showAdminAlert(`IP verrouillée libérée pour la clé ${code}.`, 'success');
    await loadRailwayData();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  }
}

async function resetAllRailwayLocks() {
  if (!confirm('Êtes-vous sûr de vouloir libérer les adresses IP verrouillées de TOUTES les clés ?')) return;
  try {
    const res = await apiFetch('/api/admin/railway/reset-all', { method: 'POST' });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors du reset global.', 'error');
      return;
    }
    showAdminAlert('Toutes les clés ont été déverrouillées avec succès !', 'success');
    await loadRailwayData();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  }
}

async function deleteRailwayKey(code) {
  if (!confirm(`Supprimer définitivement la clé "${code}" de Railway ?`)) return;
  try {
    const res = await apiFetch('/api/admin/railway/delete', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur de suppression.', 'error');
      return;
    }
    showAdminAlert(`Clé "${code}" supprimée avec succès sur Railway.`, 'success');
    await loadRailwayData();
    await loadStats();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  }
}

// ─── PRODUCTS ──────────────────────────────────────────────────────────────────
async function loadProducts() {
  try {
    const res = await apiFetch('/api/admin/products');
    if (!res) return;
    const data = await res.json();
    allProducts = data.products || [];
    document.getElementById('products-count').textContent = `${allProducts.length} produit(s) dans la boutique`;
    renderProducts(allProducts);
  } catch {
    showAdminAlert('Erreur lors du chargement des produits.', 'error');
  }
}

function renderProducts(products) {
  const tbody = document.getElementById('products-tbody');
  if (products.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--text-muted); padding: 40px;">Aucun produit trouvé.</td></tr>`;
    return;
  }

  tbody.innerHTML = products.map(p => {
    return `
      <tr>
        <td>
          <div style="display:flex; align-items:center; gap:10px;">
            ${p.image ? `<img src="${p.image.startsWith('http') ? p.image : '/img/' + p.image}" style="width:32px; height:32px; border-radius:4px; object-fit:cover;" onerror="this.style.display='none'">` : '<div style="width:32px; height:32px; background:var(--bg-secondary); border-radius:4px; display:flex; align-items:center; justify-content:center;">📦</div>'}
            <div>
              <strong>${escHtml(p.name)}</strong>
              <br><small style="color:var(--text-muted); font-family:monospace;">${escHtml(p.id)}</small>
            </div>
          </div>
        </td>
        <td><span class="badge" style="background:var(--bg-secondary);">${escHtml(p.category || 'N/A')}</span></td>
        <td><strong>${p.price}€</strong></td>
        <td>${escHtml(p.version || '1.0.0')}</td>
        <td>
          <div class="table-actions">
            <button class="btn btn-ghost btn-sm" onclick="openProductModal('${p.id}')" title="Modifier">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="openDeleteProductModal('${p.id}', '${escHtml(p.name.replace(/'/g, "\\'"))}')" title="Supprimer">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function openProductModal(prodId = null) {
  if (prodId) {
    const p = allProducts.find(x => x.id === prodId);
    if (p) {
      document.getElementById('edit-product-_id').value = p.id;
      document.getElementById('edit-product-id').value = p.id;
      document.getElementById('edit-product-name').value = p.name || '';
      document.getElementById('edit-product-category').value = p.category || 'utilities';
      document.getElementById('edit-product-price').value = p.price || 0;
      document.getElementById('edit-product-image').value = p.image || '';
      document.getElementById('edit-product-link').value = p.stripeLink || '';
      document.getElementById('edit-product-short').value = p.shortDesc || '';
      document.getElementById('edit-product-long').value = p.longDesc || '';
      document.getElementById('edit-product-features').value = p.features ? p.features.join(', ') : '';
      document.getElementById('edit-product-frameworks').value = p.frameworks ? p.frameworks.join(', ') : '';
    }
  } else {
    // New product
    document.getElementById('edit-product-_id').value = '';
    document.getElementById('edit-product-id').value = '';
    document.getElementById('edit-product-name').value = '';
    document.getElementById('edit-product-category').value = 'utilities';
    document.getElementById('edit-product-price').value = '';
    document.getElementById('edit-product-image').value = '';
    document.getElementById('edit-product-link').value = '';
    document.getElementById('edit-product-short').value = '';
    document.getElementById('edit-product-long').value = '';
    document.getElementById('edit-product-features').value = '';
    document.getElementById('edit-product-frameworks').value = '';
  }
  document.getElementById('edit-product-modal').classList.add('active');
}

async function submitEditProduct() {
  const _id = document.getElementById('edit-product-_id').value;
  const id = document.getElementById('edit-product-id').value.trim();
  const name = document.getElementById('edit-product-name').value.trim();
  const category = document.getElementById('edit-product-category').value;
  const price = document.getElementById('edit-product-price').value;
  const image = document.getElementById('edit-product-image').value.trim();
  const stripeLink = document.getElementById('edit-product-link').value.trim();
  const shortDesc = document.getElementById('edit-product-short').value.trim();
  const longDesc = document.getElementById('edit-product-long').value.trim();
  const featuresStr = document.getElementById('edit-product-features').value;
  const frameworksStr = document.getElementById('edit-product-frameworks').value;

  if (!id || !name || !price) {
    showAdminAlert('L\'ID, le nom et le prix sont obligatoires.', 'error');
    return;
  }

  const features = featuresStr.split(',').map(f => f.trim()).filter(f => f.length > 0);
  const frameworks = frameworksStr.split(',').map(fw => fw.trim()).filter(fw => fw.length > 0);

  const payload = {
    id, name, category, price, image, stripeLink, shortDesc, longDesc, features, frameworks,
    version: '1.0.0', escrow: 'Oui', dependencies: 'Aucune'
  };

  const btn = document.getElementById('edit-product-btn');
  btn.disabled = true;
  btn.textContent = 'Enregistrement...';

  try {
    let res;
    if (_id) { // Edit
      res = await apiFetch(`/api/admin/products/${_id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else { // Create
      res = await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }
    
    if (!res) return;
    const data = await res.json();
    if (!res.ok) {
      showAdminAlert(data.error || 'Erreur lors de l\'enregistrement.', 'error');
      return;
    }
    
    showAdminAlert('Produit enregistré avec succès.', 'success');
    closeModal('edit-product-modal');
    await loadProducts();
  } catch {
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
  }
}

function openDeleteProductModal(id, name) {
  deleteTargetId = id;
  document.getElementById('delete-product-name').textContent = name;
  document.getElementById('delete-product-modal').classList.add('active');
}

async function confirmDeleteProduct() {
  if (!deleteTargetId) return;
  try {
    const res = await apiFetch(`/api/admin/products/${deleteTargetId}`, { method: 'DELETE' });
    if (!res) return;
    if (!res.ok) {
      const data = await res.json();
      showAdminAlert(data.error || 'Erreur de suppression.', 'error');
      return;
    }
    showAdminAlert('Produit supprimé.', 'success');
    closeModal('delete-product-modal');
    await loadProducts();
  } catch {
    showAdminAlert('Erreur lors de la suppression.', 'error');
  }
}



init();



// ─── PROMO CODES ──────────────────────────────────────────────────────────────
let allPromocodes = [];
let deletePromoTargetId = null;

async function loadPromocodes() {
  try {
    const res = await apiFetch('/api/admin/promocodes');
    if (!res) return;
    const data = await res.json();
    allPromocodes = data.promocodes || [];
    
    // Update count and mini-stats
    document.getElementById('promocodes-count').textContent = `${allPromocodes.length} code(s) promotionnel(s) configuré(s)`;
    
    const activeCount = allPromocodes.filter(p => p.status === 'active').length;
    const totalUses = allPromocodes.reduce((acc, p) => acc + (Number(p.uses) || 0), 0);
    
    const statActiveEl = document.getElementById('stat-active-promos');
    const statUsesEl = document.getElementById('stat-total-uses');
    if (statActiveEl) statActiveEl.textContent = `${activeCount} actif(s)`;
    if (statUsesEl) statUsesEl.textContent = `${totalUses} utilisation(s)`;

    filterPromocodes();
  } catch (err) {
    console.error(err);
    showAdminAlert('Erreur lors du chargement des codes promo.', 'error');
  }
}

function filterPromocodes() {
  const searchInput = document.getElementById('search-promos-input');
  const filterStatus = document.getElementById('filter-promos-status');
  
  const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
  const statusFilter = filterStatus ? filterStatus.value : 'all';

  const filtered = allPromocodes.filter(p => {
    // Search match
    const codeMatch = p.code.toLowerCase().includes(q);
    const targetMatch = (p.target_product || '').toLowerCase().includes(q);
    const matchesQuery = !q || codeMatch || targetMatch;

    // Status match
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;

    return matchesQuery && matchesStatus;
  });

  renderPromocodes(filtered);
}

function renderPromocodes(promos) {
  const tbody = document.getElementById('promocodes-tbody');
  if (!tbody) return;

  if (promos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color: var(--text-muted); padding: 40px;">Aucun code promo correspondant trouvé.</td></tr>`;
    return;
  }

  tbody.innerHTML = promos.map(p => {
    const isPercent = p.type === 'percentage';
    const discountBadge = isPercent
      ? `<span class="badge" style="background: rgba(168,85,247,0.15); color: #c084fc; border: 1px solid rgba(168,85,247,0.3); font-weight: 700; padding: 4px 8px;">-${p.value}%</span>`
      : `<span class="badge" style="background: rgba(16,185,129,0.15); color: #34d399; border: 1px solid rgba(16,185,129,0.3); font-weight: 700; padding: 4px 8px;">-${Number(p.value).toFixed(2)} €</span>`;

    // Target product label
    let targetLabel = `<span style="color: var(--text-secondary); font-size: 0.85rem;">🌐 Tous les produits</span>`;
    if (p.target_product === 'ghost_lua') {
      targetLabel = `<span style="color: #c084fc; font-weight: 600; font-size: 0.85rem;">👻 Ghost Lua</span>`;
    } else if (p.target_product === 'ghost_vip') {
      targetLabel = `<span style="color: #fbbf24; font-weight: 600; font-size: 0.85rem;">⭐ GHOST V.I.P</span>`;
    } else if (p.target_product && p.target_product !== 'all') {
      targetLabel = `<span style="color: var(--text-primary); font-weight: 600; font-size: 0.85rem;">${escHtml(p.target_product)}</span>`;
    }

    // Min amount badge if any
    const minAmountStr = p.min_amount 
      ? `<div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 3px;">Min. ${Number(p.min_amount).toFixed(2)} €</div>` 
      : '';

    // Uses & Progress
    const usesCount = Number(p.uses) || 0;
    const maxUses = p.max_uses !== null && p.max_uses !== undefined ? Number(p.max_uses) : null;
    let usesStr = `<strong>${usesCount}</strong> / <span style="color:var(--text-muted);">${maxUses !== null ? maxUses : '∞'}</span>`;
    if (maxUses !== null && maxUses > 0) {
      const pct = Math.min(100, Math.round((usesCount / maxUses) * 100));
      const barColor = pct >= 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : '#a855f7';
      usesStr += `
        <div style="width: 100%; max-width: 100px; height: 5px; background: rgba(255,255,255,0.1); border-radius: 3px; margin-top: 4px; overflow: hidden;">
          <div style="width: ${pct}%; height: 100%; background: ${barColor}; border-radius: 3px;"></div>
        </div>
      `;
    }

    // Status Badge
    const statusMap = {
      active: { label: '🟢 Actif', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.3)', color: '#10b981' },
      disabled: { label: '⏸️ En pause', bg: 'rgba(148,163,184,0.12)', border: 'rgba(148,163,184,0.3)', color: '#94a3b8' },
      expired: { label: '🟡 Expiré', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.3)', color: '#f59e0b' },
      depleted: { label: '🔴 Épuisé', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.3)', color: '#ef4444' }
    };
    const currentStatus = statusMap[p.status] || statusMap.active;
    const statusBadge = `<span class="badge" style="background: ${currentStatus.bg}; border: 1px solid ${currentStatus.border}; color: ${currentStatus.color}; font-weight: 600;">${currentStatus.label}</span>`;

    // Expiry date
    let expiryStr = `<span style="color: var(--text-muted);">Illimitée</span>`;
    if (p.expiry_date) {
      const expDate = new Date(p.expiry_date);
      const isPast = expDate < new Date();
      expiryStr = `<span style="color: ${isPast ? '#f59e0b' : 'var(--text-secondary)'}; font-size: 0.85rem;">${expDate.toLocaleDateString('fr-FR')}</span>`;
    }

    // Toggle button icon and tooltip
    const isPaused = p.active === false;
    const toggleIcon = isPaused ? '▶️' : '⏸️';
    const toggleTitle = isPaused ? 'Activer le code' : 'Mettre en pause';

    return `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 8px;">
            <code style="background: rgba(168,85,247,0.1); color: #c084fc; padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 0.95rem; letter-spacing: 0.5px; border: 1px solid rgba(168,85,247,0.25);">${escHtml(p.code)}</code>
            <button class="btn btn-ghost btn-sm" onclick="copyPromoCode('${escHtml(p.code)}')" style="padding: 2px 6px; font-size: 0.75rem;" title="Copier le code">📋</button>
            <button class="btn btn-ghost btn-sm" onclick="copyPromoDirectLink('${escHtml(p.code)}', '${escHtml(p.target_product || 'all')}')" style="padding: 2px 6px; font-size: 0.75rem;" title="Copier le lien direct avec réduction">🔗</button>
          </div>
        </td>
        <td>
          ${discountBadge}
          ${minAmountStr}
        </td>
        <td>${targetLabel}</td>
        <td>${usesStr}</td>
        <td>${statusBadge}</td>
        <td>${expiryStr}</td>
        <td style="text-align: right;">
          <div class="table-actions" style="justify-content: flex-end;">
            <button class="btn btn-ghost btn-sm" onclick="togglePromoActive('${p._id}')" title="${toggleTitle}">${toggleIcon}</button>
            <button class="btn btn-ghost btn-sm" onclick="openPromoModal('${p._id}')" title="Modifier">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="openDeletePromoModal('${p._id}', '${escHtml(p.code.replace(/'/g, "\\'"))}')" title="Supprimer">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function updatePromoValuePlaceholder() {
  const type = document.getElementById('edit-promo-type').value;
  const unitLabel = document.getElementById('promo-unit-label');
  const valInput = document.getElementById('edit-promo-value');
  if (type === 'percentage') {
    if (unitLabel) unitLabel.textContent = '%';
    if (valInput) valInput.placeholder = 'ex: 20';
  } else {
    if (unitLabel) unitLabel.textContent = '€';
    if (valInput) valInput.placeholder = 'ex: 5';
  }
}

function generateRandomPromoCode() {
  const prefixes = ['GHOST', 'VIP', 'FLASH', 'SPECIAL', 'SAVE', 'PROMO', 'OFF'];
  const discounts = [10, 15, 20, 25, 30, 50];
  const randPrefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const randDiscount = discounts[Math.floor(Math.random() * discounts.length)];
  const randCode = `${randPrefix}${randDiscount}`;

  const codeInput = document.getElementById('edit-promo-code');
  if (codeInput) {
    codeInput.value = randCode;
    codeInput.focus();
  }
}

function openPromoModal(promoId = null) {
  if (promoId) {
    const p = allPromocodes.find(x => x._id === promoId);
    if (p) {
      document.getElementById('promo-modal-title').textContent = '✏️ Modifier le Code Promo';
      document.getElementById('edit-promo-_id').value = p._id;
      document.getElementById('edit-promo-code').value = p.code || '';
      document.getElementById('edit-promo-type').value = p.type || 'percentage';
      document.getElementById('edit-promo-value').value = p.value || '';
      document.getElementById('edit-promo-target').value = p.target_product || 'all';
      document.getElementById('edit-promo-max-uses').value = p.max_uses !== null && p.max_uses !== undefined ? p.max_uses : '';
      document.getElementById('edit-promo-min-amount').value = p.min_amount !== null && p.min_amount !== undefined ? p.min_amount : '';
      document.getElementById('edit-promo-expiry').value = p.expiry_date ? p.expiry_date.split('T')[0] : '';
      document.getElementById('edit-promo-active').checked = p.active !== false;
    }
  } else {
    document.getElementById('promo-modal-title').textContent = '🏷️ Créer un Code Promo';
    document.getElementById('edit-promo-_id').value = '';
    document.getElementById('edit-promo-code').value = '';
    document.getElementById('edit-promo-type').value = 'percentage';
    document.getElementById('edit-promo-value').value = '';
    document.getElementById('edit-promo-target').value = 'all';
    document.getElementById('edit-promo-max-uses').value = '';
    document.getElementById('edit-promo-min-amount').value = '';
    document.getElementById('edit-promo-expiry').value = '';
    document.getElementById('edit-promo-active').checked = true;
  }
  updatePromoValuePlaceholder();
  document.getElementById('edit-promo-modal').classList.add('active');
}

async function submitEditPromo() {
  const _id = document.getElementById('edit-promo-_id').value;
  const code = document.getElementById('edit-promo-code').value.trim();
  const type = document.getElementById('edit-promo-type').value;
  const value = document.getElementById('edit-promo-value').value;
  const targetProduct = document.getElementById('edit-promo-target').value;
  const maxUses = document.getElementById('edit-promo-max-uses').value;
  const minAmount = document.getElementById('edit-promo-min-amount').value;
  const expiry = document.getElementById('edit-promo-expiry').value;
  const active = document.getElementById('edit-promo-active').checked;

  if (!code || !value) {
    showAdminAlert('Le code et la valeur de remise sont obligatoires.', 'error');
    return;
  }

  const numValue = Number(value);
  if (isNaN(numValue) || numValue <= 0) {
    showAdminAlert('La valeur de la remise doit être un nombre positif.', 'error');
    return;
  }
  if (type === 'percentage' && numValue > 100) {
    showAdminAlert('Le pourcentage de remise ne peut pas dépasser 100%.', 'error');
    return;
  }

  const payload = {
    code,
    type,
    value: numValue,
    target_product: targetProduct || 'all',
    max_uses: maxUses ? Number(maxUses) : null,
    min_amount: minAmount ? Number(minAmount) : null,
    expiry_date: expiry || null,
    active
  };

  const btn = document.getElementById('edit-promo-btn');
  btn.disabled = true;
  btn.textContent = 'Enregistrement...';

  try {
    let res;
    if (_id) {
      res = await apiFetch(`/api/admin/promocodes/${_id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      res = await apiFetch('/api/admin/promocodes', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    if (res && res.ok) {
      showAdminAlert(_id ? 'Code promo mis à jour avec succès.' : 'Code promo créé avec succès.', 'success');
      closeModal('edit-promo-modal');
      await loadPromocodes();
    } else {
      const errData = await res.json();
      showAdminAlert(errData.error || 'Erreur lors de l\'enregistrement.', 'error');
    }
  } catch (err) {
    console.error(err);
    showAdminAlert('Erreur de communication.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer';
  }
}

async function togglePromoActive(id) {
  try {
    const res = await apiFetch(`/api/admin/promocodes/${id}/toggle`, { method: 'PATCH' });
    if (res && res.ok) {
      const data = await res.json();
      showAdminAlert(data.message || 'Statut mis à jour.', 'success');
      await loadPromocodes();
    } else {
      const errData = await res.json();
      showAdminAlert(errData.error || 'Erreur lors du changement de statut.', 'error');
    }
  } catch (err) {
    console.error(err);
    showAdminAlert('Erreur de communication.', 'error');
  }
}

function copyPromoCode(code) {
  navigator.clipboard.writeText(code).then(() => {
    showAdminAlert(`Code "${code}" copié dans le presse-papier !`, 'success');
  }).catch(() => {
    showAdminAlert(`Code : ${code}`, 'info');
  });
}

function copyPromoDirectLink(code, targetProduct) {
  let prodName = 'Ghost Lua';
  let price = '19.99';
  if (targetProduct === 'ghost_vip') {
    prodName = 'GHOST V.I.P';
    price = '29.99';
  }
  const origin = window.location.origin;
  const link = `${origin}/checkout.html?name=${encodeURIComponent(prodName)}&price=${price}&coupon=${encodeURIComponent(code)}`;
  
  navigator.clipboard.writeText(link).then(() => {
    showAdminAlert(`Lien direct avec réduction copié !`, 'success');
  }).catch(() => {
    showAdminAlert(`Lien : ${link}`, 'info');
  });
}

function openDeletePromoModal(id, code) {
  deletePromoTargetId = id;
  document.getElementById('delete-promo-name').textContent = code;
  document.getElementById('delete-promo-modal').classList.add('active');
}

async function confirmDeletePromo() {
  if (!deletePromoTargetId) return;
  try {
    const res = await apiFetch(`/api/admin/promocodes/${deletePromoTargetId}`, {
      method: 'DELETE'
    });
    if (res && res.ok) {
      showAdminAlert('Code promo supprimé.', 'success');
      closeModal('delete-promo-modal');
      await loadPromocodes();
    } else {
      showAdminAlert('Erreur lors de la suppression.', 'error');
    }
  } catch (err) {
    console.error(err);
    showAdminAlert('Erreur de communication.', 'error');
  }
}

function loadDiscordAvatar(discordId, username, navElementId, profileElementId) {
  const initial = username ? username.charAt(0).toUpperCase() : '?';
  let defaultIdx = 0;
  if (discordId && /^\d+$/.test(discordId)) {
    try {
      defaultIdx = Number((BigInt(discordId) >> 22n) % 6n);
    } catch(e) {}
  }
  const defaultUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`;
  const proxyUrl = discordId && /^\d+$/.test(discordId) ? `${API}/api/auth/discord-avatar/${discordId}` : defaultUrl;

  function updateImg(url, decorationUrl = null) {
    const navEl = document.getElementById(navElementId);
    const profileEl = document.getElementById(profileElementId);
    const imgStyle = 'width:100%; height:100%; border-radius:50%; object-fit:cover;';
    
    const decorationHtml = decorationUrl 
      ? `<img class="avatar-decoration" src="${decorationUrl}" style="position: absolute; top: -10%; left: -10%; width: 120%; height: 120%; pointer-events: none; object-fit: contain; z-index: 2;" />`
      : '';

    if (navEl) {
      navEl.style.position = 'relative';
      navEl.innerHTML = `<img src="${url}" style="${imgStyle}" onerror="this.onerror=null; this.src='${defaultUrl}';" />${decorationHtml}`;
      navEl.style.background = 'transparent';
    }
    if (profileEl) {
      profileEl.style.position = 'relative';
      profileEl.innerHTML = `<img src="${url}" style="${imgStyle}" onerror="this.onerror=null; this.src='${defaultUrl}';" />${decorationHtml}`;
      profileEl.style.background = 'transparent';
    }
  }

  // Set proxy/default first
  updateImg(proxyUrl);

  // Fetch reliable avatar from our backend via Discord Bot
  if (discordId && /^\d+$/.test(discordId)) {
    fetch(`${API}/api/me/discord-avatar`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        if (data.avatarUrl) {
          updateImg(data.avatarUrl, data.avatarDecorationUrl);
        }
      })
      .catch(err => console.error('Failed to load avatar:', err));
  }
}
