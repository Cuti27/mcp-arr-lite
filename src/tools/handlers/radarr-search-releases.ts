import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { searchMovieReleases, type Release } from '../../arr/radarr.js';
import { getIndexers, findIndexerById } from '../../arr/indexer.js';

const RadarrSearchReleasesSchema = z.object({
  movieId: z.number().int().positive().describe('Radarr movie id (from radarr_add response)'),
  indexer: z.union([z.literal('preferred'), z.number().int().positive()]).optional()
    .describe('"preferred" uses the indexer with the lowest numeric priority. Pass a specific indexer id to force one.'),
});

function slimReleases(releases: Release[]): Array<Record<string, unknown>> {
  return releases.slice(0, 20).map((r) => ({
    guid: r.guid,
    title: r.title,
    indexerId: r.indexerId,
    indexer: r.indexer,
    quality: r.quality?.quality?.name,
    size: r.size,
  }));
}

export const radarrSearchReleasesTool: ToolHandler = {
  name: 'radarr_search_releases',
  description:
    'Search available releases for a movie in Radarr. Defaults to the preferred indexer (lowest numeric priority). If the preferred indexer returns no results, ask the user which alternative indexer to use and pass its id.',
  inputSchema: RadarrSearchReleasesSchema.shape,
  handler: async (args, { clients, logger }) => {
    const { movieId, indexer } = RadarrSearchReleasesSchema.parse(args);

    const indexers = await getIndexers(clients.radarr);
    const preferred = indexers.reduce((a, b) => ((a.priority ?? 0) < (b.priority ?? 0) ? a : b));
    const indexerId = indexer === undefined || indexer === 'preferred' ? preferred.id : indexer;

    logger.info({ movieId, indexerId, indexerName: findIndexerById(indexers, indexerId)?.name }, 'Searching Radarr releases');
    const releases = await searchMovieReleases(clients.radarr, movieId, indexerId);

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { indexerId, indexerName: findIndexerById(indexers, indexerId)?.name ?? null, count: releases.length, releases: slimReleases(releases) },
            null,
            2
          ),
        },
      ],
    };
  },
};
