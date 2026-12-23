-- Ghost Menu - Player & Movement Module

local noclipCam = nil
local freecamCam = nil
local originalCoords = nil

-- Handle option toggles
RegisterNetEvent('ghost:client:onOptionChanged', function(key, val)
    local ped = PlayerPedId()

    if key == "fullGodMode" or key == "semiGodMode" then
        SetEntityInvincible(ped, val)
        SetPlayerInvincible(PlayerId(), val)
    elseif key == "playerInvisible" then
        SetEntityVisible(ped, not val, 0)
    elseif key == "noWanted" then
        if val then ClearPlayerWantedLevel(PlayerId()) end
    elseif key == "noclip" then
        Ghost.ToggleNoclip(val)
    elseif key == "freecam" then
        Ghost.ToggleFreecam(val)
    elseif key == "tinyPlayer" then
        SetPedScale(ped, val and 0.5 or 1.0)
    elseif key == "sitOnVehicle" then
        Ghost.SitOnNearestVehicle(val)
    end
end)

-- Handle direct player actions
RegisterNetEvent('ghost:client:onActionTriggered', function(action, payload)
    local ped = PlayerPedId()

    if action == "healPlayer" then
        SetEntityHealth(ped, GetEntityMaxHealth(ped))
        SetPedArmour(ped, 100)
    elseif action == "quickRevive" then
        local coords = GetEntityCoords(ped)
        NetworkResurrectLocalPlayer(coords.x, coords.y, coords.z, GetEntityHeading(ped), true, false)
        SetEntityHealth(ped, GetEntityMaxHealth(ped))
        ClearPedBloodDamage(ped)
    elseif action == "cleanPed" then
        ClearPedBloodDamage(ped)
        ResetPedVisibleDamage(ped)
        ClearPedEnvGunk(ped)
    elseif action == "resetPed" then
        local model = GetHashKey("mp_m_freemode_01")
        RequestModel(model)
        while not HasModelLoaded(model) do Wait(10) end
        SetPlayerModel(PlayerId(), model)
        SetPedDefaultComponentVariation(PlayerPedId())
    elseif action == "solosession" then
        NetworkSessionSplit()
    end
end)

-- Player main loop
CreateThread(function()
    while true do
        Wait(0)
        local ped = PlayerPedId()
        local pId = PlayerId()

        -- Full / Semi GodMode
        if Ghost.State.fullGodMode then
            SetEntityInvincible(ped, true)
            SetPlayerInvincible(pId, true)
            SetEntityHealth(ped, GetEntityMaxHealth(ped))
            SetPedArmour(ped, 100)
        elseif Ghost.State.semiGodMode then
            SetEntityInvincible(ped, true)
        end

        -- Anti-Headshot
        if Ghost.State.antiHeadshot then
            SetPedSuffersCriticalHits(ped, false)
        else
            SetPedSuffersCriticalHits(ped, true)
        end

        -- Anti-Collision
        if Ghost.State.antiCollision then
            SetEntityNoCollisionEntity(ped, GetVehiclePedIsIn(ped, false), true)
        end

        -- Slide / Ragdoll
        if Ghost.State.slideActive then
            SetPedToRagdoll(ped, 1000, 1000, 2, false, false, false)
        end
        if Ghost.State.ragdollOff then
            SetPedCanRagdoll(ped, false)
        else
            SetPedCanRagdoll(ped, true)
        end

        -- Super Jump
        if Ghost.State.superJump then
            SetSuperJumpThisFrame(pId)
        end

        -- No Wanted
        if Ghost.State.noWanted then
            ClearPlayerWantedLevel(pId)
            SetPlayerWantedLevel(pId, 0, false)
            SetPlayerWantedLevelNow(pId, false)
        end
    end
end)

