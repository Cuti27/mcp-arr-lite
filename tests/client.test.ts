import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ArrClient } from '../src/arr/client.js';
import { createLogger } from '../src/logger.js';

const logger = createLogger('error');

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers })
  );
}

describe('ArrClient', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch(200, { ok: true }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends X-Api-Key header and parses JSON', async () => {
    const client = new ArrClient('http://radarr:7878', 'k'.repeat(32), 'Radarr', logger);
    const result = await client.get('/api/v3/health');
    expect(result).toEqual({ ok: true });
    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect((init as RequestInit).headers).toMatchObject({ 'X-Api-Key': 'k'.repeat(32) });
  });

  it('appends query params', async () => {
    const client = new ArrClient('http://sonarr:8989', 'k'.repeat(32), 'Sonarr', logger);
    await client.get('/api/v3/movie/lookup', { term: 'Dune', limit: undefined });
    const [url] = vi.mocked(fetch).mock.calls[0];
    expect((url as URL).searchParams.get('term')).toBe('Dune');
    expect((url as URL).searchParams.has('limit')).toBe(false);
  });

  it('throws ArrError on non-ok response', async () => {
    vi.stubGlobal('fetch', mockFetch(400, { message: 'bad' }));
    const client = new ArrClient('http://radarr:7878', 'k'.repeat(32), 'Radarr', logger);
    await expect(client.get('/api/v3/x')).rejects.toMatchObject({ status: 400 });
  });

  it('POST sends JSON body and returns parsed response', async () => {
    vi.stubGlobal('fetch', mockFetch(201, { id: 1 }));
    const client = new ArrClient('http://radarr:7878', 'k'.repeat(32), 'Radarr', logger);
    const result = await client.post('/api/v3/movie', { tmdbId: 123 });
    expect(result).toEqual({ id: 1 });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect((init as RequestInit).body).toBe(JSON.stringify({ tmdbId: 123 }));
  });

  it('postNoContent handles 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const client = new ArrClient('http://sonarr:8989', 'k'.repeat(32), 'Sonarr', logger);
    await expect(client.postNoContent('/api/v3/release', { guid: 'g' })).resolves.toBeUndefined();
  });
});
