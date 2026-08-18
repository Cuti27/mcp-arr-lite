import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import net from 'node:net';
import { timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Logger } from '../logger.js';

export const MAX_BODY_SIZE = 1_048_576;
export const RATE_LIMIT_WINDOW = 60_000;
export const RATE_LIMIT_MAX = 60;

const RATE_LIMIT_MAX_ENTRIES = 10_000;

let currentTransport: StreamableHTTPServerTransport | null = null;

export function getHttpTransport(): StreamableHTTPServerTransport | null {
  return currentTransport;
}

const requestCounts = new Map<string, { count: number; resetAt: number }>();

function trimRequestCounts(): void {
  if (requestCounts.size <= RATE_LIMIT_MAX_ENTRIES) return;
  const now = Date.now();
  const entries = [...requestCounts.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
  const toRemove = entries.slice(0, entries.length - RATE_LIMIT_MAX_ENTRIES);
  for (const [key] of toRemove) {
    requestCounts.delete(key);
  }
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, val] of requestCounts) {
    if (now > val.resetAt) requestCounts.delete(key);
  }
  trimRequestCounts();
}, 60_000);
cleanupTimer.unref();

export function stopRateLimiter(): void {
  clearInterval(cleanupTimer);
  requestCounts.clear();
}

export function resetRateLimiter(): void {
  requestCounts.clear();
}

export function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = requestCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    requestCounts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return false;
  }
  entry.count++;
  return entry.count > RATE_LIMIT_MAX;
}

let trustedProxies: string[] | undefined;

function isValidIpOrCidr(value: string): boolean {
  if (net.isIPv4(value)) return true;
  if (net.isIPv6(value)) return true;
  const parts = value.split('/');
  if (parts.length !== 2) return false;
  const ip = parts[0];
  const prefix = Number(parts[1]);
  if (net.isIPv4(ip)) return Number.isInteger(prefix) && prefix >= 0 && prefix <= 32;
  if (net.isIPv6(ip)) return Number.isInteger(prefix) && prefix >= 0 && prefix <= 128;
  return false;
}

const MIN_CIDR_PREFIX = 8;
const MAX_FORWARDED_DEPTH = 5;

function isOverlyPermissiveCidr(value: string): boolean {
  if (!value.includes('/')) return false;
  const prefix = Number(value.split('/')[1]);
  return Number.isInteger(prefix) && prefix < MIN_CIDR_PREFIX;
}

/**
 * Configure trusted proxy IPs/CIDR ranges used to parse `X-Forwarded-For`.
 * Only the proxies that directly connect to this server should be listed.
 * Overly broad ranges such as `0.0.0.0/0` are rejected because they allow
 * clients to spoof any source IP and bypass per-IP rate limiting.
 */
export function setTrustedProxies(proxies: string[] | undefined): void {
  if (proxies) {
    for (const p of proxies) {
      if (!isValidIpOrCidr(p)) {
        throw new Error(`Invalid trusted proxy value: ${p}. Must be a valid IP or CIDR range.`);
      }
      if (isOverlyPermissiveCidr(p)) {
        throw new Error(`Trusted proxy range too broad: ${p}. CIDR prefix must be at least /${MIN_CIDR_PREFIX}.`);
      }
    }
  }
  trustedProxies = proxies;
}

function ipv4ToLong(ip: string): number {
  const octets = ip.split('.').map(Number);
  return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
}

function ipv6ToBytes(ip: string): number[] {
  const bytes: number[] = [];
  if (ip.includes('::')) {
    const parts = ip.split('::');
    const left = parts[0] ? parts[0].split(':') : [];
    const right = parts[1] ? parts[1].split(':') : [];
    const missing = 8 - left.length - right.length;
    const groups = [...left, ...Array(missing).fill('0'), ...right];
    for (const group of groups) {
      const num = parseInt(group || '0', 16);
      bytes.push((num >> 8) & 0xff);
      bytes.push(num & 0xff);
    }
  } else {
    const groups = ip.split(':');
    for (const group of groups) {
      const num = parseInt(group || '0', 16);
      bytes.push((num >> 8) & 0xff);
      bytes.push(num & 0xff);
    }
  }
  return bytes;
}

function ipv6InCidr(ip: string, rangeIp: string, prefix: number): boolean {
  if (!net.isIPv6(ip) || !net.isIPv6(rangeIp)) return false;
  const ipBytes = ipv6ToBytes(ip);
  const rangeBytes = ipv6ToBytes(rangeIp);
  const fullBytes = Math.floor(prefix / 8);
  const remainingBits = prefix % 8;
  for (let i = 0; i < fullBytes; i++) {
    if (ipBytes[i] !== rangeBytes[i]) return false;
  }
  if (remainingBits > 0) {
    const mask = 0xff << (8 - remainingBits);
    if ((ipBytes[fullBytes] & mask) !== (rangeBytes[fullBytes] & mask)) return false;
  }
  return true;
}

