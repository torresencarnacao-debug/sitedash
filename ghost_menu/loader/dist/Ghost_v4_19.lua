-- ============================================================
--  Ghost Menu v4.19 - NativesOnly Edition
--  Replacement for Susano-based rendering
--  Uses only FiveM native functions (DrawRect, DrawText, etc.)
--  Injected via ghost_payload.dll hook
-- ============================================================

local Ghost = {}

-- ─── Config ──────────────────────────────────────────────────
Ghost.version    = "4.19"
Ghost.openKey    = 0xC1  -- F12 (VK_F12 = 0x7B, but FiveM uses control index)
Ghost.isOpen     = false
Ghost.currentCat = 1
Ghost.currentOpt = 1
Ghost.scrollOff  = 0
Ghost.toggles    = {}
Ghost.lastKey    = 0

-- ─── Colors (R, G, B, A) ─────────────────────────────────────
local C = {
    bg        = {10,  12,  20,  220},
    surface   = {20,  22,  38,  240},
    accent    = {220, 40,  100, 255},
    accent2   = {140, 70,  200, 255},
    text      = {240, 245, 255, 255},
    textDim   = {130, 145, 170, 200},
    selected  = {220, 40,  100, 180},
    togOn     = {40,  200, 120, 255},
    togOff    = {80,  85,  100, 255},
    header    = {15,  17,  30,  255},
    black     = {0,   0,   0,   180},
}

-- ─── Layout ──────────────────────────────────────────────────
local UI = {
    x      = 0.02,   -- left position (normalized 0-1)
    y      = 0.05,
    catW   = 0.10,   -- category panel width
    optW   = 0.18,   -- options panel width
    h      = 0.85,
    rowH   = 0.028,
    maxVis = 22,     -- max visible options
    titleH = 0.045,
}

