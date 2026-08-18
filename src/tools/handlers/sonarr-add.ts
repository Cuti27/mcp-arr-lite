import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import { addSeries, resolveSeriesProfile, resolveSeriesRootFolder } from '../../arr/sonarr.js';

const SonarrAddSchema = z.object({
  tvdbId: z.number().int().positive().describe('TVDB id of the series (from sonarr_lookup)'),
  title: z.string().min(1).describe('Series title'),
  qualityProfileId: z.number().int().positive().optional().describe('Sonarr quality profile id (defaults to the first configured)'),
  rootFolderPath: z.string().min(1).optional().describe('Root folder path in Sonarr (defaults to the first configured)'),
  monitored: z.boolean().default(true),
  search: z.boolean().default(true).describe('Immediately search for missing episodes and start downloading'),
  seasonFolder: z.boolean().default(true),
});

export const sonarrAddTool: ToolHandler = {
  name: 'sonarr_add',
  description:
    'Add a series to Sonarr. By default starts searching for missing episodes immediately. Requires user confirmation before calling.',
  inputSchema: SonarrAddSchema.shape,
  handler: async (args, { clients }) => {
    const { tvdbId, title, qualityProfileId, rootFolderPath, monitored, search, seasonFolder } = SonarrAddSchema.parse(args);
    const resolvedProfile = await resolveSeriesProfile(clients.sonarr, qualityProfileId);
    const resolvedRoot = await resolveSeriesRootFolder(clients.sonarr, rootFolderPath);
    const series = await addSeries(clients.sonarr, {
      tvdbId,
      title,
      qualityProfileId: resolvedProfile,
      rootFolderPath: resolvedRoot,
      monitored,
      search,
      seasonFolder,
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { id: series.id, tvdbId: series.tvdbId, title: series.title, year: series.year, searchTriggered: search },
            null,
            2
          ),
        },
      ],
    };
  },
};
