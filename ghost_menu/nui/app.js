// Ghost Menu NUI - Application Logic

let MenuState = {
    isOpen: false,
    currentCategory: 'main',
    currentSubtab: 0,
    focusedIndex: 0,
    searchQuery: '',
    options: {},
    luaState: {}
};

// Menu Options Schema (Fully matching Ghost v4.19)
const MenuTree = {
    main: {
        title: "Joueur & Mouvements",
        subtabs: [
            {
                name: "Général",
                items: [
                    { id: "fullGodMode", label: "Full God Mode", type: "toggle", desc: "Invincibilité totale, santé & armure max" },
                    { id: "semiGodMode", label: "Semi God Mode", type: "toggle", desc: "Immunité aux dégâts physiques" },
                    { id: "healPlayer", label: "Heal & Repair Armour", type: "button", desc: "Restaurer la vie et l'armure à 100%" },
                    { id: "quickRevive", label: "Quick Revive", type: "button", desc: "Ressusciter instantanément sur place" },
                    { id: "cleanPed", label: "Clean Ped", type: "button", desc: "Nettoyer les taches de sang et saleté" },
                    { id: "resetPed", label: "Reset Ped Model", type: "button", desc: "Réinitialiser le skin freemode par défaut" },
                    { id: "playerInvisible", label: "Invisibilité", type: "toggle", desc: "Rendre votre personnage invisible" },
                    { id: "antiHeadshot", label: "Anti-Headshot", type: "toggle", desc: "Bloquer les dégâts de tirs à la tête" },
                    { id: "antiTeleport", label: "Anti-Teleport", type: "toggle", desc: "Empêcher la téléportation forcée par d'autres" }
                ]
            },
            {
                name: "Physique & Mouvement",
                items: [
                    { id: "noclip", label: "Noclip Mode", type: "toggle", desc: "Voler et traverser le décor" },
                    { id: "freecam", label: "Freecam (Spectateur Libre)", type: "toggle", desc: "Caméra libre détachable du personnage" },
                    { id: "superJump", label: "Super Saut", type: "toggle", desc: "Sauter d'une hauteur démesurée" },
                    { id: "ragdollOff", label: "Anti-Ragdoll", type: "toggle", desc: "Ne jamais chuter ou tomber à terre" },
                    { id: "slideActive", label: "Slide Mode", type: "toggle", desc: "Glisser continuellement sur le sol" },
                    { id: "antiCollision", label: "Anti-Collision Véhicule", type: "toggle", desc: "Passer à travers votre véhicule" },
                    { id: "sitOnVehicle", label: "Sit On Vehicle", type: "toggle", desc: "S'asseoir sur le toit du véhicule proche" },
                    { id: "tinyPlayer", label: "Tiny Player", type: "toggle", desc: "Réduire la taille de votre ped" },
                    { id: "soloSession", label: "Session Solo Instantanée", type: "button", desc: "Splitter la session réseau FiveM" }
                ]
            }
        ]
    },
    combat: {
        title: "Combat & Armes",
        subtabs: [
            {
                name: "Armes & Gives",
                items: [
                    { id: "giveAllWeapons", label: "Give All Weapons", type: "button", desc: "Donner toutes les armes et armes moddées" },
                    { id: "removeAllWeapons", label: "Remove All Weapons", type: "button", desc: "Supprimer toutes les armes de l'inventaire" },
                    { id: "give_weapon_caveira", label: "Give Caveira Gun", type: "button", actionPayload: "weapon_caveira", desc: "Pistolet spécial Caveira" },
                    { id: "give_weapon_midasgun", label: "Give Midas Gun", type: "button", actionPayload: "weapon_midasgun", desc: "Arme moddée Midas" },
                    { id: "give_weapon_grau", label: "Give GRAU 5.56", type: "button", actionPayload: "weapon_grau", desc: "Fusil d'assaut Grau" },
                    { id: "give_WEAPON_MIDGARD", label: "Give Midgard Sword", type: "button", actionPayload: "WEAPON_MIDGARD", desc: "Épée légendaire Midgard" },
                    { id: "give_weapon_chainsaw", label: "Give Tronçonneuse", type: "button", actionPayload: "weapon_chainsaw", desc: "Arme de corps à corps moddée" }
                ]
            },
            {
                name: "Mods de Tirs",
                items: [
                    { id: "infiniteAmmo", label: "Munitions Infinies", type: "toggle", desc: "Réserve de balistique illimitée" },
                    { id: "noReload", label: "Pas de Rechargement", type: "toggle", desc: "Tirer sans jamais recharger le chargeur" },
                    { id: "rapidFire", label: "Rapid Fire", type: "toggle", desc: "Cadence de tir maximale" },
                    { id: "noSpread", label: "No Spread (Zero Dispersal)", type: "toggle", desc: "Les balles vont exactement au centre" },
                    { id: "noRecoil", label: "No Recoil", type: "toggle", desc: "Suppression totale de la secousse d'arme" },
                    { id: "damageBoost", label: "Damage Boost (x100)", type: "toggle", desc: "Dégâts d'armes et de mêlée multipliés par 100" },
                    { id: "fastPunch", label: "Super Coup de Poing", type: "toggle", desc: "Projectiles d'impulsion à chaque coup" },
                    { id: "teleportGun", label: "Teleport Gun", type: "toggle", desc: "Se téléporter là où l'on tire" },
                    { id: "deleteGun", label: "Delete Gun", type: "toggle", desc: "Supprimer l'entité visée par le tir" },
                    { id: "pedGun", label: "Ped Gun", type: "toggle", desc: "Faire spawner un NPC sur le point d'impact" },
                    { id: "magicBullet", label: "Magic Bullet", type: "toggle", desc: "Toucher la cible la plus proche du viseur" }
                ]
            }
        ]
    },
    vehicle: {
        title: "Véhicules",
        subtabs: [
            {
                name: "Actions & Tuning",
                items: [
                    { id: "fixVehicle", label: "Réparer Véhicule", type: "button", desc: "Moteur, carrosserie et pneus neufs" },
                    { id: "cleanVehicle", label: "Nettoyer Véhicule", type: "button", desc: "Enlever la saleté et poussière" },
                    { id: "deleteVehicle", label: "Supprimer Véhicule", type: "button", desc: "Supprimer le véhicule actuel" },
                    { id: "maxUpgradeVehicle", label: "Max Upgrade (Custom Test)", type: "button", desc: "Performances et tuning au maximum" },
                    { id: "shiftBoost", label: "Shift Boost", type: "toggle", desc: "Accélération nitro en maintenant Shift" },
                    { id: "easyHandling", label: "Easy Handling", type: "toggle", desc: "Adhérence et braquage optimaux" },
                    { id: "rainbowCar", label: "Rainbow Car", type: "toggle", desc: "Changement de couleur RVB dynamique" },
                    { id: "ghostVehicle", label: "Ghost Vehicle", type: "toggle", desc: "Rendre le véhicule semi-transparent" },
                    { id: "blinker", label: "Clignotants Warnings", type: "toggle", desc: "Warnings automatiques clignotants" }
                ]
            },
            {
                name: "Cascades & Trolls Véhicule",
                items: [
                    { id: "vehicleFlip", label: "Remettre sur Roues", type: "button", desc: "Retourner le véhicule instantanément" },
                    { id: "vehicle360", label: "360 Spin", type: "button", desc: "Faire effectuer une rotation au véhicule" },
                    { id: "vehicleJump", label: "Jump Boost", type: "button", desc: "Propulser le véhicule dans les airs" },
                    { id: "vehicleSideFlip", label: "Side Flip", type: "button", desc: "Effectuer un tonneau latéral" },
                    { id: "brokeAllWheels", label: "Crever Roues Alentours", type: "button", desc: "Exploser les pneus des véhicules proches" },
                    { id: "spawn_adder", label: "Spawn Adder", type: "button", actionPayload: "adder", desc: "Faire spawner une supercar Adder" },
                    { id: "spawn_zentorno", label: "Spawn Zentorno", type: "button", actionPayload: "zentorno", desc: "Faire spawner une Zentorno" },
                    { id: "spawn_rhino", label: "Spawn Tank Rhino", type: "button", actionPayload: "rhino", desc: "Faire spawner un tank" }
                ]
            }
        ]
    },
    online: {
        title: "Joueurs & Trolls",
        subtabs: [
            {
                name: "Liste Joueurs",
                type: "dynamic_players"
            },
            {
                name: "Mass Trolls",
                items: [
                    { id: "launchAll", label: "Launch All", type: "button", desc: "Envoyer tous les joueurs dans les airs" },
                    { id: "killAll", label: "Kill All", type: "button", desc: "Éliminer tous les joueurs de la session" },
                    { id: "rainVehicles", label: "Pluie de Véhicules", type: "button", desc: "Faire pleuvoir des voitures sur la carte" }
                ]
            }
        ]
    },
    visuals: {
        title: "Visuels & ESP",
        subtabs: [
            {
                name: "Options ESP",
                items: [
                    { id: "espPlayers", label: "Activer ESP Joueurs", type: "toggle", desc: "Voir les joueurs à travers les murs" },
                    { id: "espSelf", label: "ESP sur Soi-même", type: "toggle", desc: "Afficher également l'ESP sur soi" },
                    { id: "espBox", label: "ESP Boîte 2D", type: "toggle", desc: "Dessiner des boîtes autour des peds" },
                    { id: "espSnaplines", label: "Snaplines (Lignes)", type: "toggle", desc: "Lignes directes vers les joueurs" },
                    { id: "espName", label: "Afficher les Noms", type: "toggle", desc: "Afficher le nom de chaque joueur" },
                    { id: "espDistance", label: "Afficher les Distances", type: "toggle", desc: "Afficher la distance en mètres" },
                    { id: "espHealth", label: "Barre de Vie / HP", type: "toggle", desc: "Afficher la vie et l'armure" },
                    { id: "espFpsBoost", label: "Mode FPS Boost ESP", type: "toggle", desc: "Réduire la fréquence de rafraîchissement ESP" }
                ]
            },
            {
                name: "Effets FX & Ambiance",
                items: [
                    { id: "neonGlow", label: "Aura Néon Joueur", type: "toggle", desc: "Émettre de la lumière sous le ped" },
                    { id: "fireTrail", label: "Traînée d'Étincelles", type: "toggle", desc: "Afficher des étincelles sous les pas" }
                ]
            }
        ]
    },
    misc: {
        title: "Peds & Tenues",
        subtabs: [
            {
                name: "Tenues Prédéfinies",
                items: [
                    { id: "outfit_staff", label: "Tenue Staff Officielles", type: "button", actionPayload: "staff", desc: "Appliquer la tenue du Staff" },
                    { id: "outfit_bigfoot", label: "Transform Bigfoot", type: "button", actionPayload: "bigfoot", desc: "Incarner Orleans Bigfoot" },
                    { id: "outfit_alien", label: "Transform Alien", type: "button", actionPayload: "alien", desc: "Incarner un extraterrestre" },
                    { id: "outfit_juggernaut", label: "Transform Zombie", type: "button", actionPayload: "juggernaut", desc: "Incarner un ped Zombie" }
                ]
            },
            {
                name: "Spawners & Utilitaires",
                items: [
                    { id: "spawnPropsExploit", label: "Spawn Props Stack (Exploit)", type: "button", desc: "Spawner une pile de barricades" },
                    { id: "runAnticheatChecker", label: "Scan Anticheat Bypass", type: "button", desc: "Vérifier le statut d'invisibilité AC" }
                ]
            }
        ]
    },
    settings: {
        title: "Paramètres & Raccourcis",
        subtabs: [
            {
                name: "Raccourcis Clavier",
                items: [
                    { id: "bind_menu", label: "Touche Menu", type: "info", desc: "F12 (Configuré via RegisterKeyMapping FiveM)" },
                    { id: "bind_noclip", label: "Touche Noclip", type: "info", desc: "N (Raccourci rapide)" },
                    { id: "bind_freecam", label: "Touche Freecam", type: "info", desc: "F6 (Raccourci rapide)" }
                ]
            }
        ]
    }
};

