import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { ApiClient } from '../api/client.ts'
import type { Config } from '../config.ts'
import {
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

export function registerRoomTools(
  server: McpServer,
  api: ApiClient,
  { blacklist, allowWrite }: Config,
) {
  server.registerTool(
    'list_room_types',
    {
      title: 'List room types',
      description: `Lists the types a room can have, such as office or server room. ${HIDDEN_NOTE}`,
      annotations: { readOnlyHint: true },
    },
    () => toolResult(blacklist, 'roomType', () => api.GET('/api/room-types')),
  )

  server.registerTool(
    'list_rooms',
    {
      title: 'List rooms',
      description: `Lists rooms with their number, type, department, floor and building. Use get_room for the outline. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        status: statusSchema,
        floorId: z.string().optional().describe('Only rooms on this floor.'),
        buildingId: z
          .string()
          .optional()
          .describe('Only rooms in this building, on any of its floors.'),
        roomTypeId: z.string().optional().describe('Only rooms of this type.'),
      }),
      annotations: { readOnlyHint: true },
    },
    (query) =>
      toolResult(
        blacklist,
        'room',
        () => api.GET('/api/rooms', { params: { query } }),
        ['outline'],
      ),
  )

  server.registerTool(
    'get_room',
    {
      title: 'Get room',
      description: `Returns one room by its id, with its outline as GeoJSON in [longitude, latitude]. Use list_devices with roomId for the devices in it. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'room', () =>
        api.GET('/api/rooms/{id}', { params: { path: { id } } }),
      ),
  )

  if (!allowWrite) return

  const fields = {
    number: textSchema
      .optional()
      .describe('The room number as it is written on the door.'),
    roomTypeId: idSchema.optional().describe('A type from list_room_types.'),
    department: textSchema
      .optional()
      .describe('Department or person responsible for the room.'),
    description: textSchema.optional(),
    notes: textSchema.optional(),
  }

  server.registerTool(
    'create_room',
    {
      title: 'Create room',
      description: `Documents a new room on a floor, without an outline. Only fill in values the user gave you. ${GEOMETRY_NOTE} Returns the created room. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        floorId: idSchema.describe(
          'The floor the room is on; it cannot be changed later.',
        ),
        name: nameSchema,
        status: statusEnum,
        ...fields,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (body) =>
      toolResult(blacklist, 'room', () => api.POST('/api/rooms', { body })),
  )

  server.registerTool(
    'update_room',
    {
      title: 'Update room',
      description: `Changes a room by its id; its outline stays as it is. ${UPDATE_NOTE} Use update_room_status to change its status. Returns the updated room. ${HIDDEN_NOTE}`,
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
      toolResult(blacklist, 'room', async () => {
        const current = await api.GET('/api/rooms/{id}', {
          params: { path: { id } },
        })
        if (!current.data) return current
        const {
          name,
          number,
          roomType,
          department,
          description,
          notes,
          outline,
        } = current.data
        return api.PUT('/api/rooms/{id}', {
          params: { path: { id } },
          body: mergeChanges(
            {
              name,
              number,
              roomTypeId: roomType?.id,
              department,
              description,
              notes,
              outline,
            },
            changes,
            clear,
          ),
        })
      }),
  )

  server.registerTool(
    'update_room_status',
    {
      title: 'Update room status',
      description: `Changes the lifecycle status of a room by its id: planned, active, decommissioned or archived. Returns the updated room. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ id: idSchema, status: statusEnum }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, status }) =>
      toolResult(blacklist, 'room', () =>
        api.PATCH('/api/rooms/{id}/status', {
          params: { path: { id } },
          body: { status },
        }),
      ),
  )

  server.registerTool(
    'delete_room',
    {
      title: 'Delete room',
      description:
        'Permanently deletes a room by its id. Refused while a device is placed in it. A room no longer in use should be marked decommissioned instead.',
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'room', () =>
        api.DELETE('/api/rooms/{id}', { params: { path: { id } } }),
      ),
  )
}
