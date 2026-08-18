import type { ArrClient } from './client.js';

export interface Indexer {
  id: number;
  name: string;
  enable?: boolean;
  priority?: number;
  [key: string]: unknown;
}

/**
 * List configured indexers. The "preferred" indexer is the enabled one with
 * the lowest numeric priority (priority 1 wins over 2, 3, ...).
 */
export async function getIndexers(client: ArrClient): Promise<Indexer[]> {
  const indexers = await client.get<Indexer[]>('/api/v3/indexer');
  return indexers.filter((i) => i.enable !== false);
}

export function findPreferredIndexer(indexers: Indexer[]): Indexer | null {
  const enabled = indexers.filter((i) => i.enable !== false);
  if (enabled.length === 0) return null;
  return enabled.reduce((best, current) => {
    const bestP = best.priority ?? 0;
    const currP = current.priority ?? 0;
    return currP < bestP ? current : best;
  });
}

export function findIndexerById(indexers: Indexer[], id: number): Indexer | null {
  return indexers.find((i) => i.id === id) ?? null;
}
