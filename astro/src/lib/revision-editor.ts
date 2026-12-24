import { renderWriting } from './cms-writing';
import { pickImage } from './cms-images';
import { get, set, del, keys } from 'idb-keyval';
import { parse } from 'yaml';
import {
  newPost,
  postIndex,
  readPost,
  slugify,
  validate,
  validateSite,
  type Draft,
  type Files,
  type Revision,
  type Snapshot,
} from './cms-content';
import { editHome } from './cms-home';
import type { NoteEditor } from './note-editor';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const site = element<HTMLIFrameElement>('site');
const picker = element<HTMLSelectElement>('picker');
const more = element<HTMLDetailsElement>('more');
const panel = element<HTMLDialogElement>('panel');
const fields = element('fields');
const revisionDialog = element<HTMLDialogElement>('revision-dialog');
const worker = new URL(document.body.dataset.worker!);
const demo = import.meta.env.DEV && document.body.dataset.demo === 'true';
const prefix = demo ? 'demo-draft/' : 'github-draft/';
const sessionKey = prefix + 'session';
const noteCanvas = '/admin/revisions/note/';
let session = sessionStorage.getItem(sessionKey) ?? '';
let popup: Window | null = null;
let main: Snapshot;
let draft: Draft | undefined;
let revisions: Revision[] = [];
let comparing = false;
let busy = false;
let path = '';
let autoSlug = false;
let source = false;
let sourceOnly = false;
const local = new Map<string, string>();
let index: ReturnType<typeof postIndex> = [];
const editable = () => !!session && !!draft && !comparing && !busy;
const files = () => (draft && !comparing ? { ...draft.base.files, ...draft.changes } : main.files);
const message = (text: string) => {
  element('status').textContent = text;
};

function setSession(value: string) {
  session = value;
  sessionStorage.setItem(sessionKey, value);
}

async function api<T>(route: string, method = 'GET', value?: unknown): Promise<T> {
  if (import.meta.env.DEV && demo) return (await import('./cms-demo')).simulate(route, draft) as Promise<T>;
  const response = await fetch(new URL('/revisions/' + route, worker), {
    method,
    headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
    body: value ? JSON.stringify(value) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401) {
      setSession('');
      draft = undefined;
      path = '';
      site.src = '/';
    }
    throw new Error(data.error ?? 'Request failed.');
  }
  return data;
}

async function run(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  site.inert = true;
  more.open = false;
  controls();
  try {
    await action();
  } catch (error) {
    message(error instanceof Error ? error.message : 'Request failed.');
  } finally {
    busy = false;
    site.inert = false;
    controls();
    paintCanvas();
  }
}

function storageId(item: Draft) {
  return String(item.base.revision?.number ?? item.id);
}

function persist(item: Draft) {
  const id = storageId(item);
  local.set(id, item.title);
  return set(prefix + id, item).catch(() => message('Browser storage is full. Keep this tab open and save.'));
}

function change(file: string, value: string) {
  if (!draft || !editable()) return;
  if (draft.base.files[file] === value) delete draft.changes[file];
  else draft.changes[file] = value;
  draft.operation = crypto.randomUUID();
  void persist(draft);
  const count = Object.keys(draft.changes).length;
  message(
    count
      ? count + (count === 1 ? ' changed file' : ' changed files') + ' · Local draft'
      : 'No pending changes',
  );
  element<HTMLButtonElement>('save').disabled = count === 0;
}

