import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ArrClient } from './arr/client.js';
import type { Config } from './config.js';
import type { Logger } from './logger.js';
import { buildTools, type ArrContext } from './tools/registry.js';
import { ToolInputError } from './tools/errors.js';
import packageJson from '../package.json' with { type: 'json' };

function normalizeToolError(
  err: unknown,
  toolName: string,
  logger: Logger
): { content: Array<{ type: 'text'; text: string }>; isError: boolean } {
  if (err instanceof ToolInputError || err instanceof z.ZodError) {
    const message = err instanceof ToolInputError ? err.message : 'Invalid input parameters';
    const issues = err instanceof z.ZodError
      ? err.issues.map((issue) => issue.path.join('.'))
      : undefined;
    logger.warn({ tool: toolName, issues }, 'Tool handler validation error');
    return {
      content: [{ type: 'text' as const, text: `Error: ${message}` }],
      isError: true,
    };
  }

  const status = typeof err === 'object' && err !== null && 'status' in err
    ? (err as { status: number }).status
    : undefined;
  const originalMessage = typeof err === 'object' && err !== null && 'message' in err
    ? String((err as { message: string }).message)
    : undefined;

  let safeMessage: string;
  if (status === 404) {
    safeMessage = 'Not found';
  } else if (status && status >= 400 && status < 500) {
    safeMessage = 'Bad request';
  } else {
    safeMessage = 'Internal server error';
  }

  if (!status || status >= 500) {
    logger.error({ status: status ?? 'unknown', tool: toolName }, 'Tool handler error');
  } else {
    logger.warn({ status: status ?? 'unknown', tool: toolName }, 'Tool handler warning');
  }

  if (originalMessage) {
    logger.debug({ detail: originalMessage, tool: toolName }, 'Tool handler error detail');
  }

  return {
    content: [{ type: 'text' as const, text: `Error: ${safeMessage}` }],
    isError: true,
  };
}

export function createServer(config: Config, clients: { radarr: ArrClient; sonarr: ArrClient }, logger: Logger): McpServer {
  const server = new McpServer({
    name: 'mcp-arr-lite',
    version: packageJson.version,
  });

  const tools = buildTools();
  const ctx: ArrContext = { clients, config, logger };

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema },
      async (args: Record<string, unknown>) => {
        try {
          return await tool.handler(args, ctx);
        } catch (err) {
          return normalizeToolError(err, tool.name, logger);
        }
      },
    );
  }

  return server;
}
