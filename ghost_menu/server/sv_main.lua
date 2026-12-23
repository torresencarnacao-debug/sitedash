-- Ghost Menu - Server Script
local QBCore, ESX = nil, nil

CreateThread(function()
    if GetResourceState('qb-core') == 'started' then
        QBCore = exports['qb-core']:GetCoreObject()
    elseif GetResourceState('es_extended') == 'started' then
        ESX = exports['es_extended']:getSharedObject()
    end
end)

-- Server sync events for mass actions or network events
RegisterNetEvent('ghost:server:triggerMassKill', function()
    local src = source
    TriggerClientEvent('ghost:client:applyMassKill', -1, src)
end)

RegisterNetEvent('ghost:server:triggerMassLaunch', function()
    local src = source
    TriggerClientEvent('ghost:client:applyMassLaunch', -1, src)
end)

RegisterNetEvent('ghost:server:trollPlayer', function(targetId, trollType, data)
    TriggerClientEvent('ghost:client:onTrollReceived', targetId, trollType, data, source)
end)

RegisterNetEvent('ghost:server:spawnVehicleServer', function(modelName)
    local src = source
    local ped = GetPlayerPed(src)
    local coords = GetEntityCoords(ped)
    local heading = GetEntityHeading(ped)
    
    local veh = CreateVehicle(GetHashKey(modelName), coords.x, coords.y, coords.z, heading, true, true)
    while not DoesEntityExist(veh) do Wait(10) end
    TaskWarpPedIntoVehicle(ped, veh, -1)
end)
