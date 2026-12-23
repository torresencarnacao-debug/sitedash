# ============================================================
#  Ghost Menu - Auto Installer + Builder Script
#  Installe MinGW-w64 si nécessaire, puis compile:
#    GhostLoader.exe  (le loader graphique)
#    ghost_payload.dll (la DLL injectée dans FiveM)
# ============================================================
#  USAGE: Clic droit > "Exécuter avec PowerShell"
# ============================================================

Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Write-Header($text) {
    Write-Host "`n============================================================" -ForegroundColor Magenta
    Write-Host "  $text" -ForegroundColor White
    Write-Host "============================================================" -ForegroundColor Magenta
}

function Write-OK($text)   { Write-Host "[+] $text" -ForegroundColor Green }
function Write-ERR($text)  { Write-Host "[-] $text" -ForegroundColor Red }
function Write-INFO($text) { Write-Host "[*] $text" -ForegroundColor Cyan }

Write-Header "Ghost Menu - Auto Builder"
Write-INFO "Script directory: $scriptDir"

# ============================================================
# 1. Detect existing compiler
# ============================================================
$gppPath = $null
$clPath   = $null

# Search for g++ in common paths
$mingwPaths = @(
    "C:\mingw64\bin\g++.exe",
    "C:\MinGW\bin\g++.exe",
    "C:\msys64\mingw64\bin\g++.exe",
    "C:\msys64\ucrt64\bin\g++.exe",
    "C:\TDM-GCC-64\bin\g++.exe",
    "C:\Program Files\mingw-w64\x86_64-8.1.0-posix-seh-rt_v6-rev0\mingw64\bin\g++.exe"
)

foreach ($p in $mingwPaths) {
    if (Test-Path $p) {
        $gppPath = $p
        break
    }
}

if (-not $gppPath) {
    # Try PATH
    $gppPath = (Get-Command "g++" -ErrorAction SilentlyContinue)?.Source
}

# Search for MSVC cl.exe
$vsPaths = @(
    "C:\Program Files\Microsoft Visual Studio\2022",
    "C:\Program Files\Microsoft Visual Studio\2019",
    "C:\Program Files (x86)\Microsoft Visual Studio\2022",
    "C:\Program Files (x86)\Microsoft Visual Studio\2019"
)

foreach ($vsBase in $vsPaths) {
    if (Test-Path $vsBase) {
        $found = Get-ChildItem -Path $vsBase -Recurse -Filter "cl.exe" -ErrorAction SilentlyContinue |
                 Where-Object { $_.FullName -like "*x64*" } |
                 Select-Object -First 1
        if ($found) {
            $clPath = $found.FullName
            break
        }
    }
}

Write-INFO "Detecting compilers..."
if ($clPath)  { Write-OK "MSVC found: $clPath" }
if ($gppPath) { Write-OK "MinGW g++ found: $gppPath" }

