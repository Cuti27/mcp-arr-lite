import { z } from 'zod';
import type { ToolHandler } from '../registry.js';
import {
  addMovie,
  resolveMovieProfile,
  resolveMovieRootFolder,
} from '../../arr/radarr.js';

const RadarrAddSchema = z.object({
  tmdbId: z.number().int().positive().describe('TMDB id of the movie (from radarr_lookup)'),
  title: z.string().min(1).describe('Movie title'),
  qualityProfileId: z.number().int().positive().optional().describe('Radarr quality profile id (defaults to the first configured)'),
  rootFolderPath: z.string().min(1).optional().describe('Root folder path in Radarr (defaults to the first configured)'),
  monitored: z.boolean().default(true),
  search: z.boolean().default(true).describe('Immediately search for a release and start downloading'),
});

export const radarrAddTool: ToolHandler = {
  name: 'radarr_add',
  description:
    'Add a movie to Radarr. By default starts searching for a release immediately. Requires user confirmation before calling.',
  inputSchema: RadarrAddSchema.shape,
  handler: async (args, { clients }) => {
    const { tmdbId, title, qualityProfileId, rootFolderPath, monitored, search } = RadarrAddSchema.parse(args);
    const resolvedProfile = await resolveMovieProfile(clients.radarr, qualityProfileId);
    const resolvedRoot = await resolveMovieRootFolder(clients.radarr, rootFolderPath);
    const movie = await addMovie(clients.radarr, {
      tmdbId,
      title,
      qualityProfileId: resolvedProfile,
      rootFolderPath: resolvedRoot,
      monitored,
      search,
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { id: movie.id, tmdbId: movie.tmdbId, title: movie.title, year: movie.year, searchTriggered: search },
            null,
            2
          ),
        },
      ],
    };
  },
};
