import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { lookupMovie, posterUrl, type LookupResult } from '../../arr/radarr.js';

const RadarrLookupSchema = z.object({
  term: z.string().min(1).describe('Search term: movie title, TMDB id, or IMDb id'),
});

export const radarrLookupTool: ToolHandler = {
  name: 'radarr_lookup',
  description:
    'Search Radarr for a movie by title (or TMDB/IMDb id). Returns candidates with title, year, overview and poster URL. Use this to confirm with the user before adding.',
  inputSchema: RadarrLookupSchema.shape,
  handler: async (args, { clients }) => {
    const { term } = RadarrLookupSchema.parse(args);
    const results = await lookupMovie(clients.radarr, term);
    const slim = results.slice(0, 10).map((r: LookupResult) => ({
      tmdbId: r.tmdbId ?? r.id,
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
