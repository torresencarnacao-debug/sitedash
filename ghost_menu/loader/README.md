# Ghost Menu Loader — README
# Projet : Ghost Menu v4.19 — Loader + DLL Injector FiveM

## Structure des fichiers

```
ghost_menu/
├── loader/
│   ├── loader.cpp            ← Source du Loader .exe (WinAPI C++)
│   ├── payload.cpp           ← Source de la DLL injectée dans FiveM
│   ├── resource.rc           ← Ressources (version info + manifeste admin)
│   ├── BUILD_ME.ps1          ← Script de build automatique (1 clic)
│   ├── build.bat             ← Script de build manuel (MSVC ou MinGW)
│   ├── CMakeLists.txt        ← Configuration CMake
│   └── dist/                 ← Fichiers compilés (généré après build)
│       ├── GhostLoader.exe
│       ├── ghost_payload.dll
│       └── Ghost_v4_19.lua
│
├── client/
│   ├── cl_main.lua           ← Contrôleur NUI principal
│   ├── cl_player.lua         ← Godmode, Noclip, Freecam...
│   ├── cl_combat.lua         ← Armes, Aimbot, Bullets...
│   ├── cl_vehicle.lua        ← Véhicules & Physique
│   ├── cl_online.lua         ← Joueurs en ligne & Trolls
│   ├── cl_visuals.lua        ← ESP & Effets visuels
│   └── cl_misc.lua           ← Peds, Outfits & Props
│
├── server/
│   └── sv_main.lua           ← Synchronisation réseau
│
├── nui/
│   ├── index.html            ← Interface NUI (HTML5)
│   ├── styles.css            ← Design Glassmorphism Dark
│   └── app.js                ← Logique JavaScript NUI
│
└── fxmanifest.lua            ← Manifeste FiveM officiel
```

---

## COMPILATION (Méthode rapide)

### Option 1 — Script automatique (RECOMMANDÉ)
1. Clic droit sur `loader\BUILD_ME.ps1`
2. Choisir **"Exécuter avec PowerShell (en tant qu'administrateur)"**
3. Le script installe MinGW si nécessaire et compile tout automatiquement
4. Les fichiers compilés apparaissent dans `loader\dist\`

### Option 2 — VS Developer Command Prompt (MSVC)
Ouvrir **"Developer Command Prompt for VS 2022"** et lancer :
```bat
cd ghost_menu\loader
build.bat
```

### Option 3 — MinGW manuel
```bat
cd ghost_menu\loader
# Assurez-vous que g++ est dans le PATH (C:\msys64\ucrt64\bin)
build.bat
```

---

## UTILISATION

1. **Lancer FiveM** et rejoindre un serveur
2. **Lancer `GhostLoader.exe`** en tant qu'Administrateur
3. FiveM doit apparaître dans la liste déroulante du processus
4. Vérifier que le chemin `ghost_payload.dll` est correct (même dossier)
5. Cliquer sur **💉 INJECTER**
6. Une boîte de dialogue confirme le succès
7. Dans FiveM : appuyer sur **F12** pour ouvrir le Ghost Menu NUI

---

## PRÉREQUIS

- Windows 10/11 (x64)
- FiveM lancé et connecté à un serveur en jeu
- Droits Administrateur sur le PC
- `GhostLoader.exe` et `ghost_payload.dll` dans le MÊME dossier
- `Ghost_v4_19.lua` dans le même dossier que la DLL

---

## FONCTIONNEMENT TECHNIQUE

```
GhostLoader.exe
    │
    ├── Détecte FiveM_GTAProcess.exe dans les processus Windows
    ├── VirtualAllocEx() → Alloue de la mémoire dans FiveM
    ├── WriteProcessMemory() → Écrit le chemin de ghost_payload.dll
    ├── CreateRemoteThread(LoadLibraryW) → Force le chargement de la DLL
    │
    └── ghost_payload.dll (chargée dans FiveM)
            │
            ├── InjectionThread() démarre en arrière-plan
            ├── Scan des modules Lua de FiveM (citizen-scripting-lua*.dll)
            ├── Résolution de l'API Lua (luaL_loadstring, lua_pcall)
            ├── Chargement de Ghost_v4_19.lua depuis le disque
            └── Exécution du script Lua dans le runtime FiveM
```

---

## DÉPANNAGE

| Erreur | Solution |
|--------|----------|
| FiveM non détecté | Rejoindre un serveur d'abord, puis injecter |
| OpenProcess failed | Lancer GhostLoader.exe en Administrateur |
| DLL non chargée (timeout) | Attendre que le serveur soit pleinement chargé |
| lua_pcall error | Vérifier que Ghost_v4_19.lua est dans le même dossier |
| Antivirus bloque | Ajouter une exception pour ghost_payload.dll et GhostLoader.exe |
