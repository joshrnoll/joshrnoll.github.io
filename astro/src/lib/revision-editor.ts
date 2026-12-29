import { recoverDrafts } from './cms-recovery';
import { login } from './cms-login';
import {
  deleteRevision,
  publishRevision,
  revisionsApi,
  RevisionReader,
  publishedBlobs,
  Problem,
  type Save,
} from './cms-github';
import { renderWriting } from './cms-writing';
import { Whiteboards } from './whiteboards';
import { setPrivateUploads } from './cms-images';
import { get, set, del, keys } from 'idb-keyval';
import { editSite } from './cms-site';
import {
  newPost,
  postIndex,
  readPost,
  slugify,
  validate,
  type Draft,
  type Files,
  type Revision,
  type Snapshot,
} from './cms-content';
import type { NoteEditor } from './note-editor';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const site = element<HTMLIFrameElement>('site');
const picker = element<HTMLSelectElement>('picker');
const more = element<HTMLDetailsElement>('more');
const panel = element<HTMLDialogElement>('panel');
const fields = element('fields');
const worker = new URL(document.body.dataset.worker!);
const demo = import.meta.env.DEV && document.body.dataset.demo === 'true';
const prefix = demo ? 'demo-document/' : 'private-document/';
const legacy = demo ? 'demo-draft/' : 'private-revision/';
const sessionKey = prefix + 'session';
const noteCanvas = '/admin/revisions/note/';
let session = demo ? (sessionStorage.getItem(sessionKey) ?? '') : '';
if (!demo) sessionStorage.removeItem(sessionKey);
let reader: RevisionReader | undefined;
let main: Snapshot;
let draft: Draft | undefined;
const saved = new Map<string, Revision>();
const pages = new Map([
  ['site/home.yaml', '/'],
  ['site/scraps.yaml', '/scrapyard/'],
  ['site/projects.yaml', '/projects/'],
  ['site/homelab.yaml', '/homelab/'],
]);

let busy = false;
let path = '';
let autoSlug = false;
const local = new Map<string, Draft>();
let index: ReturnType<typeof postIndex> = [];
const editable = () => !!session && !!draft && !busy;
function files() {
  const content = { ...main.files };
  for (const item of saved.values()) content[item.path] = item.text;
  for (const item of local.values()) Object.assign(content, item.changes);
  return content;
}
const message = (text: string) => {
  element('status').textContent = text;
};

const boards = new Whiteboards(() => session, demo, message);
element('whiteboard').onclick = () => {
  more.open = false;
  void boards.open();
};
const collapse = element('collapse');
function setCollapsed(collapsed: boolean) {
  more.open = false;
  element('revision-tools').hidden = collapsed;
  collapse.setAttribute('aria-expanded', String(!collapsed));
  collapse.setAttribute('aria-label', collapsed ? 'Expand editor' : 'Collapse editor');
  collapse.textContent = collapsed ? '✎' : '⌄';
}
collapse.onclick = () => {
  const collapsed = collapse.getAttribute('aria-expanded') === 'true';
  setCollapsed(collapsed);
  sessionStorage.setItem(prefix + 'collapsed', String(collapsed));
};
setCollapsed(!!session && sessionStorage.getItem(prefix + 'collapsed') === 'true');

function signOut() {
  reader = undefined;
  session = '';
  if (demo) sessionStorage.removeItem(sessionKey);
  draft = undefined;
  setPrivateUploads();
  saved.clear();
  index = [];
  local.clear();
  path = '';
  setCollapsed(false);
  site.src = '/';
  message('Signed out.');
}

