// Ghost Menu Manager & Loader v4.19 (WinAPI C++)
// Permet l'installation en 1-clic comme Plugin ASI dans FiveM
// ou l'injection directe en mémoire.

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif

#include <windows.h>
#include <tlhelp32.h>
#include <commctrl.h>
#include <shlobj.h>
#include <commdlg.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <sstream>

#define IDC_BTN_INSTALL   101
#define IDC_BTN_REMOVE    102
#define IDC_BTN_INJECT    103
#define IDC_STATUS_LABEL  104
#define IDC_PROCESS_COMBO 105
#define IDC_LOG_EDIT      108
#define IDC_BTN_REFRESH   109
#define IDC_BTN_CLOSE     110

HWND g_hWnd       = NULL;
HWND g_hLog       = NULL;
HWND g_hStatus    = NULL;
HWND g_hCombo     = NULL;
HFONT g_hFontMain = NULL;
HFONT g_hFontMono = NULL;
HBRUSH g_hBgBrush = NULL;

#define COL_BG        RGB(15,  17,  26)
#define COL_SURFACE   RGB(22,  25,  40)
#define COL_ACCENT    RGB(220,  40, 100)
#define COL_TEXT      RGB(240, 245, 255)
#define COL_MUTED     RGB(130, 145, 170)
#define COL_SUCCESS   RGB(40,  200, 120)
#define COL_LOG_BG    RGB(12,  14,  22)

static void LogAppend(const std::wstring& msg) {
    if (!g_hLog) return;
    int len = GetWindowTextLength(g_hLog);
    SendMessage(g_hLog, EM_SETSEL, len, len);
    SendMessage(g_hLog, EM_REPLACESEL, FALSE, (LPARAM)(msg + L"\r\n").c_str());
}

static void LogSuccess(const std::wstring& msg) { LogAppend(L"[+] " + msg); }
static void LogError(const std::wstring& msg)   { LogAppend(L"[-] " + msg); }
static void LogInfo(const std::wstring& msg)    { LogAppend(L"[*] " + msg); }

static std::wstring GetFiveMPluginsPath() {
    WCHAR appData[MAX_PATH];
    if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, appData))) {
        std::wstring path = appData;
        path += L"\\FiveM\\FiveM.app\\plugins";
        return path;
    }
    return L"";
}

static std::wstring GetExeDir() {
    WCHAR path[MAX_PATH];
    GetModuleFileNameW(NULL, path, MAX_PATH);
    WCHAR* last = wcsrchr(path, L'\\');
    if (last) *(last + 1) = L'\0';
    return path;
}

static void InstallPlugin() {
    std::wstring pluginsDir = GetFiveMPluginsPath();
    if (pluginsDir.empty()) {
        LogError(L"Impossible de trouver le dossier AppData FiveM.");
        return;
    }

    CreateDirectoryW(pluginsDir.c_str(), NULL);
    std::wstring exeDir = GetExeDir();

    std::wstring asiSrc  = exeDir + L"ghost_menu.asi";
    std::wstring asiDest = pluginsDir + L"\\ghost_menu.asi";
    std::wstring luaSrc  = exeDir + L"Ghost_v4_19.lua";
    std::wstring luaDest = pluginsDir + L"\\Ghost_v4_19.lua";

    // Check if files exist in exe dir, fallback to ghost_payload.dll
    if (!GetFileAttributesW(asiSrc.c_str()) != INVALID_FILE_ATTRIBUTES) {
        asiSrc = exeDir + L"ghost_payload.dll";
    }

    bool ok1 = CopyFileW(asiSrc.c_str(), asiDest.c_str(), FALSE);
    bool ok2 = CopyFileW(luaSrc.c_str(), luaDest.c_str(), FALSE);

    if (ok1 && ok2) {
        LogSuccess(L"Ghost Menu INSTALLÉ dans FiveM Plugins !");
        LogSuccess(L"Fichiers copiés dans: " + pluginsDir);
        SetWindowTextW(g_hStatus, L"✔ GHOST MENU ACTIVÉ ! Lancez simplement FiveM et appuyez sur F12.");
        MessageBoxW(g_hWnd,
            L"Ghost Menu a été installé dans le dossier plugins de FiveM !\n\n"
            L"Il s'activera automatiquement quand vous lancerez FiveM.\n"
            L"Appuyez sur F12 en jeu pour ouvrir le menu.",
            L"Installation Réussie", MB_OK | MB_ICONINFORMATION);
    } else {
        LogError(L"Échec de la copie vers le dossier plugins.");
        SetWindowTextW(g_hStatus, L"✗ Erreur lors de l'installation dans FiveM.");
    }
}

