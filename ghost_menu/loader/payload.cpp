/*
 * Ghost Menu Payload DLL v4.19 - Persistent Background Loader
 *
 * Runs continuously in background without timeout.
 * Hooks FiveM's luaL_loadstring when entering any server/game session.
 */

#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <psapi.h>

typedef struct lua_State lua_State;
typedef int  (__cdecl *pfn_luaL_loadstring)(lua_State*, const char*);
typedef int  (__cdecl *pfn_lua_pcall)      (lua_State*, int, int, int);
typedef void (__cdecl *pfn_lua_settop)     (lua_State*, int);
typedef const char* (__cdecl *pfn_lua_tolstring)(lua_State*, int, SIZE_T*);

static volatile LONG  g_scriptRan  = 0;
static char*          g_scriptBuf  = NULL;
static DWORD          g_scriptSize = 0;
static void*          g_hookTarget = NULL;
static BYTE           g_origBytes[14] = {0};
static HMODULE        g_cfxModule  = NULL;

static SIZE_T gstrlen(const char* s){SIZE_T n=0;while(s[n])n++;return n;}
static void   gstrcpy(char* d,const char* s){while((*d++=*s++));}
static void   gstrcat(char* d,const char* s){while(*d)d++;while((*d++=*s++));}

static void Log(const char* msg){
    WCHAR wd[MAX_PATH]={0};
    GetModuleFileNameW(NULL,wd,MAX_PATH);
    int last=-1;for(int i=0;wd[i];i++)if(wd[i]==L'\\')last=i;
    if(last>=0)wd[last+1]=L'\0';
    char dir[MAX_PATH]={0};
    WideCharToMultiByte(CP_ACP,0,wd,-1,dir,MAX_PATH,NULL,NULL);
    char path[MAX_PATH]={0};
    gstrcpy(path,dir);gstrcat(path,"ghost_payload.log");
    HANDLE h=CreateFileA(path,FILE_APPEND_DATA,FILE_SHARE_READ,NULL,OPEN_ALWAYS,FILE_ATTRIBUTE_NORMAL,NULL);
    if(h==INVALID_HANDLE_VALUE)return;
    DWORD w=0;
    WriteFile(h,"[Ghost] ",8,&w,NULL);
    WriteFile(h,msg,(DWORD)gstrlen(msg),&w,NULL);
    WriteFile(h,"\r\n",2,&w,NULL);
    CloseHandle(h);
}

static const char BOOTSTRAP[] =
    "CreateThread(function()\r\n"
    "    Wait(500)\r\n"
    "    if Ghost and Ghost.ToggleMenu then Ghost.ToggleMenu(true)\r\n"
    "    elseif SendNUIMessage then SetNuiFocus(true,true); SendNUIMessage({action='toggleMenu',open=true}) end\r\n"
    "    TriggerEvent('ghost:menu:open')\r\n"
    "    print('[Ghost] Active!')\r\n"
    "end)\r\n";

static void LoadScript(){
    HMODULE hSelf=NULL;
    GetModuleHandleExA(
        GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS|GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
        (LPCSTR)&LoadScript,&hSelf);
    char dllDir[MAX_PATH]={0};
    GetModuleFileNameA(hSelf,dllDir,MAX_PATH);
    int last=-1;for(int i=0;dllDir[i];i++)if(dllDir[i]=='\\')last=i;
    if(last>=0)dllDir[last+1]='\0';

    const char* names[]={"Ghost_v4_19.lua","ghost.lua",NULL};
    for(int i=0;names[i];i++){
        char full[MAX_PATH]={0};gstrcpy(full,dllDir);gstrcat(full,names[i]);
        HANDLE hf=CreateFileA(full,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,0,NULL);
        if(hf==INVALID_HANDLE_VALUE)continue;
        DWORD sz=GetFileSize(hf,NULL);
        char* buf=(char*)VirtualAlloc(NULL,sz+1,MEM_COMMIT|MEM_RESERVE,PAGE_READWRITE);
        if(!buf){CloseHandle(hf);continue;}
        DWORD rd=0;ReadFile(hf,buf,sz,&rd,NULL);CloseHandle(hf);
        buf[rd]='\0';
        g_scriptBuf=buf;g_scriptSize=rd;
        char lm[128]="Script loaded: ";gstrcat(lm,names[i]);Log(lm);
        return;
    }
    Log("No script on disk, using bootstrap");
    g_scriptBuf=(char*)BOOTSTRAP;
    g_scriptSize=(DWORD)gstrlen(BOOTSTRAP);
}

