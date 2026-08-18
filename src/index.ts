#!/usr/bin/env node

import 'dotenv/config';
import { loadConfig, validateHttpConfig, ConfigError } from './config.js';
import type { Config } from './config.js';
import { createLogger } from './logger.js';
import { ArrClient } from './arr/client.js';
import { createServer } from './server.js';
import { StdioServerTransport } from './transport/stdio.js';
import { startHttpServer, setTrustedProxies, stopRateLimiter, getHttpTransport } from './transport/http.js';

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(err.message);
    if (err.fieldErrors) {
      const failedFields = Object.keys(err.fieldErrors).join(', ');
      console.error(`Configuration validation failed for: ${failedFields}`);
    }
  } else {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Unexpected error during startup:', msg);
  }
  process.exit(1);
}
const logger = createLogger(config.LOG_LEVEL);

logger.info({ transport: config.MCP_TRANSPORT }, 'Starting mcp-arr-lite');

function buildClients(config: Config): { radarr: ArrClient; sonarr: ArrClient } {
  const clients = {} as { radarr: ArrClient; sonarr: ArrClient };

  if (config.RADARR_URL && config.RADARR_API_KEY) {
    clients.radarr = new ArrClient(config.RADARR_URL, config.RADARR_API_KEY, 'Radarr', logger);
    logger.info({ url: config.RADARR_URL }, 'Radarr client configured');
  } else {
    logger.warn('Radarr not configured (missing RADARR_URL or RADARR_API_KEY) — radarr tools will error');
  }

  if (config.SONARR_URL && config.SONARR_API_KEY) {
    clients.sonarr = new ArrClient(config.SONARR_URL, config.SONARR_API_KEY, 'Sonarr', logger);
    logger.info({ url: config.SONARR_URL }, 'Sonarr client configured');
  } else {
    logger.warn('Sonarr not configured (missing SONARR_URL or SONARR_API_KEY) — sonarr tools will error');
  }

  return clients;
}

const clients = buildClients(config);
const server = createServer(config, clients, logger);

let shuttingDown = false;
let stdioTransport: StdioServerTransport | undefined;

async function shutdown(signal: string, httpServer?: import('node:http').Server): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  if (httpServer) {
    const transport = getHttpTransport();
    if (transport) {
      try { await transport.close(); } catch { /* ignore */ }
    }
    httpServer.closeAllConnections();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    stopRateLimiter();
  }
  if (stdioTransport) {
    try { await stdioTransport.close(); } catch { /* ignore */ }
  }
  process.exit(0);
}

if (config.MCP_TRANSPORT === 'http') {
  setTrustedProxies(config.TRUSTED_PROXIES);
  let httpServer: import('node:http').Server;
  try {
    httpServer = await startHttpServer(
      server,
      logger,
      config.PORT,
      config.HOST,
      config.MCP_AUTH_TOKEN,
      config.TLS_CERT_PATH,
      config.TLS_KEY_PATH,
    );
  } catch (err) {
    logger.error({ message: err instanceof Error ? err.message : String(err) }, 'Failed to start HTTP transport');
    process.exit(1);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM', httpServer).catch((e) => logger.error(e)));
  process.on('SIGINT', () => shutdown('SIGINT', httpServer).catch((e) => logger.error(e)));
  process.on('SIGHUP', () => shutdown('SIGHUP', httpServer).catch((e) => logger.error(e)));
  process.on('SIGQUIT', () => shutdown('SIGQUIT', httpServer).catch((e) => logger.error(e)));
} else {
  stdioTransport = new StdioServerTransport();
  try {
    await server.connect(stdioTransport);
  } catch (err) {
    logger.error({ message: err instanceof Error ? err.message : String(err) }, 'Failed to connect STDIO transport');
    process.exit(1);
  }
  logger.info('STDIO transport listening');
  process.on('SIGTERM', () => shutdown('SIGTERM').catch((e) => logger.error(e)));
  process.on('SIGINT', () => shutdown('SIGINT').catch((e) => logger.error(e)));
}