function controls() {
  const id = draft ? storageId(draft) : 'main';
  const options = new Map<string, string>([['main', 'Main'], ...local]);
  revisions.forEach((pr) => options.set(String(pr.number), '#' + pr.number + ' ' + pr.title));
  picker.replaceChildren(...Array.from(options, ([key, title]) => new Option(title, key)));
  picker.value = id;
  if (!busy && main) {
    sessionStorage.setItem(prefix + 'active', id);
    sessionStorage.setItem(prefix + 'post', path);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.toolbar button, #picker'))
    button.disabled = busy;
  element('signin').hidden = !!session;
  element('picker-label').hidden = more.hidden = !session;
  element('new-revision').hidden = !session || !!draft;
  element('library').hidden = !session || !main;
  for (const key of ['new-note', 'new-article', 'save', 'settings', 'discard'])
    element(key).hidden = !editable();
  element<HTMLButtonElement>('save').disabled = !draft || busy || !Object.keys(draft.changes).length;
  element('compare').hidden = !draft;
  element('compare').textContent = comparing ? 'Back to revision' : 'Compare with main';
  element('compare').setAttribute('aria-pressed', String(comparing));
  element('metadata').hidden = element('source').hidden = !path || !editable() || !files()[path];
  if (sourceOnly) element('source').hidden = true;
  element('source').textContent = source ? 'Visual editor' : 'Edit Markdown';
  element('remove-note').hidden = !path || !editable() || !draft?.changes[path] || !!draft.base.files[path];
  const link = element<HTMLAnchorElement>('pull');
  link.hidden = !draft?.base.revision?.url;
  link.href = draft?.base.revision?.url ?? '';
}

function navigate(url: string) {
  more.open = false;
  if (site.contentDocument?.location.pathname !== url) site.src = url;
  else paintCanvas();
  controls();
}

function openPost(file: string, fresh = false) {
  path = file;
  autoSlug = fresh;
  source = false;
  navigate(noteCanvas);
}

function rename(slug: string) {
  if (!draft || draft.base.files[path] || !slug) return;
  const next = path.split('/')[0] + '/' + slug + '.md';
  if (next === path || files()[next]) return;
  draft.changes[next] = draft.changes[path];
  delete draft.changes[path];
  path = next;
  sessionStorage.setItem(prefix + 'post', path);
}

function paintCanvas() {
  const doc = site.contentDocument;
  if (!doc || !main || !session) return;
  const content = files();
  if (doc.location.pathname === '/' || doc.location.pathname === '/posts/') {
    index = postIndex(content);
    renderWriting(doc, index);
  }
  if (doc.location.pathname === '/') {
    editHome(doc, content, editable(), change);
    return;
  }
  const body = doc.querySelector<NoteEditor>('note-editor');
  if (!body?.display) return;
  const title = doc.querySelector<HTMLElement>('[data-cms-note-title]')!;
  const date = doc.querySelector<HTMLTimeElement>('[data-cms-note-date]')!;
  const raw = content[path];
  body.hidden = date.hidden = !raw;
  title.contentEditable = editable() && raw ? 'plaintext-only' : 'false';
  title.dataset.placeholder = 'Untitled';
  if (!raw) {
    title.textContent = 'New in this revision';
    return;
  }
  const post = readPost(raw);
  title.textContent = String(post.meta.get('title'));
  date.textContent = new Date(String(post.meta.get('date'))).toLocaleDateString('en-US', {
    dateStyle: 'long',
  });
  let file = path;
  const owner = draft;
  let markdown = post.body;
  let metadataChanged = false;
  const save = () => {
    if (owner === draft && file === path) change(file, post.write(markdown, metadataChanged));
  };
  title.onbeforeinput = (event) => {
    if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
      event.preventDefault();
      body.focusBody();
    }
  };
  title.oninput = () => {
    const value = title.innerText.replace(/[\r\n]+/g, ' ');
    if (autoSlug) {
      rename(slugify(value));
      file = path;
    }
    post.meta.set('title', value);
    metadataChanged = true;
    save();
  };
  const risky =
    /<(?:img|div|video|iframe|details|table|figure|style|script|span|a|br)\b|<!--|^\s*\|.*\||^\[.+?\]:/im.test(
      markdown,
    );
  sourceOnly = risky;
  source = source || risky;
  const head = demo ? '' : comparing ? main.head : (draft?.base.head ?? main.head);
  body.pickImage = (insert) => pickImage(files(), head, insert);
  body.display(
    post,
    markdown,
    editable(),
    (value) => {
      markdown = value;
      save();
    },
    source,
    async (file, data) => {
      if (!owner || draft !== owner || !editable()) throw new Error('Open a revision to upload an image.');
      await set('image/' + file, data);
      owner.images[file] = 'cached';
    },
    head,
  );
  controls();
  body.title = risky ? 'Markdown mode preserves embedded markup and tables' : '';
}

