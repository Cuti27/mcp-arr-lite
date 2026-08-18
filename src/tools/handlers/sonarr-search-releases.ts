import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { searchSeriesReleases, type Release } from '../../arr/sonarr.js';
import { getIndexers, findIndexerById } from '../../arr/indexer.js';

const SonarrSearchReleasesSchema = z.object({
  episodeId: z.number().int().positive().optional().describe('Single episode id (from sonarr episodes)'),
  episodeIds: z.array(z.number().int().positive()).optional().describe('Multiple episode ids'),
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

export const sonarrSearchReleasesTool: ToolHandler = {
  name: 'sonarr_search_releases',
  description:
    'Search available releases for one or more episodes in Sonarr. Defaults to the preferred indexer (lowest numeric priority). If the preferred indexer returns no results, ask the user which alternative indexer to use and pass its id.',
  inputSchema: SonarrSearchReleasesSchema.shape,
  handler: async (args, { clients, logger }) => {
    const { episodeId, episodeIds, indexer } = SonarrSearchReleasesSchema.parse(args);
    if (!episodeId && (!episodeIds || episodeIds.length === 0)) {
      throw new Error('Provide episodeId or episodeIds');
    }
    const ids = episodeId ? [episodeId] : episodeIds!;

    const indexers = await getIndexers(clients.sonarr);
    const preferred = indexers.reduce((a, b) => ((a.priority ?? 0) < (b.priority ?? 0) ? a : b));
    const indexerId = indexer === undefined || indexer === 'preferred' ? preferred.id : indexer;

    logger.info({ episodeIds: ids, indexerId, indexerName: findIndexerById(indexers, indexerId)?.name }, 'Searching Sonarr releases');
    const releases = await searchSeriesReleases(clients.sonarr, ids, indexerId);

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
