import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { grabMovieRelease } from '../../arr/radarr.js';

const RadarrGrabSchema = z.object({
  guid: z.string().min(1).describe('Release guid (from radarr_search_releases)'),
  indexerId: z.number().int().positive().optional().describe('Indexer id that produced the release'),
});

export const radarrGrabTool: ToolHandler = {
  name: 'radarr_grab',
  description:
    'Start downloading a movie release in Radarr. Requires user confirmation before calling.',
  inputSchema: RadarrGrabSchema.shape,
  handler: async (args, { clients }) => {
    const { guid, indexerId } = RadarrGrabSchema.parse(args);
    await grabMovieRelease(clients.radarr, guid, indexerId);
    return {
      content: [{ type: 'text', text: `Release ${guid} grabbed — downloading started` }],
    };
  },
};
