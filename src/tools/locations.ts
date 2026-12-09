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

export function registerLocationTools(
  server: McpServer,
  api: ApiClient,
  { blacklist, allowWrite }: Config,
) {
  server.registerTool(
    'list_locations',
    {
      title: 'List locations',
      description: `Lists locations (sites and areas such as a campus or a town part) with their address, parent location and representative point. Locations can sit inside other locations. Use get_location for the boundary. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ status: statusSchema }),
      annotations: { readOnlyHint: true },
    },
    (query) =>
      toolResult(
        blacklist,
        'location',
        () => api.GET('/api/locations', { params: { query } }),
        ['area'],
      ),
  )

  server.registerTool(
    'get_location',
    {
      title: 'Get location',
      description: `Returns one location by its id, with its boundary as GeoJSON in [longitude, latitude]. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'location', () =>
        api.GET('/api/locations/{id}', { params: { path: { id } } }),
      ),
  )

  if (!allowWrite) return

  const fields = {
    parentId: idSchema
      .optional()
      .describe('The location this one sits inside.'),
    address: addressSchema.optional(),
    notes: textSchema.optional(),
  }

  server.registerTool(
    'create_location',
    {
      title: 'Create location',
      description: `Documents a new location without a boundary. Only fill in values the user gave you. ${GEOMETRY_NOTE} Returns the created location. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        name: nameSchema,
        status: statusEnum,
        ...fields,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (body) =>
      toolResult(blacklist, 'location', () =>
        api.POST('/api/locations', { body }),
      ),
  )

  server.registerTool(
    'update_location',
    {
      title: 'Update location',
      description: `Changes a location by its id; its boundary and point stay as they are. ${UPDATE_NOTE} Clearing parentId moves it to the top level. Use update_location_status to change its status. Returns the updated location. ${HIDDEN_NOTE}`,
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
      toolResult(blacklist, 'location', async () => {
        const current = await api.GET('/api/locations/{id}', {
          params: { path: { id } },
        })
        if (!current.data) return current
        const {
          name,
          parentId,
          address,
          notes,
          area,
          representativePoint,
          representativePointManual,
        } = current.data
        return api.PUT('/api/locations/{id}', {
          params: { path: { id } },
          body: mergeChanges(
            {
              name,
              parentId,
              address,
              notes,
              area,
              ...(representativePointManual && { representativePoint }),
            },
            changes,
            clear,
          ),
        })
      }),
  )

  server.registerTool(
    'update_location_status',
    {
      title: 'Update location status',
      description: `Changes the lifecycle status of a location by its id: planned, active, decommissioned or archived. Returns the updated location. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema, status: statusEnum }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, status }) =>
      toolResult(blacklist, 'location', () =>
        api.PATCH('/api/locations/{id}/status', {
          params: { path: { id } },
          body: { status },
        }),
      ),
  )

  server.registerTool(
    'delete_location',
    {
      title: 'Delete location',
      description:
        'Permanently deletes a location by its id. Refused while other locations or buildings sit in it. A location no longer in use should be marked decommissioned instead.',
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'location', () =>
        api.DELETE('/api/locations/{id}', { params: { path: { id } } }),
      ),
  )
}