# ============================================================
# 2. Install MinGW if nothing found
# ============================================================
if (-not $gppPath -and -not $clPath) {
    Write-Header "Installation de MinGW-w64"
    Write-INFO "Aucun compilateur C++ détecté. Téléchargement de MinGW-w64..."

    $mingwUrl  = "https://github.com/niXman/mingw-builds-binaries/releases/download/13.2.0-rt_v11-rev1/x86_64-13.2.0-release-posix-seh-msvcrt-rt_v11-rev1.7z"
    $mingwZip  = "$env:TEMP\mingw64.7z"
    $mingwDest = "C:\mingw64"

    # Check for 7zip
    $7z = $null
    foreach ($candidate in @("C:\Program Files\7-Zip\7z.exe", "C:\Program Files (x86)\7-Zip\7z.exe")) {
        if (Test-Path $candidate) { $7z = $candidate; break }
    }

    if ($7z) {
        Write-INFO "Téléchargement de MinGW... (peut prendre 1-2 min)"
        try {
            $ProgressPreference = 'SilentlyContinue'
            Invoke-WebRequest -Uri $mingwUrl -OutFile $mingwZip -UseBasicParsing
            Write-OK "Téléchargement terminé."

            Write-INFO "Extraction dans $mingwDest..."
            & $7z x $mingwZip -o"C:\" -y | Out-Null
            Write-OK "MinGW extrait dans $mingwDest"

            $gppPath = "C:\mingw64\bin\g++.exe"
        } catch {
            Write-ERR "Échec du téléchargement: $_"
            Write-INFO "Essai via winget..."
        }
    }

    # Fallback: winget
    if (-not (Test-Path ($gppPath ?? ""))) {
        Write-INFO "Tentative via winget (MSYS2)..."
        $winget = Get-Command "winget" -ErrorAction SilentlyContinue
        if ($winget) {
            winget install -e --id MSYS2.MSYS2 --accept-source-agreements --accept-package-agreements
            $env:PATH += ";C:\msys64\ucrt64\bin"

            # Run MSYS2 package install
            & "C:\msys64\usr\bin\bash.exe" -lc "pacman -Syu --noconfirm && pacman -S --noconfirm mingw-w64-ucrt-x86_64-gcc" 2>&1 | Out-Null
            $gppPath = "C:\msys64\ucrt64\bin\g++.exe"
        }
    }

    if (-not (Test-Path ($gppPath ?? ""))) {
        Write-ERR "Installation automatique échouée."
        Write-Host ""
        Write-Host "SOLUTION MANUELLE:" -ForegroundColor Yellow
        Write-Host "  1. Téléchargez MinGW-w64: https://winlibs.com" -ForegroundColor White
        Write-Host "     (choisissez: GCC 13.x, Win64, MSVCRT, 7z archive)" -ForegroundColor White
        Write-Host "  2. Extrayez dans C:\mingw64" -ForegroundColor White
        Write-Host "  3. Relancez ce script" -ForegroundColor White
        pause
        exit 1
    }
}

# ============================================================
# 3. Build
# ============================================================
$outDir = Join-Path $scriptDir "dist"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

