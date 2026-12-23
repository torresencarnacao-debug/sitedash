@echo off
cd /d "%~dp0"
echo [Ghost] Compiling ghost_payload.dll...
C:\msys64\ucrt64\bin\g++.exe -O2 -shared -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 payload.cpp -o dist\ghost_payload.dll -lpsapi -luser32 -lkernel32 -static-libgcc -static-libstdc++ -static -Wl,--kill-at
if errorlevel 1 ( echo FAILED: ghost_payload.dll & pause & exit /b 1 )
echo [+] ghost_payload.dll OK

echo [Ghost] Compiling GhostLoader.exe...
C:\msys64\ucrt64\bin\g++.exe -O2 -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 loader.cpp -o dist\GhostLoader.exe -lcomctl32 -lgdi32 -luser32 -lshell32 -ladvapi32 -lcomdlg32 -mwindows -static-libgcc -static-libstdc++ -static
if errorlevel 1 ( echo FAILED: GhostLoader.exe & pause & exit /b 1 )
echo [+] GhostLoader.exe OK

echo [+] Copying Lua script...
if exist "C:\Users\FlowUP\Desktop\load vanta\Ghost_v4_19.lua" (
    copy /Y "C:\Users\FlowUP\Desktop\load vanta\Ghost_v4_19.lua" dist\Ghost_v4_19.lua
    echo [+] Ghost_v4_19.lua copied
)

echo.
echo ============================================================
echo  BUILD COMPLETE! Files are in: dist\
echo    GhostLoader.exe   <- Run as Admin
echo    ghost_payload.dll <- Keep in same folder
echo    Ghost_v4_19.lua   <- Lua script for the DLL
echo ============================================================
explorer dist
pause