function ipInCidr(ip: string, cidr: string): boolean {
  if (cidr.includes('/')) {
    const [rangeIp, prefixStr] = cidr.split('/');
    const prefix = Number(prefixStr);
    if (net.isIPv6(ip) || net.isIPv6(rangeIp)) {
      return ipv6InCidr(ip, rangeIp, prefix);
    }
    const ipLong = ipv4ToLong(ip);
    const rangeLong = ipv4ToLong(rangeIp);
    const mask = ~(2 ** (32 - prefix) - 1);
    return (ipLong & mask) === (rangeLong & mask);
  }
  return ip === cidr;
}

function isTrustedProxy(ip: string): boolean {
  if (!trustedProxies) return false;
  return trustedProxies.some((p) => ipInCidr(ip, p));
}

function sanitizeIp(input: string): string | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  if (net.isIPv4(cleaned)) return cleaned;
  if (net.isIPv6(cleaned)) {
    const v4mapped = cleaned.split(':').pop();
    if (v4mapped && v4mapped.includes('.') && net.isIPv4(v4mapped)) return v4mapped;
    return cleaned;
  }
  return null;
}

export function getClientIp(req: http.IncomingMessage): string | null {
  const remote = req.socket.remoteAddress || null;
  if (!remote) return null;
  if (!trustedProxies || trustedProxies.length === 0) return remote;

  if (isTrustedProxy(remote)) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      const ips = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
      // Limit chain length to mitigate DoS and spoofing via very long X-Forwarded-For headers.
      const depth = Math.min(ips.length, MAX_FORWARDED_DEPTH);
      for (let i = ips.length - 1; i >= ips.length - depth; i--) {
        const ip = ips[i];
        if (!sanitizeIp(ip)) continue;
        if (i === 0 || !isTrustedProxy(ip)) return ip;
      }
    }
  }
  return remote;
}

export function authenticate(req: http.IncomingMessage, configToken: string): boolean {
  const auth = req.headers['authorization'];
  if (!auth || typeof auth !== 'string') return false;
  const parts = auth.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return false;
  const hash1 = createHash('sha256').update(parts[1]).digest();
  const hash2 = createHash('sha256').update(configToken).digest();
  return timingSafeEqual(hash1, hash2);
}

function createServerOptions(tlsCertPath?: string, tlsKeyPath?: string): { key?: Buffer; cert?: Buffer } | undefined {
  if (!tlsCertPath || !tlsKeyPath) return undefined;
  return { key: fs.readFileSync(tlsKeyPath), cert: fs.readFileSync(tlsCertPath) };
}

function sendJson(res: http.ServerResponse, status: number, data: unknown, hstsHeader?: string): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'",
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (hstsHeader) headers['Strict-Transport-Security'] = hstsHeader;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

async function parseRequestBody(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  logger: Logger,
  clientIp: string,
): Promise<unknown | null> {
  const contentLength = Number.parseInt(req.headers['content-length'] || '0', 10);
  if (contentLength > MAX_BODY_SIZE) {
    sendJson(res, 413, { error: 'Request body too large' });
    return null;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    for await (const chunk of req) {
      totalBytes += Buffer.byteLength(chunk);
      if (totalBytes > MAX_BODY_SIZE) {
        logger.warn({ clientIp }, 'Request body exceeded max size during streaming');
        sendJson(res, 413, { error: 'Request body too large' });
        return null;
      }
      chunks.push(chunk);
    }
  } catch {
    sendJson(res, 400, { error: 'Request aborted' });
    return null;
  }

  const body = Buffer.concat(chunks).toString('utf-8');
  try {
    return JSON.parse(body);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON' });
    return null;
  }
}

function createRequestLogger(req: http.IncomingMessage, logger: Logger, clientIp: string, start: number) {
  return (statusCode: number) => {
    const ms = Date.now() - start;
    const safePath = typeof req.url === 'string' ? req.url.split('?')[0] : req.url;
    logger.info({ method: req.method, path: safePath, status: statusCode, ms, clientIp }, 'HTTP request');
  };
}

