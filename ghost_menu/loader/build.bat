@echo off
REM ============================================================
REM  Build script for Ghost Menu Loader + Payload DLL
REM  Requires: MSVC (cl.exe) via VS Developer Command Prompt
REM            OR MinGW-w64 (g++/windres) in PATH
REM ============================================================
echo [Ghost Menu] Starting build...

REM --- Detect if cl.exe (MSVC) is available ---
where cl >nul 2>&1
if %errorlevel% == 0 (
    echo [+] MSVC detected. Building with cl.exe...
    goto :BUILD_MSVC
)

REM --- Detect MinGW ---
where g++ >nul 2>&1
if %errorlevel% == 0 (
    echo [+] MinGW detected. Building with g++...
    goto :BUILD_MINGW
)

echo [-] Error: No C++ compiler found!
echo     Install Visual Studio (with C++ workload) OR MinGW-w64.
echo     Then open "VS Developer Command Prompt" or add MinGW to PATH.
pause
exit /b 1

REM ============================================================
:BUILD_MSVC
REM ============================================================
IF NOT EXIST "build_msvc" mkdir build_msvc
pushd build_msvc

REM Compile Loader EXE
echo Compiling GhostLoader.exe...
cl /nologo /O2 /EHsc /W3 /MT /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /D_WIN32_WINNT=0x0A00 ^
    ..\loader.cpp ^
    /Fe:GhostLoader.exe ^
    /link /SUBSYSTEM:WINDOWS /MANIFESTUAC:"level='requireAdministrator' uiAccess='false'" ^
    comctl32.lib gdi32.lib user32.lib shell32.lib advapi32.lib comdlg32.lib

if %errorlevel% neq 0 (
    echo [-] GhostLoader.exe build FAILED!
    popd & pause & exit /b 1
)
echo [+] GhostLoader.exe compiled successfully.

REM Compile Payload DLL
echo Compiling ghost_payload.dll...
cl /nologo /O2 /EHsc /W3 /MT /LD /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /D_WIN32_WINNT=0x0A00 ^
    ..\payload.cpp ^
    /Fe:ghost_payload.dll ^
    /link /DLL ^
    user32.lib psapi.lib kernel32.lib

if %errorlevel% neq 0 (
    echo [-] ghost_payload.dll build FAILED!
    popd & pause & exit /b 1
)
echo [+] ghost_payload.dll compiled successfully.

echo.
echo ============================================================
echo  BUILD COMPLETE (MSVC)
echo  Output in: build_msvc\
echo    GhostLoader.exe  — Lance en tant qu'admin pour injecter
echo    ghost_payload.dll — Doit etre dans le meme dossier
echo ============================================================
popd
goto :DONE

REM ============================================================
:BUILD_MINGW
REM ============================================================
IF NOT EXIST "build_mingw" mkdir build_mingw
pushd build_mingw

REM Compile Payload DLL
echo Compiling ghost_payload.dll (MinGW)...
g++ -O2 -Wall -shared -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 ^
    ..\payload.cpp -o ghost_payload.dll ^
    -lpsapi -luser32 -lkernel32 ^
    -static-libgcc -static-libstdc++ -static ^
    -Wl,--kill-at

if %errorlevel% neq 0 (
    echo [-] ghost_payload.dll build FAILED!
    popd & pause & exit /b 1
)
echo [+] ghost_payload.dll compiled successfully.

REM Compile Loader EXE
echo Compiling GhostLoader.exe (MinGW)...
g++ -O2 -Wall -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 ^
    ..\loader.cpp -o GhostLoader.exe ^
    -lcomctl32 -lgdi32 -luser32 -lshell32 -ladvapi32 -lcomdlg32 ^
    -mwindows -static-libgcc -static-libstdc++ -static

if %errorlevel% neq 0 (
    echo [-] GhostLoader.exe build FAILED!
    popd & pause & exit /b 1
)
echo [+] GhostLoader.exe compiled successfully.

echo.
echo ============================================================
echo  BUILD COMPLETE (MinGW)
echo  Output in: build_mingw\
echo    GhostLoader.exe  — Lance en tant qu'admin pour injecter
echo    ghost_payload.dll — Doit etre dans le meme dossier
echo ============================================================
popd

:DONE
echo.
pause
