cmake_minimum_required(VERSION 3.20)
project(GhostMenuLoader VERSION 4.19 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# ============================================================
# Ghost Menu Loader (.exe)
# ============================================================
add_executable(GhostLoader WIN32
    loader.cpp
)

target_compile_definitions(GhostLoader PRIVATE
    UNICODE
    _UNICODE
    WIN32_LEAN_AND_MEAN
    _WIN32_WINNT=0x0A00  # Windows 10+
)

target_link_libraries(GhostLoader PRIVATE
    comctl32
    gdi32
    user32
    shell32
    advapi32
    comdlg32
)

# Ensure manifest for Common Controls v6 (modern look)
if(MSVC)
    set_target_properties(GhostLoader PROPERTIES
        LINK_FLAGS "/MANIFESTUAC:\"level='requireAdministrator' uiAccess='false'\"
                    /SUBSYSTEM:WINDOWS"
    )
    target_compile_options(GhostLoader PRIVATE /O2 /W3 /EHsc /MT)
endif()

if(MINGW)
    set_target_properties(GhostLoader PROPERTIES
        LINK_FLAGS "-mwindows -static-libgcc -static-libstdc++ -static"
    )
    target_compile_options(GhostLoader PRIVATE -O2 -Wall)
endif()

# ============================================================
# Ghost Payload DLL
# ============================================================
add_library(GhostPayload SHARED
    payload.cpp
)

set_target_properties(GhostPayload PROPERTIES
    OUTPUT_NAME "ghost_payload"
    PREFIX ""
)

target_compile_definitions(GhostPayload PRIVATE
    UNICODE
    _UNICODE
    WIN32_LEAN_AND_MEAN
    _WIN32_WINNT=0x0A00
)

target_link_libraries(GhostPayload PRIVATE
    user32
    psapi
    kernel32
)

if(MSVC)
    target_compile_options(GhostPayload PRIVATE /O2 /W3 /EHsc /MT)
endif()

if(MINGW)
    target_compile_options(GhostPayload PRIVATE -O2 -Wall)
    set_target_properties(GhostPayload PROPERTIES
        LINK_FLAGS "-static-libgcc -static-libstdc++ -static"
    )
endif()

# Copy DLL next to EXE after build
add_custom_command(TARGET GhostLoader POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        "$<TARGET_FILE:GhostPayload>"
        "$<TARGET_FILE_DIR:GhostLoader>/ghost_payload.dll"
    COMMENT "Copying ghost_payload.dll next to GhostLoader.exe"
)

message(STATUS "Ghost Menu Loader — Build configured")
message(STATUS "  Loader: GhostLoader.exe")
message(STATUS "  Payload: ghost_payload.dll")