if (!demo) {
  window.addEventListener('pagehide', () => {
    session = '';
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
}

async function api<T>(route: string, value?: Save): Promise<T> {
  if (import.meta.env.DEV && demo) return (await import('./cms-demo')).simulate(route, draft) as Promise<T>;
  return revisionsApi(session, route, value, reader) as Promise<T>;
}

async function run(action: () => Promise<void>, timing?: string) {
  if (busy) return;
  const start = performance.now();
  busy = true;
  site.inert = true;
  more.open = false;
  controls();
  try {
    await action();
  } catch (error) {
    if (error instanceof Problem && error.status === 401) signOut();
    message(error instanceof Error ? error.message : 'Request failed.');
  } finally {
    busy = false;
    site.inert = false;
    controls();
    paintCanvas();
    if (timing) performance.measure(timing, { start });
  }
}

function start(id: string, base: Snapshot): Draft {
  return { id, title: id, base, changes: {}, images: {}, operation: crypto.randomUUID() };
}

function persist(item: Draft) {
  const key = prefix + (item.localKey ?? item.id);
  const dirty = !!Object.keys(item.changes).length;
  if (dirty) local.set(item.id, item);
  else local.delete(item.id);
  void (dirty ? set(key, item) : del(key)).catch(() =>
    message('Browser storage is full. Keep this tab open and save.'));
}

function change(file: string, value: string) {
  if (!draft || !editable()) return;
  // The home and projects canvases can both change scraps in a separate document.
  if (draft.id !== file) {
    const revision = saved.get(file);
    draft = local.get(file) ?? start(file, revision
      ? { head: revision.head, revision, files: { ...main.files, [file]: revision.text } }
      : main);
  }
  if (draft.base.files[file] === value) delete draft.changes[file];
  else draft.changes[file] = value;
  if (file.endsWith('.md')) draft.title = String(readPost(value).meta.get('title') || 'Untitled');
  draft.operation = crypto.randomUUID();
  persist(draft);
  message(local.has(file) ? 'Local draft · ' + file : 'No pending changes');
  controls();
}

function controls() {
  const id = draft?.id ?? '';
  const options = new Map([
    ['site/home.yaml', 'Home'], ['site/scraps.yaml', 'Scrapyard'],
    ['site/projects.yaml', 'Projects'], ['site/homelab.yaml', 'Homelab'],
    ['', 'All posts'],
  ]);
  for (const item of saved.values()) if (!pages.has(item.path)) options.set(item.path, item.title);
  for (const item of local.values()) if (!pages.has(item.id)) options.set(item.id, item.title);
  if (draft && !options.has(id)) options.set(id, draft.title);
  picker.replaceChildren(...Array.from(options, ([key, title]) =>
    new Option(title + (local.has(key) ? ' · Local' : saved.has(key) ? ' · Draft' : ''), key)));
  picker.value = id;
  if (!busy && main && session) sessionStorage.setItem(prefix + 'active', id);
  for (const button of document.querySelectorAll<HTMLButtonElement>('.toolbar button, #picker'))
    button.disabled = busy;
  element('signin').hidden = !!session;
  element('picker-label').hidden = more.hidden = !session;
  for (const key of ['new-note', 'new-article']) element(key).hidden = !session;
  element('save').hidden = !draft;
  element('discard').hidden = !local.has(id);
  element<HTMLButtonElement>('save').disabled = !draft || busy || !local.has(id) && !boards.canRefresh(draft);
  element('metadata').hidden = !path || !editable();
  element('delete-draft').hidden = !draft?.base.revision && !local.has(id);
  const publish = element<HTMLButtonElement>('publish');
  publish.hidden = demo || !draft?.base.revision;
  publish.disabled = busy || !draft || local.has(id);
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
  navigate(noteCanvas);
}

function rename(slug: string) {
  if (!draft || draft.base.files[path] || !slug) return;
  const next = path.split('/')[0] + '/' + slug + '.md';
  if (next === path || files()[next]) return;
  draft.changes[next] = draft.changes[path];
  delete draft.changes[path];
  local.delete(path);
  path = draft.id = next;
}

function paintCanvas() {
  const doc = site.contentDocument;
  if (!doc || !main || !session) return;
  const content = files();
  if (doc.location.pathname !== noteCanvas) index = postIndex(content);
  if (doc.location.pathname === '/' || doc.location.pathname === '/posts/') {
    renderWriting(doc, index);
  }
  if (['/', '/projects/', '/homelab/', '/scrapyard/'].includes(doc.location.pathname)) {
    editSite(doc, content, editable(), change, demo ? '' : (draft?.base.head ?? main.head), index);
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
    title.textContent = 'Document unavailable';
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
  const head = demo ? '' : (draft?.base.head ?? main.head);
  body.whiteboard = (insert) => void boards.open(insert);
  body.pickImage = (insert) => void boards.pick(files(), head, insert);
  body.display(
    post,
    markdown,
    editable(),
    (value) => {
      markdown = value;
      save();
    },
    risky,
    async (file, data) => {
      if (!owner || draft !== owner || !editable()) throw new Error('Open a document to upload an image.');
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
      if (!link || !session || !main) return;
      if (link.isContentEditable || (event.target as HTMLElement).isContentEditable) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (
        link.origin !== location.origin ||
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
        void run(() => select(post.path), 'cms-switch-document');
      } else if (['/', '/posts/', '/projects/', '/homelab/', '/scrapyard/'].includes(link.pathname)) {
        // Load each editable page in its own document, just like the writing canvas.
        event.preventDefault();
        event.stopPropagation();
        const id = Array.from(pages).find(([, url]) => url === link.pathname)?.[0] ?? '';
        void run(() => select(id, link.search + link.hash), 'cms-switch-document');
      } else if (link.pathname !== noteCanvas) {
        draft = undefined;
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

async function select(id: string, suffix = '') {
  let item = local.get(id);
  if (id && !item) {
    const base = saved.has(id) ? await api<Snapshot>(id) : main;
    if (!base?.files[id]) throw new Error('Draft unavailable. Sign in again to refresh your documents.');
    if (base.revision) saved.set(id, base.revision);
    item = start(id, base);
    if (id.endsWith('.md')) item.title = String(readPost(base.files[id]).meta.get('title'));
  }
  draft = item;
  setPrivateUploads(item?.base.uploads);
  if (item) await boards.refreshDraft(item);
  path = id.endsWith('.md') ? id : '';
  autoSlug = false;
  navigate(path ? noteCanvas : (pages.get(id) ?? '/posts/') + suffix);
  message(local.has(id) ? 'Local draft' : saved.has(id) ? 'Saved draft' : 'Select a post or tap text to edit.');
}

async function connect() {
  const [list, baseline] = await Promise.all([api<Revision[]>('list'), api<Snapshot>('main')]);
  boards.warm();
  saved.clear();
  for (const item of list) saved.set(item.path, item);
  main = baseline;
  local.clear();
  const all = await keys<string>();
  element('recover').hidden = !all.some(key => typeof key === 'string' && key.startsWith(legacy));
  for (const key of all) {
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const item = await get<Draft>(key);
    if (item) local.set(item.id, item);
  }
  const last = sessionStorage.getItem(prefix + 'active');
  await select(last !== null && (!last || files()[last]) ? last : 'site/home.yaml');
  if (!element('recover').hidden) message('Earlier local drafts are available for download in More.');
}
element('recover').onclick = () => void run(() => recoverDrafts(legacy));
element('signin').onclick = () =>
  void run(async () => {
    try {
      if (demo) {
        session = 'demo';
        sessionStorage.setItem(sessionKey, 'demo');
      } else {
        message('Continue in the GitHub window.');
        const seed = fetch('/admin/published.json', {
          credentials: 'omit',
          signal: AbortSignal.timeout(5000),
        })
          .then((response) => response.json())
          .then(publishedBlobs)
          .catch(() => new Map<string, string>());
        const token = await login(worker);
        performance.mark('cms-token-received');
        message('Loading your drafts…');
        await revisionsApi(token, 'owner');
        reader = new RevisionReader(seed);
        session = token;
      }
      await connect();
      if (!demo) performance.measure('cms-load-after-login', 'cms-token-received');
      setCollapsed(sessionStorage.getItem(prefix + 'collapsed') === 'true');
    } catch (error) {
      signOut();
      throw error;
    }
  }, 'cms-sign-in');
element('signout').onclick = () => {
  more.open = false;
  signOut();
  controls();
};
picker.onchange = () => {
  const id = picker.value;
  void run(() => select(id), 'cms-switch-document');
};
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((button) => {
  button.onclick = () => element<HTMLDialogElement>(button.dataset.close!).close();
});
for (const kind of ['note', 'article']) {
  element('new-' + kind).onclick = () => {
    const file =
      (kind === 'note' ? 'notes/' : 'blog/') + kind + '-' + crypto.randomUUID().slice(0, 8) + '.md';
    draft = start(file, main);
    draft.localKey = crypto.randomUUID();
    setPrivateUploads();
    change(file, newPost());
    openPost(file, true);
  };
}

function showPanel(title: string, apply: () => void) {
  more.open = false;
  fields.replaceChildren();
  element('panel-title').textContent = title;
  element<HTMLFormElement>('panel-form').onsubmit = (event) => {
    event.preventDefault();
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
async function forget(item: Draft) {
  await del(prefix + (item.localKey ?? item.id));
  local.delete(item.id);
}

element('discard').onclick = () => {
  if (!draft || !confirm('Discard local edits and keep any saved draft?')) return;
  const item = draft;
  void run(async () => {
    const list = await api<Revision[]>('list');
    const revision = list.find(entry => entry.path === item.id);
    if (revision) saved.set(item.id, revision);
    else saved.delete(item.id);
    await forget(item);
    await select(files()[item.id] ? item.id : 'site/home.yaml');
  });
};

element('delete-draft').onclick = () => {
  if (!draft || !editable()) return;
  const item = draft;
  const effect = item.base.revision
    ? 'Delete the saved draft and local edits. Published content stays unchanged.'
    : 'Remove the local edits from this browser.';
  if (!confirm('Delete draft for ' + item.id + '?\n\n' + effect)) return;
  void run(async () => {
    message('Deleting draft…');
    if (item.base.revision) {
      if (demo) await api('delete');
      else await deleteRevision(session, item.id, item.base.head);
      saved.delete(item.id);
    }
    await forget(item);
    await select(files()[item.id] ? item.id : 'site/home.yaml');
    message('Draft deleted.');
  });
};

element('publish').onclick = () =>
  void run(async () => {
    if (demo || !draft?.base.revision || local.has(draft.id)) return;
    message('Checking saved draft…');
    const item = draft;
    const sha = await publishRevision(session, item.id, item.base.head, (paths) =>
      confirm('Publish directly to main? These files become public immediately.\n\n' + paths.join('\n')),
    );
    if (!sha) return message('Publication canceled. Draft remains private.');
    draft = undefined;
    saved.delete(item.id);
    setPrivateUploads();
    try {
      await deleteRevision(session, item.id, item.base.head);
      main = await api<Snapshot>('main');
      await select(item.id);
      message('Published to main.');
    } catch {
      message('Published to main at ' + sha + '. Reload to check the private draft. Do not publish again.');
    }
  });

element('save').onclick = () =>
  void run(async () => {
    if (!draft) return;
    const item = draft;
    const content = { ...item.base.files, ...item.changes };
    validate(content, item.changes);
    const images: Files = {};
    for (const [name, data] of Object.entries(item.images)) {
      if (!Object.values(item.changes).some((text) => text.includes('/' + name))) continue;
      const cached = data === 'cached' ? await get<string>('image/' + name) : data;
      if (!cached) throw new Error('Upload the missing image again before saving.');
      images[name] = cached;
    }
    if (!(await boards.prepare(item, images))) return;
    if (Object.values(images).reduce((size, value) => size + value.length, 0) > 7900000) {
      throw new Error('Images exceed the save limit. Remove an image or use a smaller file.');
    }
    message(demo ? 'Saving demo…' : 'Saving privately…');
    const result = await api<{ head: string; revision: Revision }>('save', {
      path: item.id,
      existing: !!item.base.revision,
      head: item.base.head,
      operation: item.operation,
      files: { [item.id]: content[item.id] },
      images,
    });
    item.base = { head: result.head, revision: result.revision, files: content, uploads: { ...item.base.uploads, ...images } };
    setPrivateUploads(item.base.uploads);
    item.changes = {};
    item.images = {};
    item.operation = crypto.randomUUID();
    autoSlug = false;
    saved.set(item.id, result.revision);
    await forget(item);
    message(demo ? 'Saved demo' : 'Saved privately');
  });
controls();
if (session) void run(connect);