async function handleMcpGet(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  transport: StreamableHTTPServerTransport,
  logRequest: (status: number) => void,
  logger: Logger,
  clientIp: string,
): Promise<void> {
  try {
    await transport.handleRequest(req, res);
    logRequest(res.statusCode);
  } catch (err) {
    if (!res.headersSent) {
      logger.error({ errorType: err instanceof Error ? err.constructor.name : typeof err, clientIp }, 'MCP GET handler error');
      sendJson(res, 500, { error: 'Internal server error' });
    }
    logRequest(500);
  }
}

async function handleMcpPost(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  transport: StreamableHTTPServerTransport,
  logRequest: (status: number) => void,
  logger: Logger,
  clientIp: string,
): Promise<void> {
  const parsedBody = await parseRequestBody(req, res, logger, clientIp);
  if (parsedBody === null) return;

  try {
    await transport.handleRequest(req, res, parsedBody);
    logRequest(res.statusCode);
  } catch (err) {
    if (!res.headersSent) {
      logger.error({ errorType: err instanceof Error ? err.constructor.name : typeof err, clientIp }, 'MCP POST handler error');
      sendJson(res, 500, { error: 'Internal server error' });
    }
    logRequest(500);
  }
}

async function createMcpTransport(server: McpServer): Promise<StreamableHTTPServerTransport> {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });
  currentTransport = transport;

  try {
    await server.connect(transport);
  } catch (err) {
    currentTransport = null;
    throw new Error(`Failed to connect MCP server to HTTP transport: ${err instanceof Error ? err.message : String(err)}`);
  }

  return transport;
}

function buildRequestHandler(
  transport: StreamableHTTPServerTransport,
  logger: Logger,
  authToken: string | undefined,
  hstsHeader: string | undefined,
): http.RequestListener {
  return async (req, res) => {
    const clientIp = getClientIp(req);
    const start = Date.now();

    if (clientIp === null) {
      logger.warn({}, 'Unable to determine client IP, rejecting request');
      sendJson(res, 400, { error: 'Unable to determine client IP' }, hstsHeader);
      return;
    }

    const logRequest = createRequestLogger(req, logger, clientIp, start);

    try {
      if (isRateLimited(clientIp)) {
        sendJson(res, 429, { error: 'Too many requests. Please slow down.' }, hstsHeader);
        logRequest(429);
        return;
      }

      if (authToken && !authenticate(req, authToken)) {
        sendJson(res, 401, { error: 'Unauthorized' }, hstsHeader);
        logRequest(401);
        return;
      }

      if (req.method === 'GET' && req.url === '/health') {
        sendJson(res, 200, { status: 'ok' }, hstsHeader);
        logRequest(200);
        return;
      }

      if (req.method === 'GET' && req.url === '/mcp') {
        await handleMcpGet(req, res, transport, logRequest, logger, clientIp);
        return;
      }

      if (req.method === 'POST' && req.url === '/mcp') {
        await handleMcpPost(req, res, transport, logRequest, logger, clientIp);
        return;
      }

      sendJson(res, 404, { error: 'Not found' }, hstsHeader);
      logRequest(404);
    } catch (err) {
      logger.error({ errorType: err instanceof Error ? err.constructor.name : typeof err }, 'Unhandled HTTP request error');
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error' }, hstsHeader);
        logRequest(500);
      }
    }
  };
}

export async function startHttpServer(
  server: McpServer,
  logger: Logger,
  port: number,
  host: string,
  authToken?: string,
  tlsCertPath?: string,
  tlsKeyPath?: string,
): Promise<http.Server> {
  const transport = await createMcpTransport(server);

  const tlsOpts = createServerOptions(tlsCertPath, tlsKeyPath);

  if (tlsOpts) {
    logger.info('TLS enabled');
  }

  const hstsHeader = tlsOpts ? 'max-age=31536000; includeSubDomains' : undefined;

  const createServerFn = tlsOpts
    ? (handler: http.RequestListener) => https.createServer({ ...tlsOpts, requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, handler)
    : (handler: http.RequestListener) => http.createServer({ requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, handler);

  const handler = buildRequestHandler(transport, logger, authToken, hstsHeader);
  const httpServer = createServerFn(handler);

  if (host === '0.0.0.0') {
    logger.warn(
      'Binding to 0.0.0.0 exposes the MCP server to the network. Ensure MCP_AUTH_TOKEN is set and the network is trusted.'
    );
  }

  httpServer.timeout = 300_000;

  return new Promise<http.Server>((resolve, reject) => {
    httpServer.on('error', reject);
    httpServer.listen(port, host, () => {
      logger.info({ port, host }, 'HTTP transport listening');
      resolve(httpServer);
    });
  });
}
