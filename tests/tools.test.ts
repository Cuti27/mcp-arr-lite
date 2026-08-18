import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ArrClient } from '../src/arr/client.js';
import { createLogger } from '../src/logger.js';
import { radarrLookupTool } from '../src/tools/handlers/radarr-lookup.js';
import { radarrSearchReleasesTool } from '../src/tools/handlers/radarr-search-releases.js';
import { listIndexersTool } from '../src/tools/handlers/list-indexers.js';
import type { ArrContext } from '../src/tools/registry.js';

const logger = createLogger('error');

function makeCtx(clients: Partial<Record<'radarr' | 'sonarr', Partial<ArrClient>>>): ArrContext {
  return {
    clients: {
      radarr: clients.radarr as ArrClient,
      sonarr: clients.sonarr as ArrClient,
    },
    config: {} as ArrContext['config'],
    logger,
  };
}

describe('radarr_lookup', () => {
  it('returns slim results with poster', async () => {
    const get = vi.fn().mockResolvedValue([
      { tmdbId: 1, title: 'Dune', year: 2021, overview: 'o', remotePoster: 'http://img/p1.jpg', qualityProfileId: 1, rootFolderPath: '/movies' },
      { tmdbId: 2, title: 'Dune 2', year: 2024, overview: 'o2', images: [{ coverType: 'poster', url: 'http://img/p2.jpg' }] },
    ]);
    const ctx = makeCtx({ radarr: { get } });

    const res = await radarrLookupTool.handler({ term: 'Dune' }, ctx);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].poster).toBe('http://img/p1.jpg');
    expect(parsed[1].poster).toBe('http://img/p2.jpg');
    expect(get).toHaveBeenCalledWith('/api/v3/movie/lookup', { term: 'Dune' });
  });
});

describe('radarr_search_releases', () => {
  it('uses the preferred indexer by default', async () => {
    const get = vi.fn()
      .mockResolvedValueOnce([
        { id: 1, name: 'Alt', priority: 2 },
        { id: 3, name: 'Preferred', priority: 1 },
      ])
      .mockResolvedValueOnce([
        { guid: 'g1', title: 'Dune 2021 1080p', indexerId: 3, indexer: 'Preferred', quality: { quality: { name: 'Bluray-1080p' } }, size: 1000 },
      ]);
    const ctx = makeCtx({ radarr: { get } });

    const res = await radarrSearchReleasesTool.handler({ movieId: 5 }, ctx);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.indexerId).toBe(3);
    expect(parsed.indexerName).toBe('Preferred');
    expect(parsed.releases).toHaveLength(1);
    // second call targets the release endpoint with the preferred indexer id
    expect(get).toHaveBeenLastCalledWith('/api/v3/release', { movieId: 5, indexerId: 3 });
  });

  it('forces a specific indexer when passed', async () => {
    const get = vi.fn()
      .mockResolvedValueOnce([{ id: 1, name: 'Alt', priority: 2 }, { id: 3, name: 'Preferred', priority: 1 }])
      .mockResolvedValueOnce([]);
    const ctx = makeCtx({ radarr: { get } });

    const res = await radarrSearchReleasesTool.handler({ movieId: 5, indexer: 1 }, ctx);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.indexerId).toBe(1);
    expect(get).toHaveBeenLastCalledWith('/api/v3/release', { movieId: 5, indexerId: 1 });
  });
});

describe('list_indexers', () => {
  it('marks the preferred indexer', async () => {
    const get = vi.fn().mockResolvedValue([
      { id: 1, name: 'Alt', priority: 2 },
      { id: 3, name: 'Preferred', priority: 1 },
      { id: 4, name: 'Disabled', priority: 0, enable: false },
    ]);
    const ctx = makeCtx({ radarr: { get } });

    const res = await listIndexersTool.handler({ app: 'radarr' }, ctx);
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.app).toBe('radarr');
    expect(parsed.indexers).toHaveLength(3);
    const preferred = parsed.indexers.find((i: { name: string }) => i.name === 'Preferred');
    expect(preferred.preferred).toBe(true);
  });
});
