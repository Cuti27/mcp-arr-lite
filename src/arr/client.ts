import type { Logger } from '../logger.js';

export const MAX_RESPONSE_SIZE = 10_485_760;
export const MAX_ERROR_RESPONSE_SIZE = 1_048_576;

export interface ArrError {
  status: number;
  message: string;
  details?: unknown;
}

/**
 * Minimal typed client for the Radarr/Sonarr REST APIs.
 *
 * All "Arr" apps expose the same shape: JSON under `/api/v3/*`, authenticated
 * with an `X-Api-Key` header. This client is intentionally small — Navi only
 * needs a handful of operations per app.
 */
export class ArrClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly appName: string;
  private readonly logger: Logger;
  private readonly timeout: number;

  constructor(baseUrl: string, apiKey: string, appName: string, logger: Logger, timeout = 30_000) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.apiKey = apiKey;
    this.appName = appName;
    this.logger = logger;
    this.timeout = timeout;
  }

  private fullPath(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private async requestRaw(
    method: string,
    path: string,
    query?: Record<string, string | number | undefined>,
    body?: unknown,
    retries = 3
  ): Promise<Response> {
    if (retries < 1) {
      throw new RangeError('retries must be >= 1');
    }

    const url = new URL(this.fullPath(path));
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        url.searchParams.set(key, String(value));
      }
    }

    const headers: Record<string, string> = {
      'X-Api-Key': this.apiKey,
      'Content-Type': 'application/json',
    };

    for (let attempt = 1; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);
      try {
        const response = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
          redirect: 'manual',
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location') ?? 'unknown';
          const error: ArrError = {
            status: response.status,
            message: `Redirect to ${location} not followed`,
          };
          this.logger.warn({ status: response.status, url, location }, `${this.appName} API redirect rejected`);
          throw error;
        }

        if (!response.ok) {
          const text = await readErrorStreamWithLimit(response.body, MAX_ERROR_RESPONSE_SIZE);
          const error: ArrError = {
            status: response.status,
            message: text || response.statusText,
          };
          this.logger.warn({ status: response.status, url }, `${this.appName} API error`);
          throw error;
        }

        return response;
      } catch (err) {
        const canRetry = isRetryableError(err) && attempt < retries;
        if (canRetry) {
          this.logger.warn({ attempt, url, status: isArrError(err) ? (err as { status: number }).status : undefined }, `Retrying ${this.appName} request`);
          await sleep(1000 * attempt);
          continue;
        }
        throw err instanceof Error || isArrError(err)
          ? err
          : new Error(String(err));
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error('Unreachable');
  }

  private async request<T>(
    method: string,
    path: string,
    query?: Record<string, string | number | undefined>,
    body?: unknown,
    retries = 3
  ): Promise<T | undefined> {
    const response = await this.requestRaw(method, path, query, body, retries);

    if (response.status === 204) {
      return undefined;
    }

    const text = await readStreamWithLimit(response.body, MAX_RESPONSE_SIZE);
    return JSON.parse(text) as T;
  }

  async get<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T> {
    const result = await this.request<T>('GET', path, query);
    if (result === undefined) {
      throw new Error(`Expected response body for GET ${path}`);
    }
    return result;
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const result = await this.request<T>('POST', path, undefined, body);
    if (result === undefined) {
      throw new Error(`Expected response body for POST ${path}`);
    }
    return result;
  }

  async postNoContent(path: string, body?: unknown): Promise<void> {
    await this.request<undefined>('POST', path, undefined, body);
  }
}

async function readStreamWithLimit(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error(`Response too large: ${total} bytes exceeds limit of ${limit} bytes`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(concatBuffers(chunks));
}

function concatBuffers(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (err instanceof TypeError && isNetworkError(err)) return true;
  if (isArrError(err) && err.status >= 500) return true;
  return false;
}

function isNetworkError(err: TypeError): boolean {
  const msg = err.message.toLowerCase();
  return msg.includes('fetch failed') || msg.includes('econnrefused')
    || msg.includes('enotfound') || msg.includes('econnreset')
    || msg.includes('etimedout') || msg.includes('network');
}

export function isArrError(err: unknown): err is ArrError {
  return typeof err === 'object' && err !== null
    && typeof (err as ArrError).status === 'number'
    && typeof (err as ArrError).message === 'string';
}

async function readErrorStreamWithLimit(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      truncated = true;
      const keep = value.length - (total - limit);
      if (keep > 0) chunks.push(value.slice(0, keep));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const text = new TextDecoder().decode(concatBuffers(chunks));
  return truncated ? `${text}\n[truncated]` : text;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