function watchCanvas() {
  const doc = site.contentDocument;
  if (!doc) return;
  const toolbar = document.querySelector<HTMLElement>('.toolbar')!;
  const syncToolbar = () => {
    if (site.contentDocument === doc) toolbar.hidden = !!doc.querySelector('#tag-panel[open]');
  };
  syncToolbar();
  doc.addEventListener('toggle', syncToolbar, true);
  doc.addEventListener('astro:page-load', syncToolbar);
  doc.addEventListener('astro:page-load', paintCanvas);
  doc.addEventListener(
    'click',
    (event) => {
      more.open = false;
      const link = (event.target as Element).closest('a');
      if (!link || !session || !main || link.origin !== location.origin) return;
      if (link.isContentEditable || (event.target as HTMLElement).isContentEditable) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (
        event.ctrlKey ||
        event.metaKey ||
        link.target === '_blank' ||
        link.pathname === doc.location.pathname
      )
        return;
      const post = index.find((item) => item.href === link.pathname);
      if (post) {
        event.preventDefault();
        event.stopPropagation();
        openPost(post.path);
      } else if (link.pathname === '/posts/' && !link.hash && !link.search) {
        // Load the archive in its own document, just like the writing canvas.
        event.preventDefault();
        event.stopPropagation();
        path = '';
        navigate('/posts/');
      } else if (link.pathname !== noteCanvas) {
        path = '';
        controls();
      }
    },
    true,
  );
  paintCanvas();
}
site.onload = watchCanvas;
watchCanvas();

async function select(id: string) {
  const saved = await get<Draft>(prefix + id);
  if (id === 'main') {
    main = await api<Snapshot>('main');
    draft = undefined;
  } else if (saved && (!saved.base.revision || Object.keys(saved.changes).length)) {
    draft = saved;
  } else {
    const base = await api<Snapshot>(id);
    if (!base?.revision) throw new Error('Revision missing.');
    draft = {
      id,
      base,
      title: base.revision.title,
      description: base.revision.description,
      changes: {},
      images: {},
      operation: crypto.randomUUID(),
    };
  }
  comparing = false;
  source = autoSlug = false;
  index = postIndex(files());
  message(draft ? 'Tap text to edit or open Posts.' : 'Main · Read only');
}

async function connect() {
  const [list, baseline] = await Promise.all([api<Revision[]>('list'), api<Snapshot>('main')]);
  revisions = list;
  main = baseline;
  index = postIndex(main.files);
  local.clear();
  for (const key of await keys<string>()) {
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const item = await get<Draft>(key);
    if (item) local.set(storageId(item), item.title);
  }
  const last = sessionStorage.getItem(prefix + 'active');
  if (last && (local.has(last) || revisions.some((pr) => String(pr.number) === last))) {
    await select(last);
    const lastPath = sessionStorage.getItem(prefix + 'post');
    if (lastPath && files()[lastPath]) openPost(lastPath);
  } else message('Choose a revision or start a new one.');
}
element('signin').onclick = () => {
  if (demo) {
    setSession('demo');
    void run(connect);
    return;
  }
  const url = new URL('/auth', worker);
  url.search = new URLSearchParams({ mode: 'revisions', origin: location.origin }).toString();
  popup = window.open(url, 'site-revision-signin', 'popup,width=560,height=720');
  message(popup ? 'Continue sign-in in the GitHub window.' : 'Allow pop-ups to sign in.');
};
window.addEventListener('message', (event) => {
  if (!popup || event.source !== popup || event.origin !== worker.origin || typeof event.data !== 'string')
    return;
  if (event.data === 'authorizing:revisions') {
    popup.postMessage(event.data, worker.origin);
    return;
  }
  const result = /^authorization:revisions:(success|error):([\s\S]+)$/.exec(event.data);
  if (!result) return;
  popup.close();
  popup = null;
  const payload = JSON.parse(result[2]) as { session?: string; message?: string };
  if (result[1] === 'success' && payload.session) {
    setSession(payload.session);
    void run(connect);
  } else message(payload.message ?? 'Sign-in failed.');
});