// Application Init
document.addEventListener('DOMContentLoaded', () => {
    setupCategoriesNavigation();
    setupSearchFilter();
    setupKeyboardNavigation();

    window.addEventListener('message', (event) => {
        const item = event.data;
        if (item.action === 'toggleMenu') {
            if (item.open) {
                MenuState.isOpen = true;
                if (item.state) MenuState.luaState = item.state;
                document.getElementById('app').classList.remove('hidden');
                renderCurrentView();
            } else {
                MenuState.isOpen = false;
                document.getElementById('app').classList.add('hidden');
            }
        } else if (item.action === 'updateLiveStats' && item.stats) {
            document.getElementById('stat-fps').textContent = item.stats.fps || 60;
            document.getElementById('stat-hp').textContent = item.stats.health || 200;
        } else if (item.action === 'showNotification') {
            showToast(item.title, item.message, item.type);
        }
    });
});

function setupCategoriesNavigation() {
    const btns = document.querySelectorAll('#nav-categories .nav-btn');
    btns.forEach(btn => {
        btn.addEventListener('click', () => {
            btns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            MenuState.currentCategory = btn.dataset.category;
            MenuState.currentSubtab = 0;
            MenuState.focusedIndex = 0;
            renderCurrentView();
        });
    });
}

function renderCurrentView() {
    const catData = MenuTree[MenuState.currentCategory];
    if (!catData) return;

    document.getElementById('current-cat-title').textContent = catData.title;

    // Render Subtabs
    const subtabsContainer = document.getElementById('subtabs-container');
    subtabsContainer.innerHTML = '';

    catData.subtabs.forEach((st, idx) => {
        const sBtn = document.createElement('button');
        sBtn.className = `subtab-btn ${idx === MenuState.currentSubtab ? 'active' : ''}`;
        sBtn.textContent = st.name;
        sBtn.addEventListener('click', () => {
            MenuState.currentSubtab = idx;
            MenuState.focusedIndex = 0;
            renderCurrentView();
        });
        subtabsContainer.appendChild(sBtn);
    });

    const activeSub = catData.subtabs[MenuState.currentSubtab];
    document.getElementById('current-subtab-title').textContent = activeSub.name;

    // Render Options Grid
    const optionsContainer = document.getElementById('options-container');
    optionsContainer.innerHTML = '';

    if (activeSub.type === 'dynamic_players') {
        fetchPlayersList(optionsContainer);
        return;
    }

    if (!activeSub.items) return;

    activeSub.items.forEach((item, idx) => {
        if (MenuState.searchQuery && !item.label.toLowerCase().includes(MenuState.searchQuery.toLowerCase())) {
            return;
        }

        const card = document.createElement('div');
        card.className = `option-card ${idx === MenuState.focusedIndex ? 'focused' : ''}`;

        const info = document.createElement('div');
        info.className = 'option-info';
        info.innerHTML = `<span class="option-label">${item.label}</span><span class="option-desc">${item.desc || ''}</span>`;
        card.appendChild(info);

        if (item.type === 'toggle') {
            const isActive = !!MenuState.luaState[item.id];
            const sw = document.createElement('div');
            sw.className = `switch ${isActive ? 'active' : ''}`;
            sw.innerHTML = '<div class="switch-thumb"></div>';
            card.appendChild(sw);

            card.addEventListener('click', () => {
                const newVal = !MenuState.luaState[item.id];
                MenuState.luaState[item.id] = newVal;
                sw.classList.toggle('active', newVal);
                postNUI('updateStateOption', { key: item.id, value: newVal });
            });
        } else if (item.type === 'button') {
            const btn = document.createElement('button');
            btn.className = 'btn-action';
            btn.textContent = 'Exécuter';
            card.appendChild(btn);

            card.addEventListener('click', () => {
                postNUI('triggerAction', { action: item.id, payload: item.actionPayload });
                showToast("Action", `${item.label} exécuté avec succès.`, "success");
            });
        } else if (item.type === 'info') {
            const span = document.createElement('span');
            span.style.color = 'var(--text-muted)';
            span.style.fontSize = '0.85rem';
            span.textContent = item.desc;
            card.appendChild(span);
        }

        optionsContainer.appendChild(card);
    });
}

