import { get } from 'idb-keyval';
import type { Files } from './cms-content';

let privateUploads: Files = {};
export function setPrivateUploads(uploads: Files = {}) {
  privateUploads = uploads;
}

export async function loadImage(image: HTMLImageElement, src: string, head: string) {
  if (src.startsWith('/uploads/')) {
    const data =
      (await get<string>('board-image/' + src.slice(1)).catch(() => undefined)) ??
      privateUploads[src.slice(1)] ??
      (await get<string>('image/' + src.slice(1)).catch(() => undefined));
    if (data) {
      const ext = src.split('.').pop();
      image.src = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + data;
      return;
    }
    if (head)
      image.addEventListener(
        'error',
        () => {
          image.src =
            'https://raw.githubusercontent.com/joshrnoll/joshrnoll.github.io/' + head + '/astro/public' + src;
        },
        { once: true },
      );
  }
  image.src = src;
}

export function pickImage(
  files: Files,
  head: string,
  insert: (src: string, alt: string) => void,
  boards = new Map<string, { name: string; alt: string; edit?: () => void; pending: boolean }>(),
) {
  const dialog = document.querySelector<HTMLDialogElement>('#image-library')!;
  const search = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
  const grid = dialog.querySelector<HTMLElement>('.image-grid')!;
  const alt = dialog.querySelector<HTMLInputElement>('#image-description')!;
  const submit = dialog.querySelector<HTMLButtonElement>('[type=submit]')!;
  const more = dialog.querySelector<HTMLButtonElement>('#more-images')!;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const catalog: string[] = JSON.parse(dialog.dataset.images!);
  const paths = new Set(boards.keys());
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.textContent = 'Edit original';
  const decorative = document.createElement('button');
  decorative.type = 'button';
  decorative.textContent = 'Insert as decorative';
  decorative.onclick = () => {
    dialog.close();
    insert(selected, '');
  };
  const actions = document.createElement('div');
  actions.className = 'controls';
  actions.append(edit, decorative);
  submit.before(actions);
  // Include uploads referenced by the active branch before the next site build.
  for (const text of Object.values(files)) {
    for (const match of text.matchAll(/\/uploads\/[a-f0-9-]{36}\.(?:png|webp|gif|jpg)\b/g))
      paths.add(match[0]);
  }
  catalog.forEach((path) => paths.add(path));
  let selected = '';
  let results: string[] = [];
  let count = 0;

  function nextPage() {
    for (const path of results.slice(count, count + 24)) {
      const button = document.createElement('button');
      button.type = 'button';
      const board = boards.get(path);
      button.title = board
        ? board.name + (board.pending ? ' · Replacement pending' : '')
        : decodeURIComponent(path);
      button.setAttribute('aria-pressed', 'false');
      const image = document.createElement('img');
      image.loading = 'lazy';
      image.alt = '';
      void loadImage(image, path, head);
      const label = document.createElement('span');
      label.textContent = button.title.split('/').pop()!;
      button.append(image, label);
      button.onclick = () => {
        grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        if (selected !== path) alt.value = board?.alt ?? '';
        actions.hidden = !board;
        edit.hidden = !board?.edit;
        edit.onclick = () => {
          dialog.close();
          board?.edit?.();
        };
        selected = path;
        submit.disabled = false;
        status.textContent = button.title;
      };
      grid.append(button);
      count++;
    }
    more.hidden = count >= results.length;
  }

  function filter() {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    results = [...paths].filter((path) => {
      const value = (decodeURIComponent(path) + ' ' + (boards.get(path)?.name ?? '')).toLowerCase();
      return terms.every((term) => value.includes(term));
    });
    count = 0;
    selected = '';
    alt.value = '';
    actions.hidden = true;
    submit.disabled = true;
    grid.replaceChildren();
    grid.scrollTop = 0;
    status.textContent = results.length ? results.length + ' images' : 'No images match your search.';
    nextPage();
  }

  search.value = '';
  search.oninput = filter;
  more.onclick = nextPage;
  dialog.onclose = () => {
    grid.replaceChildren();
    actions.remove();
  };
  dialog.querySelector('form')!.onsubmit = (event) => {
    event.preventDefault();
    if (!selected) return;
    if (boards.has(selected) && !alt.value.trim()) {
      status.textContent = 'Describe the image or choose Insert as decorative.';
      alt.focus();
      return;
    }
    dialog.close();
    insert(selected, alt.value.trim());
  };
  filter();
  dialog.showModal();
}
