import pino from 'pino';

export interface Logger {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
  trace: (obj: unknown, msg?: string) => void;
  fatal: (obj: unknown, msg?: string) => void;
  child: (bindings: Record<string, unknown>) => Logger;
  level: string;
}

export function createLogger(level?: string): Logger {
  return pino({
    level: level ?? 'info',
    name: 'mcp-arr-lite',
    transport: {
      target: 'pino/file',
      options: { destination: 2 },
    },
    redact: {
      paths: [
        'RADARR_API_KEY', '**.RADARR_API_KEY',
        'SONARR_API_KEY', '**.SONARR_API_KEY',
        'MCP_AUTH_TOKEN', '**.MCP_AUTH_TOKEN',
        'apiKey', '**.apiKey',
        'authToken', '**.authToken',
        'X-API-Key', '**.X-API-Key',
        'x-api-key', '**.x-api-key',
        'Authorization', '**.Authorization',
        'authorization', '**.authorization',
        'originalMessage', '**.originalMessage',
        'detail', '**.detail',
      ],
      censor: '[REDACTED]',
    },
  });
}
