import type { mountCanvas } from './whiteboard-canvas';
import { cleanPng, publishReplacement, readPublicPng } from './whiteboard-github';
import { revisionsApi } from './cms-github';
import type { LocalBoard, Whiteboards, Insert } from './whiteboards';
import './whiteboard.css';

let loading: Promise<typeof import('./whiteboard-canvas')> | undefined;
export function preload() {
  return (loading ??= loadCanvas());
}
async function loadCanvas(): Promise<typeof import('./whiteboard-canvas')> {
  if (import.meta.env.DEV) return import('./whiteboard-canvas');
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = '/admin/whiteboard-canvas.css';
  document.head.append(css);
  const path = '/admin/whiteboard-canvas.js';
  return import(/* @vite-ignore */ path);
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function image(png: string, alt: string) {
  const img = node('img');
  img.alt = alt;
  img.src = 'data:image/png;base64,' + png;
  return img;
}

function ask(title: string, value: string, action: string, decorative = false) {
  const dialog = node('dialog');
  dialog.className = 'board-question';
  const form = node('form');
  const label = node('label', title);
  const input = node('input');
  input.value = value;
  input.required = true;
  input.maxLength = 500;
  label.append(input);
  const cancel = node('button', 'Cancel');
  cancel.type = 'button';
  cancel.onclick = () => dialog.close();
  form.append(label, cancel, node('button', action));
  if (decorative) {
    const blank = node('button', 'Decorative');
    blank.type = 'button';
    blank.onclick = () => dialog.close('blank');
    form.append(blank);
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (input.value.trim()) dialog.close('ok');
  };
  dialog.append(form);
  document.body.append(dialog);
  return new Promise<string | null>((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok' ? input.value.trim() : dialog.returnValue === 'blank' ? '' : null);
    };
    dialog.showModal();
    input.select();
  });
}

