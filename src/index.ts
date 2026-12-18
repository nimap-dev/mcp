#!/usr/bin/env node
import { createRequire } from 'node:module'
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createApiClient } from './api/client.ts'
import { loadConfig } from './config.ts'
import { registerBuildingTools } from './tools/buildings.ts'
import { registerDeviceModelTools } from './tools/device-models.ts'
import { registerDeviceTools } from './tools/devices.ts'
import { registerFloorTools } from './tools/floors.ts'
import { registerLocationTools } from './tools/locations.ts'
import { registerManufacturerTools } from './tools/manufacturers.ts'
import { registerRoomTools } from './tools/rooms.ts'
import { registerSearchTools } from './tools/search.ts'
import { registerTagTools } from './tools/tags.ts'

const { version }: { version: string } = createRequire(import.meta.url)(
  '../package.json',
)
const config = loadConfig()
const api = createApiClient(config.server, config.apiKey)

serveStdio(
  () => {
    const server = new McpServer(
      { name: 'nimap', version },
      { capabilities: { tools: {} } },
    )
    registerSearchTools(server, api, config)
    registerDeviceTools(server, api, config)
    registerDeviceModelTools(server, api, config)
    registerManufacturerTools(server, api, config)
    registerTagTools(server, api, config)
    registerLocationTools(server, api, config)
    registerBuildingTools(server, api, config)
    registerFloorTools(server, api, config)
    registerRoomTools(server, api, config)
    return server
  },
  { onerror: (error) => console.error(error) },
)
