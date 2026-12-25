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
const key = 'cms-demo-snapshots';
export async function simulate(path: string, draft?: Draft) {
  const snapshots: Record<string, Snapshot> = (await get(key)) ?? {};
  if (path === 'main') return { head: 'demo', files, revision: null };
  if (path === 'list') return Object.values(snapshots).map((item) => item.revision);
  if (path === 'delete' && draft?.base.revision) {
    const number = draft.base.revision.number;
    if (snapshots[number]?.head !== draft.base.head) throw new Error('Demo revision changed.');
    delete snapshots[number];
    await set(key, snapshots);
    return;
  }
  if (path === 'save' && draft) {
    const number = draft.base.revision?.number ?? Math.max(0, ...Object.keys(snapshots).map(Number)) + 1;
    if (draft.base.revision && snapshots[number]?.head !== draft.base.head)
      throw new Error('A newer demo save exists.');
    const revision = { number, title: draft.title, description: draft.description, url: '' };
    const snapshot = {
      revision,
      head: crypto.randomUUID(),
      files: { ...draft.base.files, ...draft.changes },
    };
    snapshots[number] = snapshot;
    await set(key, snapshots);
    return snapshot;
  }
  return snapshots[path];
}
