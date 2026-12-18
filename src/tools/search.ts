import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod'
import type { ApiClient } from '../api/client.ts'
import {
  HIDDEN,
  isHidden,
  type BlacklistConfig,
  type ObjectType,
} from '../blacklist.ts'
import type { Config } from '../config.ts'
import { errorResult, HIDDEN_NOTE, statusSchema } from './result.ts'

const kindTypes: Record<string, ObjectType | undefined> = {
  device: 'device',
  location: 'location',
  building: 'building',
  floor: 'floor',
  room: 'room',
  deviceModel: 'deviceModel',
  manufacturer: 'manufacturer',
  tag: 'tag',
}

const matchedFieldNames: Record<string, string> = {
  ip: 'managementIp',
}

/**
 * A search result mixes kinds, so each is checked against the blacklist of
 * its own kind: hidden kinds drop out, and a value the result repeats from a
 * hidden field, such as the matched serial number, is masked.
 */
function filterResult(
  blacklist: BlacklistConfig,
  result: Record<string, unknown>,
) {
  const type = kindTypes[String(result.kind)]
  if (type && isHidden(blacklist, type)) return undefined

  const hidden = [
    ...blacklist.fields,
    ...((type && blacklist.objectFields[type]) ?? []),
  ]
  const codeField = result.kind === 'device' ? 'code' : 'number'
  const matchedField = String(result.matchedField)
  const filtered = { ...result }

  if (hidden.includes('name')) filtered.title = HIDDEN
  if (filtered.code !== undefined && hidden.includes(codeField)) {
    filtered.code = HIDDEN
  }
  if (hidden.includes(matchedFieldNames[matchedField] ?? matchedField)) {
    filtered.matchedValue = HIDDEN
  }
  for (const place of ['building', 'floor', 'room'] as const) {
    if (filtered[place] !== undefined && isHidden(blacklist, place)) {
      filtered[place] = HIDDEN
    }
  }

  return filtered
}

export function registerSearchTools(
  server: McpServer,
  api: ApiClient,
  { blacklist }: Config,
) {
  server.registerTool(
    'search',
    {
      title: 'Search',
      description: `Finds records of any kind by text: devices by name, code, management IP, serial or inventory number, label, hostname, model or manufacturer; locations, buildings, floors and rooms by name or number; models, manufacturers, VLANs, subnets and tags. Case and diacritics are ignored. Exact matches come first, then matches at the start of a field, then anywhere in it. A full IP address also returns the most specific subnet holding it. Each result says which field matched and, for a placed device, its building, floor and room. Use the ids with the get tools. ${HIDDEN_NOTE}`,
      inputSchema: z.object({
        query: z
          .string()
          .min(2)
          .max(200)
          .describe('Text to look for, at least two characters.'),
        status: statusSchema,
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('The most results of each kind. Defaults to 10.'),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ query, status, limit }) => {
      const { data, error, response } = await api.GET('/api/search', {
        params: { query: { q: query, status, limit } },
      })
      if (!response.ok || !data) {
        return errorResult(
          `nimap API error ${response.status}: ${error?.detail ?? response.statusText}`,
        )
      }

      const results = data
        .map((result) =>
          filterResult(blacklist, result as Record<string, unknown>),
        )
        .filter((result) => result !== undefined)
      return {
        content: [{ type: 'text', text: JSON.stringify(results, null, 2) }],
      }
    },
  )
}