element('signout').onclick = () =>
  void run(async () => {
    try {
      await api('session', 'DELETE');
    } finally {
      setSession('');
      draft = undefined;
      path = '';
      site.src = '/';
      message('Signed out.');
    }
  });
picker.onchange = () => {
  const id = picker.value;
  void run(() => select(id));
};
element('home').onclick = () => {
  path = '';
  navigate('/');
};
element('new-revision').onclick = () => revisionDialog.showModal();
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((button) => {
  button.onclick = () => element<HTMLDialogElement>(button.dataset.close!).close();
});
const form = element<HTMLFormElement>('revision-form');
form.onsubmit = (event) => {
  event.preventDefault();
  const title = element<HTMLInputElement>('revision-title').value.trim();
  if (!title) return;
  const description = element<HTMLTextAreaElement>('revision-description').value;
  revisionDialog.close();
  void run(async () => {
    main = await api<Snapshot>('main');
    comparing = false;
    draft = {
      id: crypto.randomUUID(),
      title,
      description,
      base: main,
      changes: {},
      images: {},
      operation: crypto.randomUUID(),
    };
    await persist(draft);
    form.reset();
    message('Tap the homepage to edit or open Posts.');
  });
};
element('compare').onclick = () =>
  void run(async () => {
    if (!comparing) main = await api<Snapshot>('main');
    comparing = !comparing;
    source = false;
    message(comparing ? 'Comparing with Main' : 'Viewing revision');
  });
for (const kind of ['note', 'article']) {
  element('new-' + kind).onclick = () => {
    const file =
      (kind === 'note' ? 'notes/' : 'blog/') + kind + '-' + crypto.randomUUID().slice(0, 8) + '.md';
    change(file, newPost());
    openPost(file, true);
  };
}

