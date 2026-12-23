-- Ghost Menu - Online & Troll Module

local spectateCam = nil
local isSpectating = false
local spectateTarget = nil

RegisterNetEvent('ghost:client:onActionTriggered', function(action, payload)
    local targetServerId = payload and payload.targetId or Ghost.State.selectedPlayer

    if action == "teleportToPlayer" and targetServerId then
        local targetPed = GetPlayerPed(GetPlayerFromServerId(targetServerId))
        if DoesEntityExist(targetPed) then
            SetEntityCoords(PlayerPedId(), GetEntityCoords(targetPed), true, false, false, false)
        end
    elseif action == "launchPlayer" and targetServerId then
        TriggerServerEvent('ghost:server:trollPlayer', targetServerId, 'launch', { force = 100.0 })
    elseif action == "hardLaunchPlayer" and targetServerId then
        TriggerServerEvent('ghost:server:trollPlayer', targetServerId, 'launch', { force = 500.0 })
    elseif action == "attachPlayer" and targetServerId then
        local targetPed = GetPlayerPed(GetPlayerFromServerId(targetServerId))
        if DoesEntityExist(targetPed) then
            AttachEntityToEntity(PlayerPedId(), targetPed, 0, 0.0, 0.0, 1.2, 0.0, 0.0, 0.0, false, false, false, false, 2, true)
        end
    elseif action == "detachPlayer" then
        DetachEntity(PlayerPedId(), true, true)
    elseif action == "toggleSpectate" and targetServerId then
        Ghost.ToggleSpectatePlayer(targetServerId)
    elseif action == "launchAll" then
        TriggerServerEvent('ghost:server:triggerMassLaunch')
    elseif action == "killAll" then
        TriggerServerEvent('ghost:server:triggerMassKill')
    elseif action == "rainVehicles" then
        Ghost.RainVehiclesAround()
    end
end)

-- Troll payload receiver
RegisterNetEvent('ghost:client:onTrollReceived', function(trollType, data, attackerSrc)
    local ped = PlayerPedId()

    if trollType == "launch" then
        local force = data.force or 100.0
        ApplyForceToEntity(ped, 1, 0.0, 0.0, force, 0.0, 0.0, 0.0, 0, true, true, true, false, true)
    elseif trollType == "kill" then
        SetEntityHealth(ped, 0)
    end
end)

-- Mass Action Handlers
RegisterNetEvent('ghost:client:applyMassKill', function(attackerSrc)
    if attackerSrc ~= GetPlayerServerId(PlayerId()) then
        SetEntityHealth(PlayerPedId(), 0)
    end
end)

RegisterNetEvent('ghost:client:applyMassLaunch', function(attackerSrc)
    if attackerSrc ~= GetPlayerServerId(PlayerId()) then
        ApplyForceToEntity(PlayerPedId(), 1, 0.0, 0.0, 300.0, 0.0, 0.0, 0.0, 0, true, true, true, false, true)
    end
end)

-- Spectate Camera
function Ghost.ToggleSpectatePlayer(serverId)
    local targetPed = GetPlayerPed(GetPlayerFromServerId(serverId))
    if not DoesEntityExist(targetPed) then return end

    if isSpectating then
        isSpectating = false
        RenderScriptCams(false, false, 0, true, true)
        if DoesCamExist(spectateCam) then DestroyCam(spectateCam, false) end
        spectateCam = nil
        NetworkSetInSpectatorMode(false, targetPed)
    else
        isSpectating = true
        spectateTarget = targetPed
        NetworkSetInSpectatorMode(true, targetPed)
    end
end

-- Rain Vehicles Helper
function Ghost.RainVehiclesAround()
    local ped = PlayerPedId()
    local coords = GetEntityCoords(ped)
    local models = { "adder", "zentorno", "rhino", "bus", "blaster" }

    CreateThread(function()
        for i = 1, 15 do
            local mName = models[math.random(1, #models)]
            local hash = GetHashKey(mName)
            RequestModel(hash)
            while not HasModelLoaded(hash) do Wait(10) end

            local rx = coords.x + math.random(-25, 25)
            local ry = coords.y + math.random(-25, 25)
            local rz = coords.z + math.random(30, 60)

            local v = CreateVehicle(hash, rx, ry, rz, 0.0, true, false)
            ApplyForceToEntity(v, 1, 0.0, 0.0, -100.0, 0.0, 0.0, 0.0, 0, true, true, true, false, true)
            Wait(150)
        end
    end)
end
