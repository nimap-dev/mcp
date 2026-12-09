import type { CallToolResult, McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { ApiClient } from '../api/client.ts'
import { filterObject, isHidden } from '../blacklist.ts'
import type { Config } from '../config.ts'
import {
  clearSchema,
  errorResult,
  HIDDEN_NOTE,
  idSchema,
  mergeChanges,
  nameSchema,
  statusEnum,
  statusSchema,
  toolResult,
  UPDATE_NOTE,
} from './result.ts'

export function registerFloorTools(
  server: McpServer,
  api: ApiClient,
  { blacklist, allowWrite }: Config,
) {
  server.registerTool(
    'list_floors',
    {
      title: 'List floors',
      description: `Lists floors with their building, number, elevation and room count. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        status: statusSchema,
        buildingId: z
          .string()
          .optional()
          .describe('Only floors of this building.'),
      }),
      annotations: { readOnlyHint: true },
    },
    (query) =>
      toolResult(blacklist, 'floor', () =>
        api.GET('/api/floors', { params: { query } }),
      ),
  )

  server.registerTool(
    'get_floor',
    {
      title: 'Get floor',
      description: `Returns one floor by its id. Use list_rooms and list_devices with floorId for what is on it, and get_floor_plan for its plan. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'floor', () =>
        api.GET('/api/floors/{id}', { params: { path: { id } } }),
      ),
  )

  server.registerTool(
    'get_floor_plan',
    {
      title: 'Get floor plan',
      description: `Returns the active plan of a floor: where it came from, how it is placed on the map, and the plan as an image. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ floorId: idSchema }),
      annotations: { readOnlyHint: true },
    },
    async ({ floorId }): Promise<CallToolResult> => {
      if (isHidden(blacklist, 'floorPlan')) {
        return errorResult(
          'Objects of type floorPlan are hidden by configuration.',
        )
      }
      const versions = await api.GET('/api/floors/{id}/plan-versions', {
        params: { path: { id: floorId } },
      })
      if (!versions.data) {
        return toolResult(blacklist, 'floorPlan', async () => versions)
      }
      const active = versions.data.find(
        (version) => version.status === 'active',
      )
      if (!active) {
        return {
          content: [{ type: 'text', text: 'The floor has no active plan.' }],
        }
      }
      const content: CallToolResult['content'] = [
        {
          type: 'text',
          text: JSON.stringify(
            filterObject(blacklist, 'floorPlan', active),
            null,
            2,
          ),
        },
      ]
      const image = await api.GET('/api/assets/{id}/content', {
        params: {
          path: { id: active.raster.assetId },
          query: { variant: 'preview' },
        },
        parseAs: 'arrayBuffer',
      })
      if (image.data) {
        content.push({
          type: 'image',
          data: Buffer.from(image.data).toString('base64'),
          mimeType: image.response.headers.get('Content-Type') ?? 'image/jpeg',
        })
      } else {
        content.push({
          type: 'text',
          text: `The plan image could not be loaded (nimap API error ${image.response.status}).`,
        })
      }
      return { content }
    },
  )

  if (!allowWrite) return

  const fields = {
    elevation: z
      .number()
      .optional()
      .describe('Height of the floor level in metres.'),
  }
  const number = z
    .int()
    .describe(
      'Unique within the building; 0 is usually the ground floor and basements are negative.',
    )

  server.registerTool(
    'create_floor',
    {
      title: 'Create floor',
      description: `Documents a new floor of a building. Only fill in values the user gave you. Returns the created floor. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        buildingId: idSchema.describe(
          'The building the floor belongs to; it cannot be changed later.',
        ),
        name: nameSchema,
        number,
        status: statusEnum,
        ...fields,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (body) =>
      toolResult(blacklist, 'floor', () => api.POST('/api/floors', { body })),
  )

  server.registerTool(
    'update_floor',
    {
      title: 'Update floor',
      description: `Changes a floor by its id. ${UPDATE_NOTE} Use update_floor_status to change its status. Returns the updated floor. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        id: idSchema,
        name: nameSchema.optional(),
        number: number.optional(),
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
      toolResult(blacklist, 'floor', async () => {
        const current = await api.GET('/api/floors/{id}', {
          params: { path: { id } },
        })
        if (!current.data) return current
        const { name, number, elevation } = current.data
        return api.PUT('/api/floors/{id}', {
          params: { path: { id } },
          body: mergeChanges({ name, number, elevation }, changes, clear),
        })
      }),
  )

  server.registerTool(
    'update_floor_status',
    {
      title: 'Update floor status',
      description: `Changes the lifecycle status of a floor by its id: planned, active, decommissioned or archived. Returns the updated floor. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema, status: statusEnum }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, status }) =>
      toolResult(blacklist, 'floor', () =>
        api.PATCH('/api/floors/{id}/status', {
          params: { path: { id } },
          body: { status },
        }),
      ),
  )

  server.registerTool(
    'delete_floor',
    {
      title: 'Delete floor',
      description:
        'Permanently deletes a floor by its id. Refused while it has rooms, floor plans or placed devices. A floor no longer in use should be marked decommissioned instead.',
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'floor', () =>
        api.DELETE('/api/floors/{id}', { params: { path: { id } } }),
      ),
  )
}