-- ─── Menu Categories & Options ───────────────────────────────
Ghost.menu = {
    {
        name = "⚡ Self",
        icon = "self",
        options = {
            {name="God Mode",          type="toggle", key="godmode",     action=function(v) SetEntityInvincible(PlayerPedId(), v) end},
            {name="Noclip",            type="toggle", key="noclip",      action=function(v) Ghost.SetNoclip(v) end},
            {name="Infinite Stamina",  type="toggle", key="stamina",     action=function(v) Ghost.InfStamina(v) end},
            {name="Super Jump",        type="toggle", key="superjump",   action=function(v) Ghost.SuperJump(v) end},
            {name="Super Speed",       type="toggle", key="superspeed",  action=function(v) Ghost.SuperSpeed(v) end},
            {name="Invisible",         type="toggle", key="invis",       action=function(v) SetEntityVisible(PlayerPedId(), not v, false) end},
            {name="Freeze Self",       type="toggle", key="freeze",      action=function(v) FreezeEntityPosition(PlayerPedId(), v) end},
            {name="No Ragdoll",        type="toggle", key="ragdoll",     action=function(v) SetPedCanRagdoll(PlayerPedId(), not v) end},
            {name="Heal 100%",         type="action",                    action=function() SetEntityHealth(PlayerPedId(), 200) end},
            {name="Armor 100%",        type="action",                    action=function() SetPedArmour(PlayerPedId(), 100) end},
            {name="Teleport Waypoint", type="action",                    action=function() Ghost.TeleportToWaypoint() end},
            {name="Clean Player",      type="action",                    action=function() Ghost.CleanPlayer() end},
            {name="Suicide",           type="action",                    action=function() SetEntityHealth(PlayerPedId(), 0) end},
        }
    },
    {
        name = "🚗 Véhicule",
        icon = "vehicle",
        options = {
            {name="God Mode Véhicule", type="toggle", key="vehgod",   action=function(v) Ghost.VehGod(v) end},
            {name="Boost x2",          type="toggle", key="boost",    action=function(v) Ghost.VehBoost(v) end},
            {name="Invisibilité Véh.", type="toggle", key="vehinvis", action=function(v) Ghost.VehInvis(v) end},
            {name="No Gravité",        type="toggle", key="nograv",   action=function(v) Ghost.NoGravity(v) end},
            {name="Réparer Véhicule",  type="action",                 action=function() Ghost.RepairVeh() end},
            {name="Nettoyer Véhicule", type="action",                 action=function() WashDecalsFromVehicle(Ghost.GetVeh(), 1.0) end},
            {name="Plein d'essence",   type="action",                 action=function() SetVehicleFuelLevel(Ghost.GetVeh(), 100.0) end},
            {name="Véh. Personnel",    type="action",                 action=function() SetVehicleAsNoLongerNeeded(Ghost.GetVeh()) end},
            {name="Spawn: Zentorno",   type="action",                 action=function() Ghost.SpawnVehicle("zentorno") end},
            {name="Spawn: Adder",      type="action",                 action=function() Ghost.SpawnVehicle("adder") end},
            {name="Spawn: T20",        type="action",                 action=function() Ghost.SpawnVehicle("t20") end},
            {name="Spawn: Oppressor2", type="action",                 action=function() Ghost.SpawnVehicle("oppressor2") end},
            {name="Spawn: Lazer",      type="action",                 action=function() Ghost.SpawnVehicle("lazer") end},
            {name="Spawn: Hydra",      type="action",                 action=function() Ghost.SpawnVehicle("hydra") end},
            {name="Ejecter Conducteur",type="action",                 action=function() TaskLeaveVehicle(PlayerPedId(), Ghost.GetVeh(), 0) end},
        }
    },
    {
        name = "🔫 Combat",
        icon = "combat",
        options = {
            {name="Aimbot",            type="toggle", key="aimbot",   action=function(v) Ghost.toggles.aimbot=v end},
            {name="No Recoil",         type="toggle", key="norecoil", action=function(v) Ghost.NoRecoil(v) end},
            {name="Rapid Fire",        type="toggle", key="rapidfire",action=function(v) Ghost.RapidFire(v) end},
            {name="Super Bullets",     type="toggle", key="superbull",action=function(v) Ghost.toggles.superbullets=v end},
            {name="Explosive Bullets", type="toggle", key="expbull",  action=function(v) Ghost.toggles.expbullets=v end},
            {name="Fire Bullets",      type="toggle", key="firebull", action=function(v) Ghost.toggles.firebullets=v end},
            {name="Inf. Ammo",         type="toggle", key="infammo",  action=function(v) SetPedInfiniteAmmo(PlayerPedId(), v, GetSelectedPedWeapon(PlayerPedId())) end},
            {name="All Weapons",       type="action",                 action=function() Ghost.GiveAllWeapons() end},
            {name="Remove Weapons",    type="action",                 action=function() RemoveAllPedWeapons(PlayerPedId(), true) end},
            {name="Explode Crosshair", type="action",                 action=function() Ghost.ExplodeAtCrosshair() end},
        }
    },
    {
        name = "👥 Joueurs",
        icon = "players",
        options = {
            {name="Teleport → Joueur",  type="action", action=function() Ghost.TeleportToPlayer() end},
            {name="Amener Joueur",      type="action", action=function() Ghost.BringPlayer() end},
            {name="Exploser Joueur",    type="action", action=function() Ghost.ExplodePlayer() end},
            {name="Kick (Crash)",       type="action", action=function() Ghost.CrashPlayer() end},
            {name="Cloner Skin",        type="action", action=function() Ghost.CloneSkin() end},
            {name="Spectate",           type="toggle", key="spectate",action=function(v) Ghost.Spectate(v) end},
            {name="Freeze Joueur",      type="action", action=function() Ghost.FreezePlayer() end},
            {name="Suivre Joueur",      type="toggle", key="follow",  action=function(v) Ghost.toggles.follow=v end},
        }
    },
    {
        name = "👁 Visuels",
        icon = "visuals",
        options = {
            {name="ESP Joueurs",       type="toggle", key="esp",      action=function(v) Ghost.toggles.esp=v end},
            {name="ESP Noms",          type="toggle", key="espnames", action=function(v) Ghost.toggles.espnames=v end},
            {name="ESP Santé",         type="toggle", key="esphp",   action=function(v) Ghost.toggles.esphp=v end},
            {name="Freecam",           type="toggle", key="freecam", action=function(v) Ghost.SetFreecam(v) end},
            {name="Crosshair",         type="toggle", key="xhair",   action=function(v) Ghost.toggles.crosshair=v end},
            {name="Radar Zoom",        type="toggle", key="radar",   action=function(v) Ghost.ZoomRadar(v) end},
            {name="Clear Weather",     type="action",                 action=function() SetWeatherTypePersist("CLEAR"); SetWeatherTypeNow("CLEAR") end},
            {name="Night Vision",      type="toggle", key="nvg",     action=function(v) SetNightvision(v) end},
            {name="Thermal Vision",    type="toggle", key="thermal", action=function(v) SetSeethrough(v) end},
            {name="Remove Peds",       type="action",                 action=function() Ghost.RemovePeds() end},
            {name="Remove Vehicles",   type="action",                 action=function() Ghost.RemoveVehicles() end},
        }
    },
    {
        name = "🌍 Monde",
        icon = "world",
        options = {
            {name="Clear Weather",      type="action", action=function() SetWeatherTypePersist("CLEAR") end},
            {name="Thunder Storm",      type="action", action=function() SetWeatherTypePersist("THUNDER") end},
            {name="Blizzard",           type="action", action=function() SetWeatherTypePersist("BLIZZARD") end},
            {name="Temps: 12:00",       type="action", action=function() NetworkOverrideClockTime(12,0,0) end},
            {name="Temps: 00:00",       type="action", action=function() NetworkOverrideClockTime(0,0,0) end},
            {name="Supprimer Voitures", type="action", action=function() Ghost.RemoveVehicles() end},
            {name="Supprimer Peds",     type="action", action=function() Ghost.RemovePeds() end},
            {name="Spawn Explosions",   type="action", action=function() Ghost.SpawnExplosions() end},
            {name="No Wanted",          type="toggle", key="nowanted", action=function(v) if v then ClearPlayerWantedLevel(PlayerId()) end end},
            {name="Max Wanted",         type="action", action=function() SetPlayerWantedLevel(PlayerId(),5,false) end},
        }
    },
    {
        name = "⚙ Misc",
        icon = "misc",
        options = {
            {name="Menu: Fermer",       type="action", action=function() Ghost.isOpen=false end},
            {name="Notifications Off",  type="toggle", key="nonotif", action=function(v) Ghost.toggles.nonotif=v end},
            {name="Rage Hack Mode",     type="toggle", key="ragehack",action=function(v) Ghost.RageMode(v) end},
            {name="Anti-AFK",           type="toggle", key="antiafk", action=function(v) Ghost.AntiAFK(v) end},
            {name="Sauvegarder Pos.",   type="action", action=function() Ghost.SavePos() end},
            {name="Restaurer Pos.",     type="action", action=function() Ghost.RestorePos() end},
            {name="Screenshot",         type="action", action=function() ExportedFunction("screenshot-basic","requestScreenshotUpload","https://paste.ee/api",function() end) end},
            {name="Version: "..Ghost.version, type="info"},
        }
    },
}

