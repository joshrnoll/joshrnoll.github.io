import { get, set } from 'idb-keyval';
import type { Snapshot, Draft } from './cms-content';

const raw = import.meta.glob<string>('../content/{blog/*.md,notes/*.md,site/*.yaml}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const files = Object.fromEntries(
  Object.entries(raw).map(([key, value]) => [key.slice('../content/'.length), value]),
);
const key = 'cms-demo-documents';
export async function simulate(path: string, draft?: Draft) {
  const snapshots: Record<string, Snapshot> = (await get(key)) ?? {};
  if (path === 'main') return { head: 'demo', files, revision: null };
  if (path === 'list') return Object.values(snapshots).map((item) => item.revision);
  if ((path === 'delete' || path === 'save') && draft) {
    const id = draft.base.revision?.path ?? draft.id;
    if (snapshots[id]?.head !== draft.base.revision?.head)
      throw new Error('A newer demo save exists.');
    if (path === 'delete') {
      delete snapshots[id];
      await set(key, snapshots);
      return;
    }
    const head = crypto.randomUUID();
    const text = draft.changes[id] ?? draft.base.files[id];
    const snapshot = {
      revision: { path: id, title: draft.title, text, head },
      head,
      files: { ...files, [id]: text },
    };
    snapshots[id] = snapshot;
    await set(key, snapshots);
    return snapshot;
  }
  return snapshots[path];
}
