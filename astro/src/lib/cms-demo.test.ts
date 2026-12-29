import { expect, it, vi } from 'vitest';
import { simulate } from './cms-demo';
import type { Draft, Snapshot } from './cms-content';

vi.mock('idb-keyval', () => {
  const db = new Map();
  return {
    set: async (key: string, value: unknown) => db.set(key, structuredClone(value)),
    get: async (key: string) => structuredClone(db.get(key)),
  };
});

it('saves one demo draft per path, rejects stale edits and deletes only the selected draft', async () => {
  const base = await simulate('main') as Snapshot;
  const create = (id: string): Draft => ({
    id, base, title: id, changes: { [id]: 'text' }, images: {}, operation: crypto.randomUUID(),
  });
  const a = create('notes/a.md');
  const b = create('notes/b.md');
  await simulate('save', a);
  await simulate('save', b);
  await expect(simulate('save', a)).rejects.toThrow();
  const snapshot = await simulate(a.id) as Snapshot;
  expect(snapshot.files[b.id]).toBeUndefined();
  expect(snapshot.files[a.id]).toBe('text');
  await simulate('delete', { ...a, base: snapshot });
  expect(await simulate('list')).toMatchObject([{ path: b.id, text: 'text' }]);
});