function fetchPlayersList(container) {
    postNUI('fetchPlayers', {}).then(players => {
        if (!players || players.length === 0) {
            container.innerHTML = '<div style="color:var(--text-muted); padding:20px;">Aucun joueur trouvé dans le rayon...</div>';
            return;
        }

        players.forEach(p => {
            const card = document.createElement('div');
            card.className = 'option-card';
            card.innerHTML = `
                <div class="option-info">
                    <span class="option-label">[ID ${p.id}] ${p.name}</span>
                    <span class="option-desc">Santé: ${p.health} | Dist: ${p.distance}m</span>
                </div>
                <button class="btn-action">Action TP</button>
            `;
            card.addEventListener('click', () => {
                postNUI('triggerAction', { action: 'teleportToPlayer', payload: { targetId: p.id } });
            });
            container.appendChild(card);
        });
    });
}

function setupSearchFilter() {
    const input = document.getElementById('menu-search');
    input.addEventListener('input', (e) => {
        MenuState.searchQuery = e.target.value;
        renderCurrentView();
    });
}

function setupKeyboardNavigation() {
    window.addEventListener('keydown', (e) => {
        if (!MenuState.isOpen) return;

        if (e.key === 'Escape') {
            postNUI('closeMenu', {});
        }
    });
}

function postNUI(endpoint, data) {
    return fetch(`https://${GetParentResourceName()}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(data)
    }).then(res => res.json()).catch(() => ({}));
}

function showToast(title, message, type = "info") {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<strong>${title}</strong>: ${message}`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}