static void RunScript(lua_State* L){
    if(!g_cfxModule||!L||!g_scriptBuf)return;
    pfn_luaL_loadstring fn_load=(pfn_luaL_loadstring)GetProcAddress(g_cfxModule,"luaL_loadstring");
    pfn_lua_pcall       fn_call=(pfn_lua_pcall)      GetProcAddress(g_cfxModule,"lua_pcall");
    pfn_lua_settop      fn_top =(pfn_lua_settop)     GetProcAddress(g_cfxModule,"lua_settop");
    pfn_lua_tolstring   fn_str =(pfn_lua_tolstring)  GetProcAddress(g_cfxModule,"lua_tolstring");

    if(!fn_load||!fn_call){Log("Could not resolve lua API in cfx module");return;}

    int r=fn_load(L,g_scriptBuf);
    if(r!=0){
        const char* err=fn_str?fn_str(L,-1,NULL):"unknown";
        char em[256]="luaL_loadstring failed: ";gstrcat(em,err?err:"null");Log(em);
        if(fn_top)fn_top(L,0);
        return;
    }
    r=fn_call(L,0,0,0);
    if(r!=0){
        const char* err=fn_str?fn_str(L,-1,NULL):"unknown";
        char em[256]="lua_pcall failed: ";gstrcat(em,err?err:"null");Log(em);
        if(fn_top)fn_top(L,0);
        return;
    }
    Log("Script executed successfully! Ghost Menu active.");
}

#define HOOK_SIZE 12
static void WriteHook(void* target, void* hookFn){
    DWORD old;
    VirtualProtect(target,HOOK_SIZE,PAGE_EXECUTE_READWRITE,&old);
    BYTE* p=(BYTE*)target;
    p[0]=0x48; p[1]=0xB8;
    *(UINT64*)(p+2)=(UINT64)hookFn;
    p[10]=0xFF; p[11]=0xE0;
    VirtualProtect(target,HOOK_SIZE,old,&old);
    FlushInstructionCache(GetCurrentProcess(),target,HOOK_SIZE);
}

static void RestoreHook(void* target){
    DWORD old;
    VirtualProtect(target,HOOK_SIZE,PAGE_EXECUTE_READWRITE,&old);
    memcpy(target,g_origBytes,HOOK_SIZE);
    VirtualProtect(target,HOOK_SIZE,old,&old);
    FlushInstructionCache(GetCurrentProcess(),target,HOOK_SIZE);
}

static int __cdecl Hook_luaL_loadstring(lua_State* L, const char* s){
    if(InterlockedCompareExchange(&g_scriptRan,1,0)==0){
        Log("Hook triggered! Got live lua_State.");
        RestoreHook(g_hookTarget);
        RunScript(L);
    }
    pfn_luaL_loadstring orig=(pfn_luaL_loadstring)g_hookTarget;
    return orig(L,s);
}

static HMODULE FindCFXModule(){
    const char* names[]={
        "citizen-scripting-lua54.dll",
        "citizen-scripting-lua.dll",
        "citizen-scripting-core.dll",
        NULL
    };
    for(int i=0;names[i];i++){
        HMODULE h=GetModuleHandleA(names[i]);
        if(h){
            char lm[128]="CFX module found: ";gstrcat(lm,names[i]);Log(lm);
            return h;
        }
    }
    return NULL;
}

static DWORD WINAPI InjectionThread(LPVOID){
    Log("=== Ghost Payload ASI Started (Persistent Mode) ===");
    LoadScript();

    // Loop indefinitely in background until FiveM loads the Lua module in game
    while(true){
        Sleep(1000);
        if(!g_cfxModule){
            g_cfxModule = FindCFXModule();
            if(g_cfxModule){
                g_hookTarget = (void*)GetProcAddress(g_cfxModule, "luaL_loadstring");
                if(g_hookTarget){
                    memcpy(g_origBytes, g_hookTarget, HOOK_SIZE);
                    WriteHook(g_hookTarget, (void*)Hook_luaL_loadstring);
                    Log("Hook installed on luaL_loadstring! Waiting for game script load...");
                } else {
                    Log("luaL_loadstring not exported by CFX module");
                }
            }
        } else {
            // If already hooked and executed, reset state if player reconnects/reloads
            if(InterlockedCompareExchange(&g_scriptRan, 1, 1) == 1){
                // Ghost menu is active!
                Sleep(5000);
            }
        }
    }
    return 0;
}

BOOL WINAPI DllMain(HINSTANCE hDll,DWORD reason,LPVOID){
    if(reason==DLL_PROCESS_ATTACH){
        DisableThreadLibraryCalls(hDll);
        HANDLE h=CreateThread(NULL,0,InjectionThread,NULL,0,NULL);
        if(h)CloseHandle(h);
    }
    return TRUE;
}