static void UninstallPlugin() {
    std::wstring pluginsDir = GetFiveMPluginsPath();
    std::wstring asiDest = pluginsDir + L"\\ghost_menu.asi";
    std::wstring luaDest = pluginsDir + L"\\Ghost_v4_19.lua";

    DeleteFileW(asiDest.c_str());
    DeleteFileW(luaDest.c_str());

    LogInfo(L"Ghost Menu désinstallé du dossier plugins.");
    SetWindowTextW(g_hStatus, L"Ghost Menu retiré de FiveM.");
    MessageBoxW(g_hWnd, L"Ghost Menu a été désinstallé de FiveM.", L"Désinstallation", MB_OK | MB_ICONINFORMATION);
}

LRESULT CALLBACK WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
    case WM_CREATE: {
        g_hFontMain = CreateFontW(-15, 0, 0, 0, FW_SEMIBOLD, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
        g_hFontMono = CreateFontW(-13, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, FIXED_PITCH | FF_MODERN, L"Consolas");
        g_hBgBrush  = CreateSolidBrush(COL_BG);

        g_hStatus = CreateWindowW(L"STATIC", L"Chargement...", WS_CHILD | WS_VISIBLE | SS_CENTER, 10, 75, 580, 24, hWnd, (HMENU)IDC_STATUS_LABEL, NULL, NULL);
        SendMessage(g_hStatus, WM_SETFONT, (WPARAM)g_hFontMain, TRUE);

        HWND hInst = CreateWindowW(L"BUTTON", L"🚀 ACTIVER DANS FIVEM (Mode Auto)", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 14, 110, 280, 45, hWnd, (HMENU)IDC_BTN_INSTALL, NULL, NULL);
        SendMessage(hInst, WM_SETFONT, (WPARAM)g_hFontMain, TRUE);

        HWND hUninst = CreateWindowW(L"BUTTON", L"🗑 DÉSINSTALLER DE FIVEM", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 306, 110, 280, 45, hWnd, (HMENU)IDC_BTN_REMOVE, NULL, NULL);
        SendMessage(hUninst, WM_SETFONT, (WPARAM)g_hFontMain, TRUE);

        CreateWindowW(L"STATIC", L"Console de statut :", WS_CHILD | WS_VISIBLE, 14, 175, 200, 18, hWnd, NULL, NULL, NULL);

        g_hLog = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"[Ghost Menu Manager v4.19]\r\n", WS_CHILD | WS_VISIBLE | WS_VSCROLL | ES_MULTILINE | ES_READONLY | ES_AUTOVSCROLL, 14, 198, 572, 220, hWnd, (HMENU)IDC_LOG_EDIT, NULL, NULL);
        SendMessage(g_hLog, WM_SETFONT, (WPARAM)g_hFontMono, TRUE);

        HWND hClose = CreateWindowW(L"BUTTON", L"✖ Quitter", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON, 210, 435, 180, 40, hWnd, (HMENU)IDC_BTN_CLOSE, NULL, NULL);
        SendMessage(hClose, WM_SETFONT, (WPARAM)g_hFontMain, TRUE);

        // Check if plugin is installed
        std::wstring pluginsDir = GetFiveMPluginsPath();
        std::wstring asiDest = pluginsDir + L"\\ghost_menu.asi";
        if (GetFileAttributesW(asiDest.c_str()) != INVALID_FILE_ATTRIBUTES) {
            SetWindowTextW(g_hStatus, L"✔ GHOST MENU EST DÉJÀ ACTIVÉ ! Lancez FiveM et appuyez sur F12.");
            LogSuccess(L"Plugin détecté dans FiveM Plugins.");
        } else {
            SetWindowTextW(g_hStatus, L"Cliquez sur 'Activer dans FiveM' pour installer automatiquement.");
        }
        break;
    }
    case WM_ERASEBKGND: {
        HDC hdc = (HDC)wParam; RECT rc; GetClientRect(hWnd, &rc); FillRect(hdc, &rc, g_hBgBrush); return 1;
    }
    case WM_CTLCOLORSTATIC:
    case WM_CTLCOLORBTN: {
        HDC hdc = (HDC)wParam; SetBkColor(hdc, COL_BG); SetTextColor(hdc, COL_TEXT); return (LRESULT)g_hBgBrush;
    }
    case WM_CTLCOLOREDIT: {
        HDC hdc = (HDC)wParam; SetBkColor(hdc, COL_LOG_BG); SetTextColor(hdc, COL_SUCCESS);
        static HBRUSH logBrush = CreateSolidBrush(COL_LOG_BG); return (LRESULT)logBrush;
    }
    case WM_COMMAND: {
        WORD id = LOWORD(wParam);
        if (id == IDC_BTN_INSTALL) InstallPlugin();
        else if (id == IDC_BTN_REMOVE) UninstallPlugin();
        else if (id == IDC_BTN_CLOSE) PostQuitMessage(0);
        break;
    }
    case WM_PAINT: {
        PAINTSTRUCT ps; HDC hdc = BeginPaint(hWnd, &ps);
        RECT headerRc = { 0, 0, 600, 70 };
        for (int y = 0; y < 70; y++) {
            RECT lr = { 0, y, 600, y + 1 };
            int r = 15 + (int)((220 - 15) * y / 70.0 * 0.35);
            int g = 17 + (int)((40  - 17) * y / 70.0 * 0.1);
            int b = 26 + (int)((100 - 26) * y / 70.0 * 0.2);
            HBRUSH hBr = CreateSolidBrush(RGB(r, g, b)); FillRect(hdc, &lr, hBr); DeleteObject(hBr);
        }
        SelectObject(hdc, CreateFontW(-28, 0, 0, 0, FW_BLACK, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Segoe UI"));
        SetBkMode(hdc, TRANSPARENT); SetTextColor(hdc, COL_ACCENT);
        RECT logoRc = { 18, 10, 400, 42 }; DrawTextW(hdc, L"👻 GHOST MENU", -1, &logoRc, DT_LEFT | DT_VCENTER | DT_SINGLELINE);
        SelectObject(hdc, CreateFontW(-13, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Segoe UI"));
        SetTextColor(hdc, COL_MUTED);
        RECT subRc = { 18, 42, 400, 65 }; DrawTextW(hdc, L"Manager v4.19 — Activation & Gestion 1-Clic pour FiveM", -1, &subRc, DT_LEFT | DT_SINGLELINE);
        HPEN hPen = CreatePen(PS_SOLID, 2, COL_ACCENT); SelectObject(hdc, hPen);
        MoveToEx(hdc, 0, 69, NULL); LineTo(hdc, 600, 69); DeleteObject(hPen);
        EndPaint(hWnd, &ps); break;
    }
    case WM_DESTROY: PostQuitMessage(0); break;
    }
    return DefWindowProcW(hWnd, msg, wParam, lParam);
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR, int nShow) {
    InitCommonControls();
    WNDCLASSEXW wc = {}; wc.cbSize = sizeof(wc); wc.lpfnWndProc = WndProc; wc.hInstance = hInst;
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1); wc.lpszClassName = L"GhostManagerClass";
    wc.hIcon = LoadIcon(NULL, IDI_APPLICATION); wc.hCursor = LoadCursor(NULL, IDC_ARROW);
    RegisterClassExW(&wc);

    g_hWnd = CreateWindowExW(WS_EX_APPWINDOW, L"GhostManagerClass", L"Ghost Menu v4.19 — Manager",
        WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX, CW_USEDEFAULT, CW_USEDEFAULT, 615, 525, NULL, NULL, hInst, NULL);

    ShowWindow(g_hWnd, nShow); UpdateWindow(g_hWnd);
    MSG msg; while (GetMessageW(&msg, NULL, 0, 0)) { TranslateMessage(&msg); DispatchMessageW(&msg); }
    return (int)msg.wParam;
}