export async function show(
  service: Whiteboards,
  load: () => Promise<LocalBoard[]>,
  insert?: Insert,
  id?: string,
) {
  const dialog = node('dialog');
  dialog.className = 'board-room';
  dialog.setAttribute('aria-label', 'Whiteboard');
  const header = node('header');
  const area = node('section');
  const status = node('output', 'Opening whiteboards…');
  dialog.append(header, area, status);
  document.body.append(dialog);
  dialog.showModal();
  let canvas: Awaited<ReturnType<typeof mountCanvas>> | undefined;
  let active: LocalBoard | undefined;
  let busy = false;
  let timer = 0;
  let boards: LocalBoard[] = [];
  function error(e: unknown) {
    status.textContent = e instanceof Error ? e.message : String(e);
  }
  async function run(fn: () => unknown) {
    if (busy) return;
    busy = true;
    header.inert = true;
    area.inert = true;
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      busy = false;
      header.inert = false;
      area.inert = false;
      if (canvas && dialog.open) area.querySelector<HTMLElement>('.excalidraw')?.focus();
    }
  }
  function action(text: string, fn: () => unknown) {
    const button = node('button', text);
    button.onclick = () => void run(fn);
    return button;
  }
  async function flush() {
    clearTimeout(timer);
    if (active?.dirty) await service.remember(active);
  }
  function changed() {
    if (!active) return;
    active.dirty = true;
    status.textContent = 'Local edits · Save privately to sync';
    clearTimeout(timer);
    timer = window.setTimeout(() => void flush().catch(error), 300);
  }
  function leave() {
    canvas?.destroy();
    canvas = undefined;
    active = undefined;
    header.replaceChildren();
    area.replaceChildren();
    area.className = 'board-list';
  }
  async function close() {
    await flush();
    leave();
    dialog.close();
    dialog.remove();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    void run(close);
  };
  const visibility = () => {
    if (document.hidden) void flush().catch(error);
  };
  document.addEventListener('visibilitychange', visibility);
  dialog.onclose = () => document.removeEventListener('visibilitychange', visibility);

  async function create(scene = '', name = 'Untitled board') {
    const title = await ask('Board name', name, 'Create board');
    if (!title) return;
    await flush();
    const b = { id: crypto.randomUUID(), name: title, scene, deleted: false, images: {}, dirty: true };
    await service.remember(b);
    boards.unshift(b);
    await edit(b);
  }

  async function library() {
    await flush();
    leave();
    header.append(
      node('h1', 'Whiteboard'),
      action('New board', () => create()),
      action('Close', close),
    );
    status.textContent = navigator.onLine
      ? 'Autosaves stay on this device until you save privately.'
      : 'Offline · Local boards only';
    if (!boards.length) area.append(node('p', 'Create a board to sketch a diagram or annotate an image.'));
    for (const b of boards) {
      const row = node('article');
      const last = Object.values(b.images).at(-1)?.versions.at(-1);
      if (last) row.append(image(last.png, b.name));
      const info = node('div');
      info.append(
        node('h2', b.name),
        node(
          'small',
          b.deleted
            ? 'Images only'
            : b.dirty
              ? 'Local edits'
              : b.number
                ? 'Private PR #' + b.number
                : 'On this device',
        ),
      );
      row.append(info);
      if (!b.deleted) row.append(action('Open', () => edit(b)));
      if (last) row.append(action('Exports', () => history(b)));
      area.append(row);
    }
  }

  async function save(b: LocalBoard) {
    await flush();
    status.textContent = 'Saving privately…';
    const saved = await service.save(b);
    Object.assign(b, saved, { dirty: false });
    status.textContent = b.number ? 'Saved privately · PR #' + b.number : 'Saved on this device';
  }

  async function use(b: LocalBoard, path: string) {
    const item = b.images[path];
    const alt = await ask('Describe this image in your post', item.alt, 'Insert image', true);
    if (alt === null) return;
    if (item.alt !== alt) {
      item.alt = alt;
      b.dirty = true;
      await service.remember(b);
    }
    await service.cache(path, item.versions.at(-1)!.png);
    await close();
    insert?.('/' + path, alt);
  }

  async function exportImage(b: LocalBoard, path?: string, add = false) {
    const value = await canvas!.exportPNG();
    if (!value) return;
    const previous = path ? b.images[path] : undefined;
    const name = previous?.name ?? (await ask('Image name', b.name, 'Save image'));
    if (!name) return;
    const key = path ?? 'uploads/' + crypto.randomUUID() + '.png';
    const item = (b.images[key] ??= { name, alt: '', versions: [] });
    item.versions.push({ ...value, png: cleanPng(value.png), date: new Date().toISOString() });
    b.scene = value.scene;
    changed();
    await flush();
    await service.cache(key, item.versions.at(-1)!.png);
    status.textContent = 'Export saved locally · Save privately to sync';
    if (add) await use(b, key);
  }

  async function edit(b: LocalBoard) {
    await flush();
    leave();
    active = b;
    const title = node('input');
    title.value = b.name;
    title.setAttribute('aria-label', 'Board name');
    title.onchange = () => {
      b.name = title.value.trim() || b.name;
      title.value = b.name;
      changed();
    };
    header.append(
      action('Boards', library),
      title,
      action('Save privately', () => save(b)),
      action('Export PNG', () => exportImage(b)),
    );
    if (insert) header.append(action('Export & insert', () => exportImage(b, undefined, true)));
    header.append(
      action('Exports', () => history(b)),
      action('Close', close),
    );
    area.className = 'board-drawing';
    status.textContent = 'Loading canvas…';
    const { mountCanvas } = await preload();
    canvas = await mountCanvas(area, b.scene, (scene) => {
      b.scene = scene;
      changed();
    });
    status.textContent = b.dirty ? 'Local edits · Save privately to sync' : b.name;
  }

  async function replacement(b: LocalBoard, path: string, png: string) {
    if (b.dirty || !b.head) throw new Error('Save privately before publishing a replacement.');
    const token = service.token();
    const main = await revisionsApi(token, 'main');
    const live = await readPublicPng(token, path, main.head);
    if (!live) throw new Error('Publish a post with this image first.');
    const refs = Object.keys(main.files).filter((k) => main.files[k].includes('/' + path));
    const review = node('dialog');
    review.className = 'board-review';
    review.append(
      node('h2', 'Replace image everywhere?'),
      node('p', '/' + path),
      node('strong', 'Live'),
      image(live, 'Live image'),
      node('strong', 'Replacement'),
      image(png, 'Replacement'),
      node('p', 'Known references: ' + (refs.join(', ') || 'None found')),
      node(
        'p',
        'This commits only the replacement PNG to public main. Cached copies may take time to change.',
      ),
    );
    const cancel = node('button', 'Cancel'),
      publish = node('button', 'Publish replacement');
    cancel.onclick = () => review.close();
    publish.onclick = () => review.close('publish');
    review.append(cancel, publish);
    document.body.append(review);
    await new Promise<void>((resolve) => {
      review.onclose = () => resolve();
      review.showModal();
    });
    review.remove();
    if (review.returnValue !== 'publish') return;
    await publishReplacement(token, path, png, main.head);
    await service.published(path, png);
    await history(b);
    status.textContent = 'Published to main. The site updates after deployment.';
  }

  async function history(b: LocalBoard) {
    await flush();
    leave();
    active = b;
    header.append(action('Boards', library), node('h1', b.name));
    if (!b.deleted) header.append(action('Edit board', () => edit(b)));
    if (b.dirty)
      header.append(
        action('Save privately', async () => {
          await save(b);
          await history(b);
        }),
      );
    header.append(action('Close', close));
    status.textContent = 'Choose Update to reuse an image URL. New exports have their own URLs.';
    if (!Object.keys(b.images).length) area.append(node('p', 'This board has no exports yet.'));
    for (const [path, item] of Object.entries(b.images)) {
      const live = service.publicImage(path);
      for (const [index, v] of [...item.versions].reverse().entries()) {
        const row = node('article');
        const info = node('div');
        const state =
          live === v.png ? 'Live' : index ? 'Previous version' : live ? 'Replacement pending' : 'Private';
        info.append(node('h2', item.name), node('small', state + ' · ' + new Date(v.date).toLocaleString()));
        row.append(image(v.png, item.name), info);
        if (!index && !b.deleted)
          row.append(
            action('Update', async () => {
              await edit(b);
              await exportImage(b, path);
            }),
          );
        if (!index && insert) row.append(action('Insert', () => use(b, path)));
        if (v.scene && !b.deleted)
          row.append(action('Open as new board', () => create(v.scene, b.name + ' copy')));
        if (live && live !== v.png)
          row.append(
            action(index ? 'Restore PNG' : 'Publish replacement', () => replacement(b, path, v.png)),
          );
        area.append(row);
      }
    }
    if (!b.deleted)
      area.append(
        action('Delete board', async () => {
          if (
            !confirm(
              'Delete the editable board and its snapshots? PNGs remain available. Older Git commits may retain the originals.',
            )
          )
            return;
          const removed = structuredClone(b);
          removed.deleted = true;
          removed.scene = '';
          for (const im of Object.values(removed.images)) for (const v of im.versions) v.scene = '';
          if (b.head) await save(removed);
          else if (Object.keys(b.images).length) await service.remember(removed);
          else await service.remove(b);
          active = undefined;
          boards = boards.filter((item) => item !== b);
          if (Object.keys(removed.images).length) boards.push(removed);
          await library();
        }),
      );
  }

  header.append(action('Close', close));
  await run(async () => {
    boards = (await load()).filter((b) => !b.deleted || Object.keys(b.images).length);
    const selected = boards.find((b) => b.id === id && !b.deleted);
    if (selected) await edit(selected);
    else await library();
  });
}
