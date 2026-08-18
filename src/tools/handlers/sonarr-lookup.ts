import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { lookupSeries, posterUrl, type LookupResult } from '../../arr/sonarr.js';

const SonarrLookupSchema = z.object({
  term: z.string().min(1).describe('Search term: series title, TVDB id, or IMDb id'),
});

export const sonarrLookupTool: ToolHandler = {
  name: 'sonarr_lookup',
  description:
    'Search Sonarr for a series by title (or TVDB/IMDb id). Returns candidates with title, year, overview and poster URL. Use this to confirm with the user before adding.',
  inputSchema: SonarrLookupSchema.shape,
  handler: async (args, { clients }) => {
    const { term } = SonarrLookupSchema.parse(args);
    const results = await lookupSeries(clients.sonarr, term);
    const slim = results.slice(0, 10).map((r: LookupResult) => ({
      tvdbId: r.tvdbId ?? r.id,
      title: r.title,
      year: r.year,
      overview: r.overview,
      poster: posterUrl(r),
      qualityProfileId: r.qualityProfileId,
      rootFolderPath: r.rootFolderPath,
    }));
    return {
      content: [{ type: 'text', text: JSON.stringify(slim, null, 2) }],
    };
  },
};
