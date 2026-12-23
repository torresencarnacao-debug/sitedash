-- Ghost Menu - Visuals & ESP Module

-- Weather & Time Listener
RegisterNetEvent('ghost:client:onOptionChanged', function(key, val)
    if key == "visualWeather" then
        SetWeatherTypeNowPersist(val)
        SetWeatherTypeNow(val)
        SetOverrideWeather(val)
    elseif key == "visualTime" then
        NetworkOverrideClockTime(val.h or 12, val.m or 0, 0)
    end
end)

-- Main Visual Loop
CreateThread(function()
    while true do
        Wait(Ghost.State.espFpsBoost and 5 or 0)

        local localPed = PlayerPedId()
        local localCoords = GetEntityCoords(localPed)

        -- Fire Trail
        if Ghost.State.fireTrail then
            StartParticleFxNonLoopedAtCoord("ent_ray_small_bullet_impacts", localCoords.x, localCoords.y, localCoords.z - 0.9, 0.0, 0.0, 0.0, 1.0, false, false, false)
        end

        -- Neon Glow
        if Ghost.State.neonGlow then
            DrawLightWithRange(localCoords.x, localCoords.y, localCoords.z, 255, 0, 150, 6.0, 3.0)
        end

        -- ESP Rendering Loop
        if Ghost.State.espPlayers then
            local players = GetActivePlayers()
            for _, pid in ipairs(players) do
                local ped = GetPlayerPed(pid)
                if DoesEntityExist(ped) and IsEntityVisible(ped) and (ped ~= localPed or Ghost.State.espSelf) then
                    local pCoords = GetEntityCoords(ped)
                    local dist = #(localCoords - pCoords)

                    if dist < 400.0 then
                        local onScreen, sx, sy = GetScreenCoordFromWorldCoord(pCoords.x, pCoords.y, pCoords.z + 1.0)

                        if onScreen then
                            -- Snaplines
                            if Ghost.State.espSnaplines then
                                DrawLine(localCoords.x, localCoords.y, localCoords.z, pCoords.x, pCoords.y, pCoords.z, Ghost.State.lineColor.r, Ghost.State.lineColor.g, Ghost.State.lineColor.b, Ghost.State.lineColor.a)
                            end

                            -- Box ESP
                            if Ghost.State.espBox then
                                local headCoords = GetPedBoneCoords(ped, 31086, 0, 0, 0)
                                local footCoords = GetPedBoneCoords(ped, 0, 0, 0, 0)
                                local _, headX, headY = GetScreenCoordFromWorldCoord(headCoords.x, headCoords.y, headCoords.z + 0.3)
                                local _, footX, footY = GetScreenCoordFromWorldCoord(footCoords.x, footCoords.y, footCoords.z - 0.2)

                                local height = math.abs(footY - headY)
                                local width = height * 0.45

                                DrawRect(headX, headY + (height / 2), width, 0.003, Ghost.State.boxColor.r, Ghost.State.boxColor.g, Ghost.State.boxColor.b, Ghost.State.boxColor.a)
                                DrawRect(headX, headY + (height / 2), 0.002, height, Ghost.State.boxColor.r, Ghost.State.boxColor.g, Ghost.State.boxColor.b, Ghost.State.boxColor.a)
                            end

                            -- Name / Health / Distance Text
                            if Ghost.State.espName or Ghost.State.espHealth or Ghost.State.espDistance then
                                local textStr = ""
                                if Ghost.State.espName then textStr = textStr .. GetPlayerName(pid) .. " " end
                                if Ghost.State.espDistance then textStr = textStr .. "[" .. math.floor(dist) .. "m] " end
                                if Ghost.State.espHealth then textStr = textStr .. "| HP: " .. GetEntityHealth(ped) end

                                Ghost.DrawWorldText(textStr, sx, sy - 0.03, 0.35, 255, 255, 255, 255)
                            end
                        end
                    end
                end
            end
        end
    end
end)

-- Helper text drawing in 2D Screen Space
function Ghost.DrawWorldText(text, x, y, scale, r, g, b, a)
    SetTextFont(0)
    SetTextProportional(1)
    SetTextScale(scale, scale)
    SetTextColour(r, g, b, a)
    SetTextDropshadow(0, 0, 0, 0, 255)
    SetTextEdge(2, 0, 0, 0, 150)
    SetTextDropShadow()
    SetTextOutline()
    SetTextEntry("STRING")
    AddTextComponentString(text)
    DrawText(x, y)
end