-- Noclip Logic
function Ghost.ToggleNoclip(enable)
    local ped = PlayerPedId()
    if enable then
        SetEntityCollision(ped, false, false)
        FreezeEntityPosition(ped, true)
        SetEntityVisible(ped, Ghost.State.noclipPose == "visible", false)
        
        CreateThread(function()
            while Ghost.State.noclip do
                Wait(0)
                local p = PlayerPedId()
                local c = GetEntityCoords(p)
                local camRot = GetGameplayCamRot(2)
                local spd = Ghost.State.noclipSpeed or 3.0

                if IsControlPressed(0, 21) then spd = spd * 2.5 end -- Shift fast

                local dx, dy, dz = 0.0, 0.0, 0.0
                if IsControlPressed(0, 32) then -- W
                    dx = dx + math.sin(math.rad(-camRot.z)) * spd
                    dy = dy + math.cos(math.rad(-camRot.z)) * spd
                    dz = dz + math.sin(math.rad(camRot.x)) * spd
                end
                if IsControlPressed(0, 33) then -- S
                    dx = dx - math.sin(math.rad(-camRot.z)) * spd
                    dy = dy - math.cos(math.rad(-camRot.z)) * spd
                    dz = dz - math.sin(math.rad(camRot.x)) * spd
                end
                if IsControlPressed(0, 34) then -- A
                    dx = dx - math.cos(math.rad(-camRot.z)) * spd
                    dy = dy + math.sin(math.rad(-camRot.z)) * spd
                end
                if IsControlPressed(0, 35) then -- D
                    dx = dx + math.cos(math.rad(-camRot.z)) * spd
                    dy = dy - math.sin(math.rad(-camRot.z)) * spd
                end
                if IsControlPressed(0, 22) then dz = dz + spd end -- Space (Up)
                if IsControlPressed(0, 36) then dz = dz - spd end -- Ctrl (Down)

                SetEntityCoordsNoOffset(p, c.x + dx, c.y + dy, c.z + dz, true, true, true)
                SetEntityHeading(p, camRot.z)
            end

            local finalPed = PlayerPedId()
            SetEntityCollision(finalPed, true, true)
            FreezeEntityPosition(finalPed, false)
            SetEntityVisible(finalPed, true, false)
        end)
    end
end

-- Freecam Logic
function Ghost.ToggleFreecam(enable)
    local ped = PlayerPedId()
    if enable then
        originalCoords = GetEntityCoords(ped)
        noclipCam = CreateCam("DEFAULT_SCRIPTED_CAMERA", true)
        SetCamCoord(noclipCam, originalCoords.x, originalCoords.y, originalCoords.z + 1.0)
        SetCamRot(noclipCam, GetGameplayCamRot(2), 2)
        SetCamActive(noclipCam, true)
        RenderScriptCams(true, false, 0, true, true)
        FreezeEntityPosition(ped, true)

        CreateThread(function()
            while Ghost.State.freecam do
                Wait(0)
                local camCoords = GetCamCoord(noclipCam)
                local camRot = GetCamRot(noclipCam, 2)
                local speed = Ghost.State.freecamSpeed or 1.0

                if IsControlPressed(0, 21) then speed = speed * 3.0 end

                -- Right mouse drag rotation
                if IsControlPressed(0, 25) then
                    local mouseX = GetDisabledControlNormal(0, 1) * 8.0
                    local mouseY = GetDisabledControlNormal(0, 2) * 8.0
                    SetCamRot(noclipCam, camRot.x - mouseY, 0.0, camRot.z - mouseX, 2)
                end

                local forwardX = -math.sin(math.rad(camRot.z)) * math.cos(math.rad(camRot.x))
                local forwardY = math.cos(math.rad(camRot.z)) * math.cos(math.rad(camRot.x))
                local forwardZ = math.sin(math.rad(camRot.x))

                local rightX = math.cos(math.rad(camRot.z))
                local rightY = math.sin(math.rad(camRot.z))

                local nx, ny, nz = camCoords.x, camCoords.y, camCoords.z

                if IsControlPressed(0, 32) then -- W
                    nx = nx + forwardX * speed
                    ny = ny + forwardY * speed
                    nz = nz + forwardZ * speed
                end
                if IsControlPressed(0, 33) then -- S
                    nx = nx - forwardX * speed
                    ny = ny - forwardY * speed
                    nz = nz - forwardZ * speed
                end
                if IsControlPressed(0, 34) then -- A
                    nx = nx - rightX * speed
                    ny = ny - rightY * speed
                end
                if IsControlPressed(0, 35) then -- D
                    nx = nx + rightX * speed
                    ny = ny + rightY * speed
                end

                SetCamCoord(noclipCam, nx, ny, nz)
            end

            local finalCamPos = GetCamCoord(noclipCam)
            RenderScriptCams(false, false, 0, true, true)
            DestroyCam(noclipCam, false)
            noclipCam = nil

            local p = PlayerPedId()
            FreezeEntityPosition(p, false)

            if Ghost.State.freecamMode == "teleport" then
                SetEntityCoords(p, finalCamPos.x, finalCamPos.y, finalCamPos.z, true, false, false, false)
            end
        end)
    end
end

-- Sit on nearest vehicle
function Ghost.SitOnNearestVehicle(enable)
    local ped = PlayerPedId()
    if enable then
        local coords = GetEntityCoords(ped)
        local veh = GetClosestVehicle(coords.x, coords.y, coords.z, 10.0, 0, 70)
        if DoesEntityExist(veh) then
            AttachEntityToEntity(ped, veh, 0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, false, false, false, false, 2, true)
            TaskStartScenarioInPlace(ped, "WORLD_HUMAN_PICNIC", 0, true)
        end
    else
        DetachEntity(ped, true, true)
        ClearPedTasks(ped)
    end
end
