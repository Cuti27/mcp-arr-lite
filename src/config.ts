import { z } from 'zod';
import fs from 'node:fs';

const BOOLEAN_TRUTHY = new Set(['true', '1', 'yes', 'y']);

function coerceBooleanEnv(defaultValue: 'true' | 'false') {
  return z
    .preprocess(
      (v) => {
        if (v === undefined || v === null || v === '') return undefined;
        return String(v).toLowerCase();
      },
      z.enum(['true', 'false', '1', '0', 'yes', 'no', 'y', 'n']).default(defaultValue)
    )
    .transform((v) => BOOLEAN_TRUTHY.has(v));
}

export class ConfigError extends Error {
  constructor(
    message: string,
    public readonly fieldErrors?: Record<string, string[]>
  ) {
    super(message);
    this.name = 'ConfigError';
  }
}

const ApiKeySchema = z.string().min(32, 'API key must be at least 32 characters');

const configSchema = z.object({
  RADARR_URL: z.string().url().optional(),
  RADARR_API_KEY: ApiKeySchema.optional(),
  SONARR_URL: z.string().url().optional(),
  SONARR_API_KEY: ApiKeySchema.optional(),
  MCP_TRANSPORT: z.enum(['stdio', 'http']).default('stdio'),
  MCP_AUTH_TOKEN: z
    .preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : v),
      z.string().min(32, 'MCP_AUTH_TOKEN must be at least 32 characters').optional()
    ),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('127.0.0.1'),
  TLS_CERT_PATH: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),
  TRUSTED_PROXIES: z.string().optional().transform((s) =>
    s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined
  ),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
    .default('info'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export function validateHttpConfig(config: Config): void {
  if (config.MCP_TRANSPORT === 'http' && !config.MCP_AUTH_TOKEN) {
    throw new ConfigError('MCP_AUTH_TOKEN is required when MCP_TRANSPORT=http');
  }
  if ((config.TLS_CERT_PATH && !config.TLS_KEY_PATH) || (!config.TLS_CERT_PATH && config.TLS_KEY_PATH)) {
    throw new ConfigError('Both TLS_CERT_PATH and TLS_KEY_PATH must be set together for TLS');
  }
  if (config.TLS_CERT_PATH && !fs.existsSync(config.TLS_CERT_PATH)) {
    throw new ConfigError(`TLS_CERT_PATH file not found: ${config.TLS_CERT_PATH}`);
  }
  if (config.TLS_KEY_PATH && !fs.existsSync(config.TLS_KEY_PATH)) {
    throw new ConfigError(`TLS_KEY_PATH file not found: ${config.TLS_KEY_PATH}`);
  }
}

export type Config = z.infer<typeof configSchema>;

let _config: Config | null = null;

export function loadConfig(env?: Record<string, string | undefined>): Config {
  const source = env ?? process.env;
  if (!env && _config) return _config;
  const result = configSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigError(
      'Invalid configuration',
      result.error.flatten().fieldErrors
    );
  }
  validateHttpConfig(result.data);
  if (!env) _config = result.data;
  return result.data;
}

export function resetConfig(): void {
  _config = null;
}