-- ─── Draw Helpers ─────────────────────────────────────────────
local function DrawRect2(x,y,w,h,c)
    DrawRect(x+w/2, y+h/2, w, h, c[1],c[2],c[3],c[4])
end
local function DrawText2(txt,x,y,scale,c,center)
    SetTextFont(4)
    SetTextScale(0,scale)
    SetTextColour(c[1],c[2],c[3],c[4])
    SetTextDropshadow(0,0,0,0,255)
    if center then SetTextCentre(true) end
    SetTextEntry("STRING")
    AddTextComponentString(tostring(txt))
    DrawText(x,y)
    SetTextCentre(false)
end

-- ─── Menu Rendering ───────────────────────────────────────────
function Ghost.Render()
    if not Ghost.isOpen then return end

    local x,y,cw,ow,h = UI.x, UI.y, UI.catW, UI.optW, UI.h
    local rh = UI.rowH

    -- Shadow
    DrawRect2(x-0.003, y-0.003, cw+ow+0.006, h+0.006, {0,0,0,120})

    -- Category panel background
    DrawRect2(x, y, cw, h, C.bg)

    -- Options panel background
    DrawRect2(x+cw, y, ow, h, C.surface)

    -- Header bar
    DrawRect2(x, y, cw+ow, UI.titleH, C.accent)

    -- Title
    DrawText2("👻 GHOST", x+(cw+ow)/2, y+0.008, 0.45, C.text, true)
    DrawText2("v"..Ghost.version, x+cw+ow-0.005, y+0.013, 0.27, C.textDim, false)

    -- Accent line under header
    DrawRect2(x, y+UI.titleH, cw+ow, 0.002, C.accent2)

    -- Draw categories
    for i,cat in ipairs(Ghost.menu) do
        local cy = y + UI.titleH + (i-1)*rh + 0.004
        if cy > y+h-rh then break end

        if i == Ghost.currentCat then
            DrawRect2(x, cy-0.002, cw, rh, C.selected)
            DrawRect2(x, cy-0.002, 0.003, rh, C.accent)
        end

        local tc = (i == Ghost.currentCat) and C.text or C.textDim
        DrawText2(cat.name, x+0.008, cy+0.004, 0.28, tc, false)
    end

    -- Draw options
    local cat     = Ghost.menu[Ghost.currentCat]
    local opts    = cat.options
    local vis     = math.min(UI.maxVis, #opts)
    local scroll  = Ghost.scrollOff

    for i = 1, vis do
        local idx = i + scroll
        if idx > #opts then break end
        local opt = opts[idx]
        local oy  = y + UI.titleH + (i-1)*rh + 0.004
        local ox  = x + cw + 0.005

        -- Selected highlight
        if idx == Ghost.currentOpt then
            DrawRect2(x+cw, oy-0.002, ow, rh, {220,40,100,60})
            DrawRect2(x+cw, oy-0.002, 0.003, rh, C.accent)
        end

        local tc = (idx == Ghost.currentOpt) and C.text or C.textDim

        -- Option name
        DrawText2(opt.name, ox, oy+0.004, 0.27, tc, false)

        -- Toggle indicator
        if opt.type == "toggle" then
            local on = Ghost.toggles[opt.key or ""]
            local tc2 = on and C.togOn or C.togOff
            local label = on and "ON" or "OFF"
            DrawRect2(x+cw+ow-0.042, oy, 0.038, rh-0.004, on and {40,200,120,60} or {80,85,100,40})
            DrawText2(label, x+cw+ow-0.023, oy+0.004, 0.27, tc2, true)
        elseif opt.type == "action" then
            DrawText2("▶", x+cw+ow-0.012, oy+0.004, 0.27, C.accent, false)
        end
    end

    -- Scroll indicator
    if #opts > UI.maxVis then
        local bar_h = (UI.maxVis / #opts) * (h - UI.titleH)
        local bar_y = y + UI.titleH + (scroll / #opts) * (h - UI.titleH)
        DrawRect2(x+cw+ow-0.005, y+UI.titleH, 0.004, h-UI.titleH, {30,32,50,200})
        DrawRect2(x+cw+ow-0.005, bar_y, 0.004, bar_h, C.accent2)
    end

    -- Footer hint
    DrawRect2(x, y+h-0.025, cw+ow, 0.025, C.header)
    DrawText2("↑↓ Nav  |  ← Catég  |  Entrée Sélect  |  F12 Fermer", x+(cw+ow)/2, y+h-0.018, 0.22, C.textDim, true)

    -- Crosshair
    if Ghost.toggles.crosshair then
        DrawRect2(0.498, 0.498, 0.004, 0.001, C.accent)
        DrawRect2(0.498, 0.498, 0.001, 0.004, C.accent)
    end

    -- ESP
    if Ghost.toggles.esp then Ghost.RenderESP() end
end

-- ─── ESP Renderer ─────────────────────────────────────────────
function Ghost.RenderESP()
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            local ped = GetPlayerPed(pid)
            if DoesEntityExist(ped) then
                local ox,oy,oz = table.unpack(GetEntityCoords(ped))
                local sx,sy = 0,0
                local res,bx,by = GetScreenCoordFromWorldCoord(ox,oy,oz+1.0)
                if res then
                    -- Box ESP
                    local dist = #(GetEntityCoords(PlayerPedId())-vector3(ox,oy,oz))
                    local boxW = math.max(0.005, 0.12/(dist*0.15))
                    local boxH = boxW*2.8
                    local r,g,b = Ghost.HealthColor(GetEntityHealth(ped))
                    DrawRect2(bx-boxW/2, by-boxH/2, boxW, 0.001, {r,g,b,220})
                    DrawRect2(bx-boxW/2, by+boxH/2, boxW, 0.001, {r,g,b,220})
                    DrawRect2(bx-boxW/2, by-boxH/2, 0.001, boxH, {r,g,b,220})
                    DrawRect2(bx+boxW/2, by-boxH/2, 0.001, boxH, {r,g,b,220})
                    -- Name
                    if Ghost.toggles.espnames then
                        DrawText2(GetPlayerName(pid), bx, by-boxH/2-0.022, 0.28, {r,g,b,255}, true)
                    end
                    -- HP
                    if Ghost.toggles.esphp then
                        local hp = math.floor((GetEntityHealth(ped)-100)/100*100)
                        DrawText2(hp.."%", bx, by+boxH/2+0.005, 0.25, {r,g,b,255}, true)
                    end
                end
            end
        end
    end
end

function Ghost.HealthColor(hp)
    local pct = math.max(0, math.min(1, (hp-100)/100))
    return math.floor(255*(1-pct)), math.floor(255*pct), 60
end

-- ─── Aimbot ───────────────────────────────────────────────────
function Ghost.RunAimbot()
    if not Ghost.toggles.aimbot then return end
    local myPed = PlayerPedId()
    local best,bestDist = nil, 9999
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            local ped = GetPlayerPed(pid)
            if DoesEntityExist(ped) and IsEntityVisible(ped) and GetEntityHealth(ped)>0 then
                local pos = GetEntityCoords(ped)
                local d   = #(GetEntityCoords(myPed)-pos)
                if d < 80 and d < bestDist then
                    bestDist=d; best=ped
                end
            end
        end
    end
    if best then
        local pos = GetPedBoneCoords(best,12844,0,0,0)
        LockOnTargetPed(myPed, best)
        SetPedCurrentWeaponVisible(myPed, true, true, true, true)
    end
end

-- ─── Noclip ───────────────────────────────────────────────────
local ncSpeed = 1.0
function Ghost.SetNoclip(on)
    Ghost.toggles.noclip = on
    local ped = PlayerPedId()
    SetEntityCollision(ped, not on, not on)
    FreezeEntityPosition(ped, false)
end

function Ghost.RunNoclip()
    if not Ghost.toggles.noclip then return end
    local ped = PlayerPedId()
    local speed = ncSpeed * (IsControlPressed(0,21) and 3.0 or 1.0) -- sprint modifier
    SetEntityCollision(ped, false, false)
    SetEntityHasGravity(ped, false)
    local cam  = GetGameplayCamRot(2)
    local fwd  = vector3(
        -math.sin(math.rad(cam.z))*math.cos(math.rad(cam.x)),
         math.cos(math.rad(cam.z))*math.cos(math.rad(cam.x)),
         math.sin(math.rad(cam.x))
    )
    local vel = vector3(0,0,0)
    if IsControlPressed(0,32) then vel=vel+fwd*speed end   -- W
    if IsControlPressed(0,33) then vel=vel-fwd*speed end   -- S
    if IsControlPressed(0,34) then vel=vel+vector3(-fwd.y,fwd.x,0)*speed end -- A
    if IsControlPressed(0,35) then vel=vel-vector3(-fwd.y,fwd.x,0)*speed end -- D
    if IsControlPressed(0,44) then vel=vel+vector3(0,0,1)*speed end -- Q up
    if IsControlPressed(0,311) then vel=vel-vector3(0,0,1)*speed end -- Z down
    SetEntityVelocity(ped, vel.x, vel.y, vel.z)
    TaskGoStraightToCoord(ped,0,0,0,0,0) -- suppress anim
    ClearPedTasks(ped)
end

-- ─── Misc Toggles ─────────────────────────────────────────────
function Ghost.InfStamina(on)
    if on then
        CreateThread(function()
            while Ghost.toggles.stamina do
                ResetPlayerStamina(PlayerId())
                Wait(500)
            end
        end)
    end
end

function Ghost.SuperJump(on)
    Ghost.toggles.superjump = on
end

function Ghost.SuperSpeed(on)
    Ghost.toggles.superspeed = on
end

function Ghost.NoRecoil(on)
    Ghost.toggles.norecoil = on
end

function Ghost.RapidFire(on)
    Ghost.toggles.rapidfire = on
end

function Ghost.VehGod(on)
    local veh = Ghost.GetVeh()
    if veh and veh ~= 0 then
        SetVehicleCanBeVisiblyDamaged(veh, not on)
        SetVehicleCanEngineDegrade(veh, not on)
        SetEntityInvincible(veh, on)
    end
end

function Ghost.VehBoost(on) Ghost.toggles.boost = on end
function Ghost.VehInvis(on)
    local veh = Ghost.GetVeh()
    if veh and veh ~= 0 then SetEntityVisible(veh, not on, false) end
end
function Ghost.NoGravity(on)
    local veh = Ghost.GetVeh()
    if veh and veh ~= 0 then SetVehicleGravity(veh, not on) end
end

function Ghost.AntiAFK(on)
    if on then
        CreateThread(function()
            while Ghost.toggles.antiafk do
                NetworkUpdatePlayerLatency(PlayerId())
                Wait(30000)
            end
        end)
    end
end

function Ghost.RageMode(on)
    Ghost.toggles.godmode     = on
    Ghost.toggles.aimbot      = on
    Ghost.toggles.expbullets  = on
    Ghost.toggles.infammo     = on
    SetEntityInvincible(PlayerPedId(), on)
    SetPedInfiniteAmmo(PlayerPedId(), on, GetSelectedPedWeapon(PlayerPedId()))
end

function Ghost.ZoomRadar(on)
    SetBigmapActive(on, false)
end

function Ghost.SetFreecam(on)
    Ghost.toggles.freecam = on
end

-- ─── Actions ──────────────────────────────────────────────────
function Ghost.GetVeh()
    return GetVehiclePedIsIn(PlayerPedId(), false)
end

function Ghost.RepairVeh()
    local veh = Ghost.GetVeh()
    if veh and veh ~= 0 then
        SetVehicleFixed(veh)
        SetVehicleDeformationFixed(veh)
        SetVehicleEngineOn(veh, true, true, false)
    end
end

function Ghost.TeleportToWaypoint()
    local blip = GetFirstBlipInfoId(8)
    if DoesBlipExist(blip) then
        local coords = GetBlipCoords(blip)
        local gz = 0.0
        local found,z = GetGroundZFor_3dCoord(coords.x, coords.y, 1000.0, false)
        if found then gz = z end
        SetEntityCoords(PlayerPedId(), coords.x, coords.y, gz+1.0, false, false, false, true)
    end
end

function Ghost.CleanPlayer()
    local ped = PlayerPedId()
    ClearPedBloodDamage(ped)
    ClearPedDecorations(ped)
    ResetPedVisibleDamage(ped)
end

function Ghost.GiveAllWeapons()
    local ped = PlayerPedId()
    local weapons = {
        0x1B06D571,0x5EF9FEC4,0x22D8FE39,0xF9E31D67,0x78A97CD0,
        0x99AEEB3B,0x3B57E68B,0x60EC506F,0x2BE6766B,0xA2719263,
        0x13532244,0x2D537444,0x1D073A89,0x317FBE8D,0x7846A318,
        0x04D6C8B8,0xCFCA3996,0xDFE37640,0x687652CE,0x624FE830,
        0xDB1AA450,0x394F415C,0xDD5DF8D9,0x57A89D2,0xA8DBDB4A,
    }
    for _,w in ipairs(weapons) do
        GiveWeaponToPed(ped, w, 9999, false, false)
    end
end

function Ghost.ExplodeAtCrosshair()
    local hit,coords,surf,ent = GetShapeTestResult(StartShapeTestRay(
        GetGameplayCamCoord(), GetOffsetFromEntityInWorldCoords(PlayerPedId(),0,50,0),
        -1, PlayerPedId(), 0))
    if hit then
        AddExplosion(coords.x, coords.y, coords.z, 2, 100.0, true, false, 0.0)
    end
end

function Ghost.SpawnVehicle(model)
    local hash = GetHashKey(model)
    RequestModel(hash)
    local t = 0
    while not HasModelLoaded(hash) and t < 100 do Wait(50); t=t+1 end
    local pos = GetEntityCoords(PlayerPedId())
    local veh = CreateVehicle(hash, pos.x, pos.y, pos.z+1, GetEntityHeading(PlayerPedId()), true, false)
    SetPedIntoVehicle(PlayerPedId(), veh, -1)
    SetModelAsNoLongerNeeded(hash)
end

function Ghost.TeleportToPlayer()
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            local pos = GetEntityCoords(GetPlayerPed(pid))
            SetEntityCoords(PlayerPedId(), pos.x+1, pos.y, pos.z+1, false, false, false, true)
            break
        end
    end
end

function Ghost.BringPlayer()
    local myPos = GetEntityCoords(PlayerPedId())
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            local ped = GetPlayerPed(pid)
            SetEntityCoords(ped, myPos.x+2, myPos.y, myPos.z+1, false, false, false, true)
            break
        end
    end
end

function Ghost.ExplodePlayer()
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            local pos = GetEntityCoords(GetPlayerPed(pid))
            AddExplosion(pos.x,pos.y,pos.z,2,100.0,true,false,0.0)
            break
        end
    end
end

function Ghost.CrashPlayer() end -- Placeholder

function Ghost.CloneSkin()
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            -- Clone model
            local model = GetEntityModel(GetPlayerPed(pid))
            RequestModel(model)
            while not HasModelLoaded(model) do Wait(50) end
            SetPlayerModel(PlayerId(), model)
            break
        end
    end
end

function Ghost.Spectate(on)
    Ghost.toggles.spectate = on
    if on then
        for _,pid in ipairs(GetActivePlayers()) do
            if pid ~= PlayerId() then
                NetworkSetInSpectatorMode(true, GetPlayerPed(pid))
                return
            end
        end
    else
        NetworkSetInSpectatorMode(false, 0)
    end
end

function Ghost.FreezePlayer()
    for _,pid in ipairs(GetActivePlayers()) do
        if pid ~= PlayerId() then
            FreezeEntityPosition(GetPlayerPed(pid), true)
            break
        end
    end
end

function Ghost.RemovePeds()
    local peds = GetGamePool('CPed')
    for _,ped in ipairs(peds) do
        if not IsPedAPlayer(ped) then
            DeleteEntity(ped)
        end
    end
end

function Ghost.RemoveVehicles()
    local vehs = GetGamePool('CVehicle')
    for _,veh in ipairs(vehs) do
        if GetPedInVehicleSeat(veh,-1) ~= PlayerPedId() then
            DeleteEntity(veh)
        end
    end
end

function Ghost.SpawnExplosions()
    local pos = GetEntityCoords(PlayerPedId())
    for i=1,5 do
        local ox = pos.x + math.random(-15,15)
        local oy = pos.y + math.random(-15,15)
        AddExplosion(ox,oy,pos.z,2,100.0,true,false,0.0)
    end
end

local g_savedPos = nil
function Ghost.SavePos()
    g_savedPos = GetEntityCoords(PlayerPedId())
end
function Ghost.RestorePos()
    if g_savedPos then
        SetEntityCoords(PlayerPedId(), g_savedPos.x, g_savedPos.y, g_savedPos.z+1, false,false,false,true)
    end
end

-- ─── Key Input ────────────────────────────────────────────────
local KEY_F12   = 0xC1  -- F12
local KEY_UP    = 0xC8  -- Arrow Up
local KEY_DOWN  = 0xD0  -- Arrow Down
local KEY_LEFT  = 0xCB  -- Arrow Left
local KEY_RIGHT = 0xCD  -- Arrow Right (unused but here for reference)
local KEY_ENTER = 0x1C  -- Enter
local KEY_BACK  = 0x0E  -- Backspace

local keyDelay  = 0
local function IsKeyJustPressed(vk)
    return IsDisabledControlJustPressed(0,vk)
end

function Ghost.HandleInput()
    -- F12 toggle
    if IsKeyJustPressed(200) then -- FiveM control 200 = F12 area
        Ghost.isOpen = not Ghost.isOpen
        return
    end

    -- Keyboard toggle via GetAsyncKeyState equivalent
    if GetFrameCount() % 2 == 0 then
        if IsKeyDown(0x7B) then -- VK_F12
            Ghost.isOpen = not Ghost.isOpen
            Wait(200)
        end
    end

    if not Ghost.isOpen then return end

    local t = GetGameTimer()
    if t - keyDelay < 130 then return end

    local changed = false

    -- Up/Down in options
    if IsControlPressed(0, 188) or IsKeyDown(0x26) then -- FiveM Up / VK_UP
        Ghost.currentOpt = Ghost.currentOpt - 1
        if Ghost.currentOpt < 1 then Ghost.currentOpt = #Ghost.menu[Ghost.currentCat].options end
        Ghost.scrollOff = math.max(0, Ghost.currentOpt - UI.maxVis)
        changed = true
    elseif IsControlPressed(0, 187) or IsKeyDown(0x28) then -- FiveM Down / VK_DOWN
        Ghost.currentOpt = Ghost.currentOpt + 1
        if Ghost.currentOpt > #Ghost.menu[Ghost.currentCat].options then Ghost.currentOpt = 1 end
        Ghost.scrollOff = math.max(0, Ghost.currentOpt - UI.maxVis)
        changed = true

    -- Left: switch category
    elseif IsControlPressed(0, 189) or IsKeyDown(0x25) then -- VK_LEFT
        Ghost.currentCat = Ghost.currentCat - 1
        if Ghost.currentCat < 1 then Ghost.currentCat = #Ghost.menu end
        Ghost.currentOpt = 1; Ghost.scrollOff = 0
        changed = true

    -- Right: switch category
    elseif IsControlPressed(0, 190) or IsKeyDown(0x27) then -- VK_RIGHT
        Ghost.currentCat = Ghost.currentCat + 1
        if Ghost.currentCat > #Ghost.menu then Ghost.currentCat = 1 end
        Ghost.currentOpt = 1; Ghost.scrollOff = 0
        changed = true

    -- Enter: select option
    elseif IsControlPressed(0, 201) or IsKeyDown(0x0D) then -- Enter
        local opt = Ghost.menu[Ghost.currentCat].options[Ghost.currentOpt]
        if opt then
            if opt.type == "toggle" then
                Ghost.toggles[opt.key] = not Ghost.toggles[opt.key]
                if opt.action then opt.action(Ghost.toggles[opt.key]) end
            elseif opt.type == "action" then
                if opt.action then opt.action() end
            end
        end
        changed = true
    end

    if changed then keyDelay = t end
end

-- ─── Per-frame update ─────────────────────────────────────────
function Ghost.Tick()
    -- Noclip
    Ghost.RunNoclip()

    -- Super jump
    if Ghost.toggles.superjump and IsControlJustPressed(0, 22) then
        local ped = PlayerPedId()
        SetEntityVelocity(ped, 0, 0, 10.0)
    end

    -- Super speed (on foot)
    if Ghost.toggles.superspeed and not IsPedInAnyVehicle(PlayerPedId(), false) then
        SetEntityMaxSpeed(PlayerPedId(), 30.0)
    end

    -- Vehicle boost
    if Ghost.toggles.boost then
        local veh = Ghost.GetVeh()
        if veh and veh ~= 0 then
            SetVehicleEngineOn(veh, true, true, false)
            ModifyVehicleTopSpeed(veh, 200.0)
        end
    end

    -- No recoil
    if Ghost.toggles.norecoil then
        SetPlayerWeaponDamageMod(PlayerId(), 1.2)
        SetPlayerMeleeWeaponDamageMod(PlayerId(), 1.0)
    end

    -- Explosive bullets
    if Ghost.toggles.expbullets then
        SetExplosiveAmmoThisFrame(PlayerId())
    end

    -- Fire bullets
    if Ghost.toggles.firebullets then
        SetFireAmmoThisFrame(PlayerId())
    end

    -- Super bullets
    if Ghost.toggles.superbullets then
        SetExplosiveAmmoThisFrame(PlayerId())
        SetSuperJumpThisFrame(PlayerId())
    end

    -- No wanted
    if Ghost.toggles.nowanted then
        ClearPlayerWantedLevel(PlayerId())
    end

    -- Aimbot
    Ghost.RunAimbot()

    -- Anti-AFK
    -- (handled in thread above)
end

-- ─── Main Loop ────────────────────────────────────────────────
CreateThread(function()
    Wait(1000) -- small startup delay
    print("[Ghost v4.19] NativesOnly menu loaded!")

    while true do
        Ghost.HandleInput()
        Ghost.Render()
        Ghost.Tick()
        Wait(0)
    end
end)

-- ─── Key listener (separate thread) ──────────────────────────
CreateThread(function()
    while true do
        Wait(100)
        -- F12 via IsKeyDown (VK_F12 = 0x7B)
        if IsKeyDown and IsKeyDown(0x7B) then
            Ghost.isOpen = not Ghost.isOpen
            Wait(300)
        end
    end
end)

print("[Ghost v4.19] Menu initialisé. Appuyez sur F12 pour ouvrir.")
