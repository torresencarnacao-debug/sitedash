-- Ghost Menu - Vehicle Module

local carriedVehicle = nil
local rampVehicleAttached = nil

RegisterNetEvent('ghost:client:onActionTriggered', function(action, payload)
    local ped = PlayerPedId()
    local veh = GetVehiclePedIsIn(ped, false)
    if veh == 0 then veh = GetVehiclePedIsIn(ped, true) end

    if action == "fixVehicle" then
        if DoesEntityExist(veh) then
            SetVehicleFixed(veh)
            SetVehicleDeformationFixed(veh)
            SetVehicleDirtLevel(veh, 0.0)
            SetVehicleEngineHealth(veh, 1000.0)
        end
    elseif action == "cleanVehicle" then
        if DoesEntityExist(veh) then SetVehicleDirtLevel(veh, 0.0) end
    elseif action == "deleteVehicle" then
        if DoesEntityExist(veh) then
            NetworkRequestControlOfEntity(veh)
            DeleteEntity(veh)
        end
    elseif action == "maxUpgradeVehicle" then
        if DoesEntityExist(veh) then
            SetVehicleModKit(veh, 0)
            for i = 0, 48 do
                local modCount = GetNumVehicleMods(veh, i)
                if modCount > 0 then
                    SetVehicleMod(veh, i, modCount - 1, false)
                end
            end
            ToggleVehicleMod(veh, 18, true) -- Turbo
            ToggleVehicleMod(veh, 22, true) -- Xenon
        end
    elseif action == "vehicleFlip" then
        if DoesEntityExist(veh) then
            SetEntityRotation(veh, 0.0, 0.0, GetEntityHeading(veh), 2, true)
        end
    elseif action == "vehicle360" then
        if DoesEntityExist(veh) then
            ApplyForceToEntity(veh, 1, 0.0, 0.0, 0.0, 0.0, 0.0, 50.0, 0, true, true, true, false, true)
        end
    elseif action == "vehicleJump" then
        if DoesEntityExist(veh) then
            ApplyForceToEntity(veh, 1, 0.0, 0.0, 10.0, 0.0, 0.0, 0.0, 0, true, true, true, false, true)
        end
    elseif action == "vehicleSideFlip" then
        if DoesEntityExist(veh) then
            ApplyForceToEntity(veh, 1, 0.0, 0.0, 0.0, 50.0, 0.0, 0.0, 0, true, true, true, false, true)
        end
    elseif action == "brokeAllWheels" then
        local pCoords = GetEntityCoords(ped)
        local handle, nearVeh = FindFirstVehicle()
        local success
        repeat
            if DoesEntityExist(nearVeh) and #(pCoords - GetEntityCoords(nearVeh)) < 50.0 then
                NetworkRequestControlOfEntity(nearVeh)
                SetVehicleTyreBurst(nearVeh, 0, true, 1000.0)
                SetVehicleTyreBurst(nearVeh, 1, true, 1000.0)
                SetVehicleTyreBurst(nearVeh, 4, true, 1000.0)
                SetVehicleTyreBurst(nearVeh, 5, true, 1000.0)
            end
            success, nearVeh = FindNextVehicle(handle)
        until not success
        EndFindVehicle(handle)
    elseif action == "spawnVehicle" and payload then
        Ghost.SpawnVehicle(payload)
    elseif action == "executeVehicleAction" and payload then
        Ghost.ExecuteTargetVehAction(payload.vehHandle, payload.mode)
    end
end)

-- Vehicle Threads
CreateThread(function()
    while true do
        Wait(0)
        local ped = PlayerPedId()
        local veh = GetVehiclePedIsIn(ped, false)

        -- Shift Boost
        if Ghost.State.shiftBoost and DoesEntityExist(veh) then
            if IsControlPressed(0, 21) then -- Shift
                SetVehicleForwardSpeed(veh, GetEntitySpeed(veh) + 0.8)
            end
        end

        -- Easy Handling
        if Ghost.State.easyHandling and DoesEntityExist(veh) then
            SetVehicleHandlingFloat(veh, "CHandlingData", "fSteeringLock", Ghost.State.easyHandlingStrength or 100.0)
            SetVehicleHandlingFloat(veh, "CHandlingData", "fTractionCurveMax", 5.0)
        end

        -- Rainbow Car
        if Ghost.State.rainbowCar and DoesEntityExist(veh) then
            local r = math.random(0, 255)
            local g = math.random(0, 255)
            local b = math.random(0, 255)
            SetVehicleCustomPrimaryColour(veh, r, g, b)
            SetVehicleCustomSecondaryColour(veh, b, r, g)
        end

        -- Force Engine
        if Ghost.State.forceEngine and DoesEntityExist(veh) then
            SetVehicleEngineOn(veh, true, true, false)
        end

        -- Ghost Vehicle
        if Ghost.State.ghostVehicle and DoesEntityExist(veh) then
            SetEntityAlpha(veh, 150, false)
        end

        -- Blinker
        if Ghost.State.blinker and DoesEntityExist(veh) then
            SetVehicleIndicatorLights(veh, 0, true)
            SetVehicleIndicatorLights(veh, 1, true)
            Wait(250)
            SetVehicleIndicatorLights(veh, 0, false)
            SetVehicleIndicatorLights(veh, 1, false)
            Wait(250)
        end
    end
end)

-- Spawn Vehicle Helper
function Ghost.SpawnVehicle(modelName)
    local hash = GetHashKey(modelName)
    if not IsModelInCdimage(hash) or not IsModelAVehicle(hash) then return end

    RequestModel(hash)
    while not HasModelLoaded(hash) do Wait(10) end

    local ped = PlayerPedId()
    local coords = GetEntityCoords(ped)
    local heading = GetEntityHeading(ped)

    local veh = CreateVehicle(hash, coords.x, coords.y, coords.z + 1.0, heading, true, false)
    SetPedIntoVehicle(ped, veh, -1)
    SetVehicleNumberPlateText(veh, "GHOST")
    SetModelAsNoLongerNeeded(hash)
end

-- Target Vehicle Action Handler
function Ghost.ExecuteTargetVehAction(veh, mode)
    if not DoesEntityExist(veh) then return end
    local ped = PlayerPedId()
    local pCoords = GetEntityCoords(ped)

    NetworkRequestControlOfEntity(veh)

    if mode == "bring" then
        SetEntityCoords(veh, pCoords.x + 3.0, pCoords.y + 3.0, pCoords.z, true, false, false, false)
    elseif mode == "tpto" then
        SetEntityCoords(ped, GetEntityCoords(veh), true, false, false, false)
    elseif mode == "warp" then
        TaskWarpPedIntoVehicle(ped, veh, -1)
    elseif mode == "delete" then
        DeleteEntity(veh)
    elseif mode == "broke" then
        SetVehicleEngineHealth(veh, -4000.0)
        SetVehicleTyreBurst(veh, 0, true, 1000.0)
        SetVehicleTyreBurst(veh, 1, true, 1000.0)
    end
end
