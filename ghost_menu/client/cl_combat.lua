-- Ghost Menu - Combat & Weapons Module

local moddedWeapons = {
    "WEAPON_PISTOL", "WEAPON_COMBATPISTOL", "WEAPON_APPISTOL", "WEAPON_PISTOL50",
    "WEAPON_MICROSMG", "WEAPON_SMG", "WEAPON_ASSAULTSMG", "WEAPON_COMBATPDW",
    "WEAPON_ASSAULTRIFLE", "WEAPON_CARBINERIFLE", "WEAPON_ADVANCEDRIFLE", "WEAPON_SPECIALCARBINE",
    "WEAPON_BULLPUPRIFLE", "WEAPON_COMPACTRIFLE", "WEAPON_MG", "WEAPON_COMBATMG",
    "WEAPON_PUMPSHOTGUN", "WEAPON_SAWNOFFSHOTGUN", "WEAPON_BULLPUPSHOTGUN", "WEAPON_HEAVYSHOTGUN",
    "WEAPON_SNIPERRIFLE", "WEAPON_HEAVYSNIPER", "WEAPON_MARKSMANRIFLE", "WEAPON_GRENADELAUNCHER",
    "WEAPON_RPG", "WEAPON_MINIGUN", "WEAPON_RAILGUN", "WEAPON_HOMINGLAUNCHER",
    -- Custom Modded Weapons from Ghost v4.19
    "weapon_aa", "weapon_caveira", "weapon_SCOM", "weapon_mcx", "weapon_grau",
    "weapon_midasgun", "weapon_hackingdevice", "weapon_akorus", "WEAPON_MIDGARD", "weapon_chainsaw"
}

RegisterNetEvent('ghost:client:onActionTriggered', function(action, payload)
    local ped = PlayerPedId()

    if action == "giveAllWeapons" then
        for _, wName in ipairs(moddedWeapons) do
            local hash = GetHashKey(wName)
            GiveWeaponToPed(ped, hash, 9999, false, false)
        end
    elseif action == "removeAllWeapons" then
        RemoveAllPedWeapons(ped, true)
    elseif action == "giveWeapon" and payload then
        local hash = GetHashKey(payload)
        GiveWeaponToPed(ped, hash, 9999, false, true)
    end
end)

-- Combat Threads
CreateThread(function()
    while true do
        Wait(0)
        local ped = PlayerPedId()
        local weapon = GetSelectedPedWeapon(ped)

        -- Infinite Ammo & No Reload
        if Ghost.State.infiniteAmmo or Ghost.State.noReload then
            if weapon ~= GetHashKey("WEAPON_UNARMED") then
                SetPedInfiniteAmmo(ped, true, weapon)
                SetPedInfiniteAmmoClip(ped, true)
                SetAmmoInClip(ped, weapon, 250)
            end
        end

        -- Rapid Fire
        if Ghost.State.rapidFire then
            if IsPedShooting(ped) then
                SetPedWeaponMovementClipset(ped, "move_ped_crouched", 0.25)
                RechargeWeapon(ped)
            end
        end

        -- No Spread & No Recoil
        if Ghost.State.noSpread or Ghost.State.noRecoil then
            SetGameplayCamRelativePitch(0.0, 1.0)
            SetWeaponRecoilShakeAmplitude(ped, 0.0)
        end

        -- Damage Boost
        if Ghost.State.damageBoost then
            SetPlayerWeaponDamageModifier(PlayerId(), 100.0)
            SetPlayerMeleeWeaponDamageModifier(PlayerId(), 100.0)
        else
            SetPlayerWeaponDamageModifier(PlayerId(), 1.0)
            SetPlayerMeleeWeaponDamageModifier(PlayerId(), 1.0)
        end

        -- Fast Punch
        if Ghost.State.fastPunch then
            if IsControlJustPressed(0, 24) and weapon == GetHashKey("WEAPON_UNARMED") then
                local coords = GetEntityCoords(ped)
                local forward = GetEntityForwardVector(ped)
                ApplyForceToEntity(ped, 1, forward.x * 20.0, forward.y * 20.0, 2.0, 0, 0, 0, 0, false, true, true, false, true)
            end
        end

        -- Special Bullet Modes (Teleport Gun, Delete Gun, Ped Gun, Magic Bullet)
        if IsPedShooting(ped) then
            if Ghost.State.teleportGun or Ghost.State.deleteGun or Ghost.State.pedGun or Ghost.State.magicBullet then
                local hit, coords, entity = Ghost.GetRaycastTarget()
                if hit then
                    if Ghost.State.teleportGun then
                        SetEntityCoords(ped, coords.x, coords.y, coords.z, true, false, false, false)
                    elseif Ghost.State.deleteGun and DoesEntityExist(entity) then
                        NetworkRequestControlOfEntity(entity)
                        SetEntityAsMissionEntity(entity, true, true)
                        DeleteEntity(entity)
                    elseif Ghost.State.pedGun then
                        local pModel = GetHashKey("a_m_m_skater_01")
                        RequestModel(pModel)
                        while not HasModelLoaded(pModel) do Wait(0) end
                        CreatePed(4, pModel, coords.x, coords.y, coords.z, 0.0, true, true)
                    elseif Ghost.State.magicBullet and DoesEntityExist(entity) then
                        ApplyDamageToEndpoint(coords.x, coords.y, coords.z, 500.0, entity)
                    end
                end
            end
        end
    end
end)

-- Raycast Helper
function Ghost.GetRaycastTarget()
    local camCoords = GetGameplayCamCoord()
    local camRot = GetGameplayCamRot(2)
    local forwardVector = RotationToDirection(camRot)
    local targetCoords = camCoords + (forwardVector * 1000.0)

    local ray = StartShapeTestRay(camCoords.x, camCoords.y, camCoords.z, targetCoords.x, targetCoords.y, targetCoords.z, -1, PlayerPedId(), 0)
    local _, hit, endCoords, _, entityHit = GetShapeTestResult(ray)
    return hit, endCoords, entityHit
end

function RotationToDirection(rotation)
    local z = math.rad(rotation.z)
    local x = math.rad(rotation.x)
    local num = math.abs(math.cos(x))
    return vector3(-math.sin(z) * num, math.cos(z) * num, math.sin(x))
end

function RechargeWeapon(ped)
    local weapon = GetSelectedPedWeapon(ped)
    MakePedReload(ped)
end
