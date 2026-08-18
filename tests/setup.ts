import { beforeAll, afterEach, vi } from 'vitest';

beforeAll(() => {
  process.env.RADARR_URL = 'http://radarr:7878';
  process.env.RADARR_API_KEY = 'a'.repeat(32);
  process.env.SONARR_URL = 'http://sonarr:8989';
  process.env.SONARR_API_KEY = 'b'.repeat(32);
  process.env.MCP_TRANSPORT = 'http';
  process.env.LOG_LEVEL = 'error';
});

afterEach(() => {
  vi.restoreAllMocks();
});
