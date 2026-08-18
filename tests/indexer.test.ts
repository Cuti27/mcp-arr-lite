import { describe, it, expect } from 'vitest';
import { findPreferredIndexer, findIndexerById } from '../src/arr/indexer.js';

describe('findPreferredIndexer', () => {
  it('returns the enabled indexer with the lowest priority number', () => {
    const indexers = [
      { id: 1, name: 'A', priority: 3 },
      { id: 2, name: 'B', priority: 1 },
      { id: 3, name: 'C', priority: 2 },
    ];
    expect(findPreferredIndexer(indexers)?.id).toBe(2);
  });

  it('ignores disabled indexers', () => {
    const indexers = [
      { id: 1, name: 'A', priority: 1, enable: false },
      { id: 2, name: 'B', priority: 2, enable: true },
    ];
    expect(findPreferredIndexer(indexers)?.id).toBe(2);
  });

  it('returns null when no enabled indexers exist', () => {
    expect(findPreferredIndexer([])).toBeNull();
  });
});

describe('findIndexerById', () => {
  it('finds an indexer by id', () => {
    const indexers = [{ id: 5, name: 'X', priority: 1 }];
    expect(findIndexerById(indexers, 5)?.name).toBe('X');
  });

  it('returns null when not found', () => {
    expect(findIndexerById([{ id: 5, name: 'X', priority: 1 }], 9)).toBeNull();
  });
});