function showPanel(title: string, apply?: () => void) {
  more.open = false;
  fields.replaceChildren();
  element('panel-title').textContent = title;
  element('apply').hidden = !apply;
  element<HTMLFormElement>('panel-form').onsubmit = (event) => {
    event.preventDefault();
    if (!apply) return;
    try {
      apply();
      panel.close();
      paintCanvas();
    } catch (error) {
      alert(String(error));
    }
  };
  panel.showModal();
}
function field(label: string, value: string, rows = 0) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = rows ? document.createElement('textarea') : document.createElement('input');
  if (input instanceof HTMLTextAreaElement) input.rows = rows;
  input.value = value;
  wrapper.append(input);
  fields.append(wrapper);
  return input;
}
element('library').onclick = () => {
  showPanel('Posts');
  const search = field('Find an article or note', '');
  search.focus();
  index = postIndex(files());
  for (const item of index) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.label;
    button.onclick = () => {
      panel.close();
      openPost(item.path);
    };
    fields.append(button);
  }
  search.oninput = () =>
    fields.querySelectorAll('button').forEach((button) => {
      button.hidden = !button.textContent?.toLowerCase().includes(search.value.toLowerCase());
    });
};
element('metadata').onclick = () => {
  const post = readPost(files()[path]);
  const meta = post.meta;
  const article = path.startsWith('blog/');
  showPanel('Post settings', () => {
    const next = slugify(slug.value);
    if (!next || !Number.isFinite(Date.parse(date.value))) throw new Error('Enter a valid slug and date.');
    if (!slug.disabled && next !== original && files()[path.split('/')[0] + '/' + next + '.md'])
      throw new Error('Slug already taken.');
    if (!slug.disabled) rename(next);
    autoSlug = false;
    meta.set(
      'tags',
      tags.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    );
    meta.set('date', date.value);
    meta.set('description', description.value);
    meta.set('draft', hidden.checked);
    if (article) meta.set('toc', toc.checked);
    change(path, post.write(post.body, true));
  });
  const original = path.split('/')[1].slice(0, -3);
  const slug = field('URL slug', String(meta.get('slug') ?? original));
  slug.disabled = !!draft?.base.files[path];
  const date = field('Publication date', String(meta.get('date')));
  const tags = field('Tags, comma separated', meta.toJS().tags?.join(', ') ?? '');
  const description = field('Description', String(meta.get('description') ?? ''), 3);
  const hidden = field('Hide from site', '') as HTMLInputElement;
  hidden.type = 'checkbox';
  hidden.checked = !!meta.get('draft');
  const toc = field('Table of contents', '') as HTMLInputElement;
  toc.type = 'checkbox';
  toc.checked = !!meta.get('toc');
  toc.parentElement!.hidden = !article;
};
element('settings').onclick = () => {
  const file = document.createElement('select');
  const content = files();
  showPanel('Site content', () => {
    const value = parse(editor.value);
    validateSite(file.value, value);
    change(file.value, editor.value);
  });
  file.setAttribute('aria-label', 'Site document');
  for (const name of ['home', 'scraps', 'projects', 'homelab'])
    file.add(new Option(name, 'site/' + name + '.yaml'));
  fields.append(file);
  const editor = field('YAML', content[file.value], 17);
  let selected = file.value;
  file.onchange = () => {
    if (editor.value !== content[selected] && !confirm('Discard edits to this document?')) {
      file.value = selected;
      return;
    }
    selected = file.value;
    editor.value = content[selected];
  };
};
element('source').onclick = () => {
  source = !source;
  more.open = false;
  paintCanvas();
};
element('remove-note').onclick = () => {
  if (!draft || draft.base.files[path] || !confirm('Remove this new post?')) return;
  delete draft.changes[path];
  draft.operation = crypto.randomUUID();
  void persist(draft);
  path = '';
  navigate('/');
};
element('discard').onclick = () => {
  if (!draft || !confirm('Discard local edits?')) return;
  const id = storageId(draft);
  void run(async () => {
    await select('main');
    await del(prefix + id);
    local.delete(id);
    path = '';
    navigate('/');
  });
};
element('save').onclick = () =>
  void run(async () => {
    if (!draft || comparing) return;
    const item = draft;
    const previous = storageId(item);
    const content = files();
    validate(content, item.changes);
    const images: Files = {};
    for (const [name, data] of Object.entries(item.images)) {
      if (!Object.values(item.changes).some((text) => text.includes('/' + name))) continue;
      const cached = data === 'cached' ? await get<string>('image/' + name) : data;
      if (!cached) throw new Error('Upload the missing image again before saving.');
      images[name] = cached;
    }
    if (Object.values(images).reduce((size, value) => size + value.length, 0) > 7900000) {
      throw new Error('Images exceed the save limit. Remove an image or use a smaller file.');
    }
    message(demo ? 'Saving demo…' : 'Saving to GitHub…');
    const result = await api<{ head: string; revision: Revision }>('save', 'POST', {
      number: item.base.revision?.number,
      id: item.id,
      title: item.title,
      description: item.description,
      head: item.base.head,
      operation: item.operation,
      files: item.changes,
      images,
    });
    item.base = { head: result.head, revision: result.revision, files: content };
    item.changes = {};
    item.images = {};
    item.operation = crypto.randomUUID();
    autoSlug = false;
    await del(prefix + previous);
    local.delete(previous);
    revisions = [result.revision, ...revisions.filter((pr) => pr.number !== result.revision.number)];
    index = postIndex(content);
    message((demo ? 'Saved demo #' : 'Saved PR #') + result.revision.number);
  });
controls();
if (session) void run(connect);
