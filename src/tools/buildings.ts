import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { ApiClient } from '../api/client.ts'
import type { Config } from '../config.ts'
import {
  addressSchema,
  clearSchema,
  GEOMETRY_NOTE,
  HIDDEN_NOTE,
  idSchema,
  mergeChanges,
  nameSchema,
  statusEnum,
  statusSchema,
  textSchema,
  toolResult,
  UPDATE_NOTE,
} from './result.ts'

export function registerBuildingTools(
  server: McpServer,
  api: ApiClient,
  { blacklist, allowWrite }: Config,
) {
  server.registerTool(
    'list_buildings',
    {
      title: 'List buildings',
      description: `Lists buildings with their address, location, representative point and how many floors and placed devices they have. Use get_building for the footprint. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        status: statusSchema,
        locationId: z
          .string()
          .optional()
          .describe('Only buildings in this location.'),
      }),
      annotations: { readOnlyHint: true },
    },
    (query) =>
      toolResult(
        blacklist,
        'building',
        () => api.GET('/api/buildings', { params: { query } }),
        ['footprint'],
      ),
  )

  server.registerTool(
    'get_building',
    {
      title: 'Get building',
      description: `Returns one building by its id, with its footprint as GeoJSON in [longitude, latitude]. Use list_floors for its floors. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'building', () =>
        api.GET('/api/buildings/{id}', { params: { path: { id } } }),
      ),
  )

  if (!allowWrite) return

  const fields = {
    locationId: idSchema
      .optional()
      .describe('The location the building stands in.'),
    address: addressSchema.optional(),
    notes: textSchema.optional(),
  }

  server.registerTool(
    'update_building',
    {
      title: 'Update building',
      description: `Changes a building by its id; its footprint stays as it is. ${UPDATE_NOTE} New buildings are created by drawing them in nimap. ${GEOMETRY_NOTE} Use update_building_status to change its status. Returns the updated building. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        id: idSchema,
        name: nameSchema.optional(),
        ...fields,
        clear: clearSchema(fields),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, clear, ...changes }) =>
      toolResult(blacklist, 'building', async () => {
        const current = await api.GET('/api/buildings/{id}', {
          params: { path: { id } },
        })
        if (!current.data) return current
        const { name, locationId, address, notes, footprint } = current.data
        return api.PUT('/api/buildings/{id}', {
          params: { path: { id } },
          body: mergeChanges(
            { name, locationId, address, notes, footprint },
            changes,
            clear,
          ),
        })
      }),
  )

  server.registerTool(
    'update_building_status',
    {
      title: 'Update building status',
      description: `Changes the lifecycle status of a building by its id: planned, active, decommissioned or archived. Returns the updated building. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema, status: statusEnum }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, status }) =>
      toolResult(blacklist, 'building', () =>
        api.PATCH('/api/buildings/{id}/status', {
          params: { path: { id } },
          body: { status },
        }),
      ),
  )

  server.registerTool(
    'delete_building',
    {
      title: 'Delete building',
      description:
        'Permanently deletes a building by its id. Refused while it has floors. A building no longer in use should be marked decommissioned instead.',
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'building', () =>
        api.DELETE('/api/buildings/{id}', { params: { path: { id } } }),
      ),
  )
}
