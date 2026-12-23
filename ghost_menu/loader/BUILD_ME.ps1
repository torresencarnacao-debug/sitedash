# Ghost Menu - Direct MinGW Downloader & Builder (Standalone)
# Télécharge MinGW-w64 directement depuis GitHub releases (aucun winget requis)
# USAGE: Clic droit > "Exécuter avec PowerShell (administrateur)"

param()
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
$ProgressPreference = 'SilentlyContinue'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$outDir    = Join-Path $scriptDir "dist"

function Write-Header($t) {
    Write-Host "`n$('=' * 56)" -ForegroundColor Magenta
    Write-Host "  $t" -ForegroundColor White
    Write-Host "$('=' * 56)" -ForegroundColor Magenta
}
function Write-OK($t)   { Write-Host "[+] $t" -ForegroundColor Green }
function Write-ERR($t)  { Write-Host "[-] $t" -ForegroundColor Red }
function Write-INFO($t) { Write-Host "[*] $t" -ForegroundColor Cyan }

Write-Header "Ghost Menu Loader - Auto Build"

# ============================================================
# 1. Chercher g++ / cl existants
# ============================================================
$gpp = $null
$commonPaths = @(
    "C:\mingw64\bin\g++.exe", "C:\MinGW\bin\g++.exe",
    "C:\msys64\ucrt64\bin\g++.exe", "C:\msys64\mingw64\bin\g++.exe",
    "C:\TDM-GCC-64\bin\g++.exe", "C:\winlibs\bin\g++.exe"
)
foreach ($p in $commonPaths) {
    if (Test-Path $p) { $gpp = $p; break }
}
if (-not $gpp) {
    $found = Get-Command "g++" -ErrorAction SilentlyContinue
    if ($found) { $gpp = $found.Source }
}

# ============================================================
# 2. Télécharger WinLibs MinGW si aucun compilateur
# ============================================================
if (-not $gpp) {
    Write-Header "Téléchargement MinGW-w64 (WinLibs)"
    
    # WinLibs GCC 13.2.0 - portable, pas d'installeur
    $url  = "https://github.com/brechtsanders/winlibs_mingw/releases/download/13.2.0posix-17.0.6-11.0.1-msvcrt-r5/winlibs-x86_64-posix-seh-gcc-13.2.0-mingw-w64msvcrt-11.0.1-r5.zip"
    $dest = "$env:TEMP\mingw_portable.zip"
    $ext  = "C:\winlibs"

    Write-INFO "URL: $url"
    Write-INFO "Téléchargement vers: $dest"
    Write-INFO "Cela peut prendre 2-5 minutes selon votre connexion..."
    
    try {
        Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
        Write-OK "Téléchargement terminé."
    } catch {
        # Try alternative smaller URL
        Write-INFO "Essai URL alternative..."
        $url2 = "https://github.com/niXman/mingw-builds-binaries/releases/download/13.2.0-rt_v11-rev1/x86_64-13.2.0-release-posix-seh-ucrt-rt_v11-rev1.7z"
        try {
            Invoke-WebRequest -Uri $url2 -OutFile "$env:TEMP\mingw_portable.7z" -UseBasicParsing
            Write-ERR "Format .7z téléchargé - nécessite 7-Zip pour l'extraction."
            Write-Host ""
            Write-Host "SOLUTION MANUELLE:" -ForegroundColor Yellow
            Write-Host "  1. Allez sur https://winlibs.com/#download-release" -ForegroundColor White
            Write-Host "  2. Téléchargez: GCC 13.x  > Win64  > MSVCRT  > .zip" -ForegroundColor White
            Write-Host "  3. Extrayez dans C:\mingw64" -ForegroundColor White
            Write-Host "  4. Relancez ce script" -ForegroundColor White
            Read-Host "`nAppuyez sur Entrée pour quitter"
            exit 1
        } catch {
            Write-ERR "Impossible de télécharger MinGW. Vérifiez votre connexion internet."
            Read-Host "`nAppuyez sur Entrée pour quitter"
            exit 1
        }
    }

    Write-INFO "Extraction dans $ext..."
    try {
        Expand-Archive -Path $dest -DestinationPath "C:\" -Force
        # Rename if needed
        if (Test-Path "C:\mingw64") {
            Write-OK "Extraction OK: C:\mingw64"
        } else {
            $extracted = Get-ChildItem "C:\" -Directory | Where-Object { $_.Name -like "mingw*" -or $_.Name -like "winlib*" } | Select-Object -First 1
            if ($extracted) {
                Rename-Item $extracted.FullName "C:\mingw64"
                Write-OK "Renommé en C:\mingw64"
            }
        }
    } catch {
        Write-ERR "Extraction échouée: $_"
        Read-Host "`nAppuyez sur Entrée pour quitter"
        exit 1
    }

    $gpp = "C:\mingw64\bin\g++.exe"
    Remove-Item $dest -ErrorAction SilentlyContinue
}

