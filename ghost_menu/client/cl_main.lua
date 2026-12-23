-- Ghost Menu - Main Client Controller
Ghost = {
    isOpen = false,
    State = {
        -- Main / Self
        fullGodMode = false,
        semiGodMode = false,
        soloSession = false,
        antiHeadshot = false,
        antiTeleport = false,
        antiCollision = false,
        noWanted = false,
        superJump = false,
        ragdollOff = false,
        slideActive = false,
        playerInvisible = false,
        sitOnVehicle = false,
        fovWarp = false,
        tinyPlayer = false,
        noclip = false,
        noclipSpeed = 3.0,
        noclipPose = "invisible", -- invisible, visible, aladin, superman
        freecam = false,
        freecamSpeed = 1.0,
        freecamMode = "teleport",

        -- Combat
        infiniteAmmo = false,
        noReload = false,
        rapidFire = false,
        noSpread = false,
        noRecoil = false,
        damageBoost = false,
        fastPunch = false,
        magicBullet = false,
        shootVision = false,
        teleportGun = false,
        deleteGun = false,
        pedGun = false,
        pewPewEffect = "none",

        -- Vehicle
        easyHandling = false,
        shiftBoost = false,
        rainbowCar = false,
        blinker = false,
        ghostVehicle = false,
        rampVehicle = false,
        carryVehicle = false,
        throwVehicle = false,
        forceEngine = false,
        easyHandlingStrength = 100.0,
        selectedVehicle = nil,
        vehicleActionMode = "bring",

        -- Online / Troll
        selectedPlayer = nil,
        spectating = false,
        killAll = false,
        hardKillAll = false,
        blackHole = false,

        -- Visuals
        espPlayers = false,
        espSelf = false,
        espBox = false,
        espSkeleton = false,
        espSnaplines = false,
        espName = false,
        espHealth = false,
        espDistance = false,
        espWeapon = false,
        espFpsBoost = false,
        boxColor = { r = 255, g = 0, b = 100, a = 220 },
        skeletonColor = { r = 255, g = 255, b = 255, a = 220 },
        lineColor = { r = 0, g = 220, b = 255, a = 220 },
        neonGlow = false,
        fireTrail = false,
        visualWeather = "EXTRASUNNY",
        visualTime = { h = 12, m = 0 },

        -- Settings
        menuKey = "F12",
        noclipKey = "N",
        freecamKey = "F6",
        menuScale = 1.0
    }
}

-- Keybinding registration
RegisterKeyMapping('ghost_menu', 'Ouvrir/Fermer Ghost Menu', 'keyboard', 'F12')

RegisterCommand('ghost_menu', function()
    Ghost.ToggleMenu(not Ghost.isOpen)
end, false)

function Ghost.ToggleMenu(show)
    Ghost.isOpen = show
    SetNuiFocus(show, show)
    SendNUIMessage({
        action = "toggleMenu",
        open = show,
        state = Ghost.State
    })
end

-- NUI Callbacks
RegisterNUICallback('closeMenu', function(data, cb)
    Ghost.ToggleMenu(false)
    cb('ok')
end)

RegisterNUICallback('updateStateOption', function(data, cb)
    if data.key then
        Ghost.State[data.key] = data.value
        TriggerEvent('ghost:client:onOptionChanged', data.key, data.value)
    end
    cb('ok')
end)

RegisterNUICallback('triggerAction', function(data, cb)
    if data.action then
        TriggerEvent('ghost:client:onActionTriggered', data.action, data.payload)
    end
    cb('ok')
end)

RegisterNUICallback('fetchPlayers', function(data, cb)
    local players = {}
    local active = GetActivePlayers()
    local localPed = PlayerPedId()

    for _, pid in ipairs(active) do
        local ped = GetPlayerPed(pid)
        local sId = GetPlayerServerId(pid)
        local name = GetPlayerName(pid) or ("Player " .. sId)
        local health = GetEntityHealth(ped)
        local maxHealth = GetEntityMaxHealth(ped)
        local dist = 0
        if DoesEntityExist(ped) and ped ~= localPed then
            dist = math.floor(#(GetEntityCoords(localPed) - GetEntityCoords(ped)))
        end
        table.insert(players, {
            id = sId,
            name = name,
            health = health,
            maxHealth = maxHealth,
            distance = dist,
            isSelf = (ped == localPed)
        })
    end
    cb(players)
end)

RegisterNUICallback('fetchVehicles', function(data, cb)
    local vehList = {}
    local localPed = PlayerPedId()
    local pCoords = GetEntityCoords(localPed)
    local handle, veh = FindFirstVehicle()
    local success
    
    repeat
        if DoesEntityExist(veh) then
            local vCoords = GetEntityCoords(veh)
            local dist = math.floor(#(pCoords - vCoords))
            if dist < 300 then
                local model = GetEntityModel(veh)
                local name = GetDisplayNameFromVehicleModel(model)
                local plate = GetVehicleNumberPlateText(veh) or ""
                table.insert(vehList, {
                    handle = veh,
                    netId = NetworkGetNetworkIdFromEntity(veh),
                    name = name,
                    plate = plate,
                    distance = dist
                })
            end
        end
        success, veh = FindNextVehicle(handle)
    until not success
    EndFindVehicle(handle)

    table.sort(vehList, function(a, b) return a.distance < b.distance end)
    cb(vehList)
end)

-- Main loop to keep state UI updated when menu is open
CreateThread(function()
    while true do
        Wait(500)
        if Ghost.isOpen then
            SendNUIMessage({
                action = "updateLiveStats",
                stats = {
                    fps = math.floor(1.0 / GetFrameTime()),
                    health = GetEntityHealth(PlayerPedId()),
                    armor = GetPedArmour(PlayerPedId()),
                    ping = 15
                }
            })
        end
    end
end)
