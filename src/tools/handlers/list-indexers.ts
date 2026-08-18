import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { findPreferredIndexer, type Indexer } from '../../arr/indexer.js';

const ListIndexersSchema = z.object({
  app: z.enum(['radarr', 'sonarr']).default('radarr').describe('Which Arr app to list indexers for'),
});

export const listIndexersTool: ToolHandler = {
  name: 'list_indexers',
  description:
    'List configured indexers for Radarr or Sonarr, marking the preferred one (lowest numeric priority among enabled). Use this when a preferred indexer returns no releases and you need to show the user the alternatives.',
  inputSchema: ListIndexersSchema.shape,
  handler: async (args, { clients }) => {
    const { app } = ListIndexersSchema.parse(args);
    const client = clients[app];
    const indexers = await client.get<Indexer[]>('/api/v3/indexer');
    const preferred = findPreferredIndexer(indexers);

    const slim = indexers.map((i: Indexer) => ({
      id: i.id,
      name: i.name,
      priority: i.priority ?? null,
      enabled: i.enable !== false,
      preferred: preferred?.id === i.id,
    }));

    return {
      content: [{ type: 'text', text: JSON.stringify({ app, indexers: slim }, null, 2) }],
    };
  },
};