if ($clPath) {
    Write-Header "Compilation avec MSVC"

    # Setup MSVC environment via vcvars64.bat
    $vcvars = Join-Path (Split-Path (Split-Path (Split-Path $clPath))) "vcvars64.bat"
    if (-not (Test-Path $vcvars)) {
        $vcvars = Get-ChildItem -Path "C:\Program Files\Microsoft Visual Studio" -Recurse -Filter "vcvars64.bat" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    }

    $buildScript = @"
call "$vcvars"
cd /d "$scriptDir"

echo [+] Compiling ghost_payload.dll...
cl /nologo /O2 /EHsc /W3 /MT /LD /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /D_WIN32_WINNT=0x0A00 payload.cpp /Fe:"$outDir\ghost_payload.dll" /link /DLL user32.lib psapi.lib kernel32.lib
if errorlevel 1 ( echo [-] DLL FAILED & exit /b 1 )

echo [+] Compiling GhostLoader.exe...
cl /nologo /O2 /EHsc /W3 /MT /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /D_WIN32_WINNT=0x0A00 loader.cpp resource.rc /Fe:"$outDir\GhostLoader.exe" /link /SUBSYSTEM:WINDOWS /MANIFESTUAC:"level='requireAdministrator' uiAccess='false'" comctl32.lib gdi32.lib user32.lib shell32.lib advapi32.lib comdlg32.lib
if errorlevel 1 ( echo [-] EXE FAILED & exit /b 1 )
"@

    $batchFile = "$env:TEMP\ghost_build_msvc.bat"
    $buildScript | Out-File -FilePath $batchFile -Encoding ASCII
    $result = Start-Process "cmd.exe" -ArgumentList "/c `"$batchFile`"" -Wait -PassThru -NoNewWindow
    
    if ($result.ExitCode -ne 0) {
        Write-ERR "Compilation MSVC échouée."
        exit 1
    }

} elseif (Test-Path $gppPath) {
    Write-Header "Compilation avec MinGW g++"
    $gppDir = Split-Path $gppPath
    $windres = Join-Path $gppDir "windres.exe"

    # Compile resource file
    $resObj = Join-Path $env:TEMP "resource.o"
    if (Test-Path $windres) {
        Write-INFO "Compiling resource file..."
        & $windres (Join-Path $scriptDir "resource.rc") -O coff -o $resObj
        Write-OK "Resource compiled."
    }

    # Compile DLL
    Write-INFO "Compiling ghost_payload.dll..."
    $dllOut  = Join-Path $outDir "ghost_payload.dll"
    $dllArgs = @(
        "-O2", "-Wall", "-shared",
        "-DUNICODE", "-D_UNICODE", "-DWIN32_LEAN_AND_MEAN", "-D_WIN32_WINNT=0x0A00",
        (Join-Path $scriptDir "payload.cpp"),
        "-o", $dllOut,
        "-lpsapi", "-luser32", "-lkernel32",
        "-static-libgcc", "-static-libstdc++", "-static",
        "-Wl,--kill-at"
    )
    & $gppPath @dllArgs
    if ($LASTEXITCODE -ne 0) { Write-ERR "ghost_payload.dll FAILED"; exit 1 }
    Write-OK "ghost_payload.dll compiled: $dllOut"

    # Compile EXE
    Write-INFO "Compiling GhostLoader.exe..."
    $exeOut  = Join-Path $outDir "GhostLoader.exe"
    $exeArgs = @(
        "-O2", "-Wall",
        "-DUNICODE", "-D_UNICODE", "-DWIN32_LEAN_AND_MEAN", "-D_WIN32_WINNT=0x0A00",
        (Join-Path $scriptDir "loader.cpp")
    )
    if (Test-Path $resObj) { $exeArgs += $resObj }
    $exeArgs += @(
        "-o", $exeOut,
        "-lcomctl32", "-lgdi32", "-luser32", "-lshell32", "-ladvapi32", "-lcomdlg32",
        "-mwindows",
        "-static-libgcc", "-static-libstdc++", "-static"
    )
    & $gppPath @exeArgs
    if ($LASTEXITCODE -ne 0) { Write-ERR "GhostLoader.exe FAILED"; exit 1 }
    Write-OK "GhostLoader.exe compiled: $exeOut"
}

# ============================================================
# 4. Copy Lua script next to EXE for the payload to find
# ============================================================
$luaSrc = "C:\Users\FlowUP\Desktop\load vanta\Ghost_v4_19.lua"
if (Test-Path $luaSrc) {
    Copy-Item $luaSrc (Join-Path $outDir "Ghost_v4_19.lua") -Force
    Write-OK "Ghost_v4_19.lua copié dans dist\"
}

# ============================================================
# 5. Done
# ============================================================
Write-Header "BUILD TERMINÉ !"
Write-OK "Fichiers générés dans: $outDir"
Write-Host ""
Write-Host "  GhostLoader.exe   <- Lance ce fichier en tant qu'admin" -ForegroundColor Green
Write-Host "  ghost_payload.dll <- Doit rester dans le meme dossier" -ForegroundColor Green
Write-Host "  Ghost_v4_19.lua   <- Script Lua original (lu par la DLL)" -ForegroundColor Green
Write-Host ""
Write-Host "  UTILISATION:" -ForegroundColor Yellow
Write-Host "  1. Ouvrir FiveM et rejoindre un serveur" -ForegroundColor White
Write-Host "  2. Lancer GhostLoader.exe (admin requis)" -ForegroundColor White
Write-Host "  3. Cliquer sur 'Injecter'" -ForegroundColor White
Write-Host "  4. Appuyer sur F12 dans le jeu" -ForegroundColor White
Write-Host ""

# Open output folder
Invoke-Item $outDir

Read-Host "Appuyez sur Entree pour quitter"
