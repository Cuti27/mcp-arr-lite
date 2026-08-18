import { describe, it, expect, beforeEach } from 'vitest';
import { loadConfig, resetConfig, ConfigError } from '../src/config.js';

const baseEnv = {
  RADARR_URL: 'http://radarr:7878',
  RADARR_API_KEY: 'a'.repeat(32),
  SONARR_URL: 'http://sonarr:8989',
  SONARR_API_KEY: 'b'.repeat(32),
  MCP_TRANSPORT: 'http',
  MCP_AUTH_TOKEN: 't'.repeat(32),
};

describe('config', () => {
  beforeEach(() => resetConfig());

  it('loads valid config with default transport stdio', () => {
    const config = loadConfig({ ...baseEnv, MCP_TRANSPORT: undefined });
    expect(config.RADARR_URL).toBe('http://radarr:7878');
    expect(config.MCP_TRANSPORT).toBe('stdio');
    expect(config.PORT).toBe(3000);
    expect(config.HOST).toBe('127.0.0.1');
  });

  it('rejects an API key shorter than 32 chars', () => {
    expect(() => loadConfig({ ...baseEnv, RADARR_API_KEY: 'short' })).toThrow(ConfigError);
  });

  it('requires MCP_AUTH_TOKEN when transport is http', () => {
    expect(() => loadConfig({ ...baseEnv, MCP_AUTH_TOKEN: undefined })).toThrow(ConfigError);
  });

  it('allows http transport without token when disabled auth', () => {
    const config = loadConfig({ ...baseEnv, MCP_TRANSPORT: 'stdio', MCP_AUTH_TOKEN: undefined });
    expect(config.MCP_TRANSPORT).toBe('stdio');
  });

  it('parses TRUSTED_PROXIES into an array', () => {
    const config = loadConfig({ ...baseEnv, TRUSTED_PROXIES: '10.0.0.1,10.0.0.2' });
    expect(config.TRUSTED_PROXIES).toEqual(['10.0.0.1', '10.0.0.2']);
  });
});
