import type { z } from 'zod';
import type { ArrClient } from '../arr/client.js';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';
import { radarrLookupTool } from './handlers/radarr-lookup.js';
import { radarrAddTool } from './handlers/radarr-add.js';
import { radarrSearchReleasesTool } from './handlers/radarr-search-releases.js';
import { radarrGrabTool } from './handlers/radarr-grab.js';
import { sonarrLookupTool } from './handlers/sonarr-lookup.js';
import { sonarrAddTool } from './handlers/sonarr-add.js';
import { sonarrSearchReleasesTool } from './handlers/sonarr-search-releases.js';
import { sonarrGrabTool } from './handlers/sonarr-grab.js';
import { listIndexersTool } from './handlers/list-indexers.js';

export interface ArrContext {
  clients: { radarr: ArrClient; sonarr: ArrClient };
  config: Config;
  logger: Logger;
}

export interface ToolHandler {
  name: string;
  description: string;
  inputSchema: Record<string, z.ZodType>;
  handler: (
    args: Record<string, unknown>,
    ctx: ArrContext
  ) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    isError?: boolean;
  }>;
}

export function buildTools(): ToolHandler[] {
  return [
    radarrLookupTool,
    radarrAddTool,
    radarrSearchReleasesTool,
    radarrGrabTool,
    sonarrLookupTool,
    sonarrAddTool,
    sonarrSearchReleasesTool,
    sonarrGrabTool,
    listIndexersTool,
  ];
}
