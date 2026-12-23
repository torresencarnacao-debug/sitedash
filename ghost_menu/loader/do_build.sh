#!/usr/bin/bash
PATH=/usr/bin:/ucrt64/bin:$PATH
cd /tmp/ghostbuild || exit 1

echo "[1/2] Compiling ghost_payload.dll..."
g++ -O2 -shared payload.cpp -o ghost_payload.dll -lpsapi -luser32 -lkernel32
if [ "$?" = "0" ] && [ -f ghost_payload.dll ]; then
    echo "[+] ghost_payload.dll OK ($(stat -c%s ghost_payload.dll) bytes)"
else
    echo "[-] ghost_payload.dll FAILED"
    exit 1
fi

echo "[2/2] Compiling GhostLoader.exe..."
g++ -O2 -DUNICODE -D_UNICODE -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 \
    loader.cpp \
    -o GhostLoader.exe \
    -lcomctl32 -lgdi32 -luser32 -lshell32 -ladvapi32 -lcomdlg32 \
    -mwindows \
    -static-libgcc -static-libstdc++ -static

if [ "$?" = "0" ] && [ -f GhostLoader.exe ]; then
    echo "[+] GhostLoader.exe OK ($(stat -c%s GhostLoader.exe) bytes)"
else
    echo "[-] GhostLoader.exe FAILED"
    exit 1
fi

# Copy outputs to the project dist folder
DEST="/c/Users/FlowUP/Desktop/site/ghost_menu/loader/dist"
mkdir -p "$DEST"
cp ghost_payload.dll "$DEST/"
cp GhostLoader.exe "$DEST/"

# Copy the Lua script
LUA="/c/Users/FlowUP/Desktop/load vanta/Ghost_v4_19.lua"
if [ -f "$LUA" ]; then
    cp "$LUA" "$DEST/Ghost_v4_19.lua"
    echo "[+] Ghost_v4_19.lua copied"
fi

echo ""
echo "=============================================="
echo "  BUILD COMPLETE!"
echo "  Output: $DEST"
echo "    GhostLoader.exe"
echo "    ghost_payload.dll"
echo "    Ghost_v4_19.lua"
echo "=============================================="
