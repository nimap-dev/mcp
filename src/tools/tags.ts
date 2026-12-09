import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { ApiClient } from '../api/client.ts'
import type { Config } from '../config.ts'
import {
  HIDDEN_NOTE,
  idSchema,
  textSchema,
  toolResult,
  mergeChanges,
} from './result.ts'

const kindEnum = z
  .enum(['device', 'device_model', 'manufacturer'])
  .describe('Which records the tag is for; each kind has its own tags.')

const colorEnum = z.enum([
  'gray',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
])

const tagNameSchema = textSchema.min(1).max(50)

export function registerTagTools(
  server: McpServer,
  api: ApiClient,
  { blacklist, allowWrite }: Config,
) {
  server.registerTool(
    'list_tags',
    {
      title: 'List tags',
      description: `Lists the tags of one kind of record with their colour and how many records carry them. Use their ids to filter lists or to tag records. ${HIDDEN_NOTE}`,
      inputSchema: z.object({ kind: kindEnum }),
      annotations: { readOnlyHint: true },
    },
    (query) =>
      toolResult(blacklist, 'tag', () =>
        api.GET('/api/tags', { params: { query } }),
      ),
  )

  if (!allowWrite) return

  server.registerTool(
    'create_tag',
    {
      title: 'Create tag',
      description: `Creates a tag for one kind of record. Returns the created tag. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        name: tagNameSchema,
        kind: kindEnum,
        color: colorEnum
          .optional()
          .describe('Leave it out to get the next colour of the palette.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (body) =>
      toolResult(blacklist, 'tag', () => api.POST('/api/tags', { body })),
  )

  server.registerTool(
    'update_tag',
    {
      title: 'Update tag',
      description: `Renames or recolours a tag by its id; left out fields keep their value. Returns the updated tag. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        id: idSchema,
        kind: kindEnum,
        name: tagNameSchema.optional(),
        color: colorEnum.optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    ({ id, kind, ...changes }) =>
      toolResult(blacklist, 'tag', async () => {
        const tags = await api.GET('/api/tags', {
          params: { query: { kind } },
        })
        if (!tags.data) return tags
        const current = tags.data.find((tag) => tag.id === id)
        if (!current) {
          return {
            error: { detail: `No ${kind} tag with id ${id}` },
            response: new Response(null, {
              status: 404,
              statusText: 'Not Found',
            }),
          }
        }
        return api.PUT('/api/tags/{id}', {
          params: { path: { id } },
          body: mergeChanges(
            { name: current.name, color: current.color },
            changes,
          ),
        })
      }),
  )

  server.registerTool(
    'delete_tag',
    {
      title: 'Delete tag',
      description:
        'Permanently deletes a tag by its id and removes it from every record that carries it.',
      inputSchema: z.object({ id: idSchema }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ id }) =>
      toolResult(blacklist, 'tag', () =>
        api.DELETE('/api/tags/{id}', { params: { path: { id } } }),
      ),
  )
}
