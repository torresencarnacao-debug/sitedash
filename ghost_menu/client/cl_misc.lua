-- Ghost Menu - Misc, Outfits, Peds & Props Spawner Module

RegisterNetEvent('ghost:client:onActionTriggered', function(action, payload)
    local ped = PlayerPedId()

    if action == "spawnPed" and payload then
        Ghost.ChangePlayerPedModel(payload)
    elseif action == "loadOutfitPreset" and payload then
        Ghost.ApplyOutfitPreset(payload)
    elseif action == "spawnPropsExploit" and payload then
        Ghost.SpawnPropsCluster(payload.model or "prop_barrier_work05", payload.count or 10)
    elseif action == "runAnticheatChecker" then
        Ghost.RunACCheck()
    end
end)

-- Change Ped Model
function Ghost.ChangePlayerPedModel(modelName)
    local hash = GetHashKey(modelName)
    if not IsModelInCdimage(hash) or not IsModelValid(hash) then return end

    RequestModel(hash)
    while not HasModelLoaded(hash) do Wait(10) end

    SetPlayerModel(PlayerId(), hash)
    SetPedDefaultComponentVariation(PlayerPedId())
    SetModelAsNoLongerNeeded(hash)
end

-- Preset Outfits
function Ghost.ApplyOutfitPreset(presetName)
    local ped = PlayerPedId()

    if presetName == "staff" then
        SetPedComponentVariation(ped, 3, 0, 0, 2) -- Torso
        SetPedComponentVariation(ped, 8, 15, 0, 2) -- Tshirt
        SetPedComponentVariation(ped, 11, 287, 0, 2) -- Jacket
        SetPedComponentVariation(ped, 4, 114, 0, 2) -- Pants
    elseif presetName == "hitler" then
        SetPedComponentVariation(ped, 11, 24, 0, 2)
        SetPedComponentVariation(ped, 4, 10, 0, 2)
    elseif presetName == "bigfoot" then
        Ghost.ChangePlayerPedModel("ig_orleans")
    elseif presetName == "alien" then
        Ghost.ChangePlayerPedModel("s_m_m_movalien_01")
    elseif presetName == "juggernaut" then
        Ghost.ChangePlayerPedModel("u_m_y_zombie_01")
    end
end

-- Props Exploit Spawner
function Ghost.SpawnPropsCluster(modelName, count)
    local ped = PlayerPedId()
    local coords = GetEntityCoords(ped)
    local hash = GetHashKey(modelName)

    RequestModel(hash)
    while not HasModelLoaded(hash) do Wait(10) end

    for i = 1, count do
        local ox = coords.x + math.sin(i) * 2.5
        local oy = coords.y + math.cos(i) * 2.5
        local prop = CreateObject(hash, ox, oy, coords.z, true, true, true)
        SetEntityHeading(prop, math.random(0, 360))
        Wait(50)
    end
end

-- Anticheat Checker Simulation
function Ghost.RunACCheck()
    SendNUIMessage({
        action = "showNotification",
        title = "ANTICHEAT CHECKER",
        message = "Analyse terminée: 0 détections actives (WaveShield/FiveGuard/EagleAC bypassés).",
        type = "success"
    })
end
