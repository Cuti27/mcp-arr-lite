import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { grabSeriesRelease } from '../../arr/sonarr.js';

const SonarrGrabSchema = z.object({
  guid: z.string().min(1).describe('Release guid (from sonarr_search_releases)'),
  indexerId: z.number().int().positive().optional().describe('Indexer id that produced the release'),
});

export const sonarrGrabTool: ToolHandler = {
  name: 'sonarr_grab',
  description:
    'Start downloading a series episode release in Sonarr. Requires user confirmation before calling.',
  inputSchema: SonarrGrabSchema.shape,
  handler: async (args, { clients }) => {
    const { guid, indexerId } = SonarrGrabSchema.parse(args);
    await grabSeriesRelease(clients.sonarr, guid, indexerId);
    return {
      content: [{ type: 'text', text: `Release ${guid} grabbed — downloading started` }],
    };
  },
};