if (-not (Test-Path $gpp)) {
    Write-ERR "g++ introuvable: $gpp"
    Read-Host "Appuyez sur Entrée pour quitter"
    exit 1
}

Write-OK "Compilateur: $gpp"
$gppDir  = Split-Path $gpp
$windres = Join-Path $gppDir "windres.exe"

# ============================================================
# 3. Compilation
# ============================================================
Write-Header "Compilation"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

# Ressources
$resObj = Join-Path $env:TEMP "ghost_resource.o"
if (Test-Path $windres) {
    Write-INFO "Compilation du fichier ressource..."
    & $windres (Join-Path $scriptDir "resource.rc") -O coff -o $resObj 2>&1
    if ($LASTEXITCODE -eq 0) { Write-OK "resource.rc compilé" }
    else { Write-INFO "Ressource ignorée (windres erreur)" ; $resObj = $null }
} else { $resObj = $null }

# --- Payload DLL ---
Write-INFO "Compilation de ghost_payload.dll..."
$dllOut  = Join-Path $outDir "ghost_payload.dll"
$dllArgs = @(
    "-O2", "-shared",
    "-DUNICODE", "-D_UNICODE", "-DWIN32_LEAN_AND_MEAN", "-D_WIN32_WINNT=0x0A00",
    (Join-Path $scriptDir "payload.cpp"),
    "-o", $dllOut,
    "-lpsapi", "-luser32", "-lkernel32",
    "-static-libgcc", "-static-libstdc++", "-static",
    "-Wl,--kill-at"
)
$dllProc = Start-Process $gpp -ArgumentList $dllArgs -Wait -PassThru -NoNewWindow
if ($dllProc.ExitCode -ne 0) {
    Write-ERR "ghost_payload.dll FAILED (code $($dllProc.ExitCode))"
    Read-Host "Appuyez sur Entrée pour quitter"
    exit 1
}
Write-OK "ghost_payload.dll → $dllOut"

# --- Loader EXE ---
Write-INFO "Compilation de GhostLoader.exe..."
$exeOut  = Join-Path $outDir "GhostLoader.exe"
$exeArgs = @(
    "-O2",
    "-DUNICODE", "-D_UNICODE", "-DWIN32_LEAN_AND_MEAN", "-D_WIN32_WINNT=0x0A00",
    (Join-Path $scriptDir "loader.cpp")
)
if ($resObj -and (Test-Path $resObj)) { $exeArgs += $resObj }
$exeArgs += @(
    "-o", $exeOut,
    "-lcomctl32", "-lgdi32", "-luser32", "-lshell32", "-ladvapi32", "-lcomdlg32",
    "-mwindows",
    "-static-libgcc", "-static-libstdc++", "-static"
)
$exeProc = Start-Process $gpp -ArgumentList $exeArgs -Wait -PassThru -NoNewWindow
if ($exeProc.ExitCode -ne 0) {
    Write-ERR "GhostLoader.exe FAILED (code $($exeProc.ExitCode))"
    Read-Host "Appuyez sur Entrée pour quitter"
    exit 1
}
Write-OK "GhostLoader.exe → $exeOut"

# ============================================================
# 4. Copier le script Lua dans dist/
# ============================================================
$luaSrc = "C:\Users\FlowUP\Desktop\load vanta\Ghost_v4_19.lua"
if (Test-Path $luaSrc) {
    Copy-Item $luaSrc (Join-Path $outDir "Ghost_v4_19.lua") -Force
    Write-OK "Ghost_v4_19.lua copié dans dist\"
}

# ============================================================
# 5. Résumé final
# ============================================================
Write-Header "BUILD TERMINÉ AVEC SUCCÈS !"
Write-Host ""
Write-Host "  Fichiers dans: $outDir" -ForegroundColor White
Write-Host ""
Write-Host "  GhostLoader.exe    <- Lance ce fichier (admin)" -ForegroundColor Green
Write-Host "  ghost_payload.dll  <- Doit être dans le même dossier" -ForegroundColor Green
Write-Host "  Ghost_v4_19.lua    <- Script Lua exécuté par la DLL" -ForegroundColor Green
Write-Host ""
Write-Host "  INSTRUCTIONS:" -ForegroundColor Yellow
Write-Host "  1. Lance FiveM et rejoins un serveur" -ForegroundColor White
Write-Host "  2. Lance GhostLoader.exe (en admin)" -ForegroundColor White
Write-Host "  3. Clique 'Injecter'" -ForegroundColor White
Write-Host "  4. Appuie sur F12 dans le jeu" -ForegroundColor White
Write-Host ""

Invoke-Item $outDir
Read-Host "Appuyez sur Entrée pour quitter"
