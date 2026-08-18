import { z } from 'zod';

export const IndexerIdSchema = z.number().int().positive().optional();

export const PreferredOrId = z
  .union([z.literal('preferred'), z.number().int().positive()])
  .default('preferred')
  .describe('"preferred" (indexer with lowest numeric priority) or a specific indexer id');

export function resolveIndexerId(value: 'preferred' | number, indexers: Array<{ id: number; priority?: number }>): number {
  if (value !== 'preferred') return value;
  const enabled = indexers.filter((i) => i.priority !== undefined);
  if (enabled.length === 0) {
    throw new Error('No enabled indexer with a priority found');
  }
  const best = enabled.reduce((a, b) => (a.priority! < b.priority! ? a : b));
  return best.id;
}
