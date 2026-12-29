import { get, keys } from 'idb-keyval';
import type { Draft } from './cms-content';

// Several old drafts may edit the same path. Never choose a winner automatically.
export async function recoverDrafts(prefix: string) {
  const records = [];
  for (const key of await keys<string>()) {
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const item = await get<Draft>(key);
    if (!item) continue;
    for (const [path, data] of Object.entries(item.images)) {
      if (data === 'cached') item.images[path] = await get('image/' + path) ?? data;
    }
    records.push(item);
  }
  const file = new File([JSON.stringify(records, null, 2)], 'prior-local-drafts.json', {
    type: 'application/json',
  });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
