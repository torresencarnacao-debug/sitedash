fx_version 'cerulean'
game 'gta5'

author 'Ghost Team'
description 'Ghost Menu - Modern NUI Menu for FiveM'
version '4.19.0'

ui_page 'nui/index.html'

files {
    'nui/index.html',
    'nui/styles.css',
    'nui/app.js'
}

client_scripts {
    'client/cl_main.lua',
    'client/cl_player.lua',
    'client/cl_combat.lua',
    'client/cl_vehicle.lua',
    'client/cl_online.lua',
    'client/cl_visuals.lua',
    'client/cl_misc.lua'
}

server_scripts {
    'server/sv_main.lua'
}
