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
const revisionDialog = element<HTMLDialogElement>('revision-dialog');
const worker = new URL(document.body.dataset.worker!);
const demo = import.meta.env.DEV && document.body.dataset.demo === 'true';
const prefix = demo ? 'demo-draft/' : 'private-revision/';
const sessionKey = prefix + 'session';
const noteCanvas = '/admin/revisions/note/';
let session = demo ? (sessionStorage.getItem(sessionKey) ?? '') : '';
if (!demo) sessionStorage.removeItem(sessionKey);
let reader: RevisionReader | undefined;
let main: Snapshot;
let draft: Draft | undefined;
let revisions: Revision[] = [];

let busy = false;
let path = '';
let autoSlug = false;
const local = new Map<string, string>();
let index: ReturnType<typeof postIndex> = [];
const editable = () => !!session && !!draft && !busy;
const files = () => (draft ? { ...draft.base.files, ...draft.changes } : main.files);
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
  revisions = [];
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
  element<HTMLButtonElement>('publish').disabled = count > 0;
}

function controls() {
  const id = draft ? storageId(draft) : 'main';
  const options = new Map<string, string>([['main', 'Main'], ...local]);
  revisions.forEach((pr) => options.set(String(pr.number), '#' + pr.number + ' ' + pr.title));
  picker.replaceChildren(...Array.from(options, ([key, title]) => new Option(title, key)));
  picker.value = id;
  if (!busy && main && session) {
    sessionStorage.setItem(prefix + 'active', id);
    sessionStorage.setItem(prefix + 'post', path);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.toolbar button, #picker'))
    button.disabled = busy;
  element('signin').hidden = !!session;
  element('picker-label').hidden = more.hidden = !session;
  element('new-revision').hidden = !session || !!draft;
  for (const key of ['new-note', 'new-article', 'save', 'discard']) element(key).hidden = !editable();
  element<HTMLButtonElement>('save').disabled = !draft || busy || !Object.keys(draft.changes).length && !boards.canRefresh(draft);
  element('metadata').hidden = !path || !editable() || !files()[path];
  element('remove-note').hidden = !path || !editable() || !draft?.changes[path] || !!draft.base.files[path];
  element('delete-revision').hidden = !editable();
  const publish = element<HTMLButtonElement>('publish');
  publish.hidden = demo || !draft?.base.revision;
  publish.disabled = busy || !draft || !!Object.keys(draft.changes).length;
  const link = element<HTMLAnchorElement>('pull');
  link.hidden = !draft?.base.revision?.url;
  const number = draft?.base.revision?.number;
  if (number && Number.isSafeInteger(number))
    link.href = 'https://github.com/joshrnoll/website-drafts/pull/' + number;
  else link.removeAttribute('href');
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
  path = next;
  sessionStorage.setItem(prefix + 'post', path);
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
        openPost(post.path);
      } else if (['/', '/posts/', '/projects/', '/homelab/', '/scrapyard/'].includes(link.pathname)) {
        // Load each editable page in its own document, just like the writing canvas.
        event.preventDefault();
        event.stopPropagation();
        path = '';
        navigate(link.pathname + link.search + link.hash);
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
  } else if (
    saved &&
    (!saved.base.revision ||
      Object.keys(saved.changes).length ||
      !revisions.some((pr) => String(pr.number) === id))
  ) {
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
  setPrivateUploads(draft?.base.uploads);
  if (draft) await boards.refreshDraft(draft);
  autoSlug = false;
  index = postIndex(files());
  message(draft ? 'Tap text to edit or select a post on the site.' : 'Main · Read only');
}

async function connect() {
  const [list, baseline] = await Promise.all([api<Revision[]>('list'), api<Snapshot>('main')]);
  boards.warm();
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
    try {
      await select(last);
    } catch (error) {
      if (!(error instanceof Problem) || ![404, 409].includes(error.status)) throw error;
      message('The previous revision is no longer open. Viewing Main.');
      return;
    }
    const lastPath = sessionStorage.getItem(prefix + 'post');
    if (lastPath && files()[lastPath]) openPost(lastPath);
  } else message('Choose a revision or start a new one.');
}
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
        message('Loading your revisions…');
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
  void run(() => select(id), 'cms-switch-revision');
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
    message('Tap the homepage to edit or select a post on the site.');
  });
};
for (const kind of ['note', 'article']) {
  element('new-' + kind).onclick = () => {
    const file =
      (kind === 'note' ? 'notes/' : 'blog/') + kind + '-' + crypto.randomUUID().slice(0, 8) + '.md';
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
element('delete-revision').onclick = () => {
  if (!draft || !editable()) return;
  const item = draft;
  const number = item.base.revision?.number;
  const effect =
    number && !demo
      ? `Close private PR #${number}, delete its remote branch and discard local edits. Public PRs and published content will stay unchanged.`
      : 'Delete this revision and its edits from this browser.';
  if (!confirm(`Delete revision “${item.title}”?\n\n${effect}`)) return;
  void run(async () => {
    message('Deleting revision…');
    if (number) {
      if (demo) await api('delete');
      else {
        // Keep a retry path if the PR closes but branch deletion fails or sign-in expires.
        await persist(item);
        await deleteRevision(session, number, item.base.head);
      }
    }
    const id = storageId(item);
    await del(prefix + id);
    local.delete(id);
    revisions = revisions.filter((pr) => pr.number !== number);
    draft = undefined;
    setPrivateUploads();
    path = '';
    index = postIndex(main.files);
    navigate('/');
    message('Revision deleted.');
  });
};

element('publish').onclick = () =>
  void run(async () => {
    if (demo || !draft?.base.revision || Object.keys(draft.changes).length) return;
    message('Checking saved revision…');
    const item = draft;
    const number = draft.base.revision.number;
    const sha = await publishRevision(session, number, item.base.head, (paths) =>
      confirm('Publish directly to main? These files become public immediately. The private post PR will close.\n\n' + paths.join('\n')),
    );
    if (!sha) return message('Publication canceled. Draft remains private.');
    main = { head: sha, revision: null, files: item.base.files };
    draft = undefined;
    revisions = revisions.filter(pr => pr.number !== number);
    local.delete(storageId(item));
    setPrivateUploads();
    try {
      await del(prefix + storageId(item));
      await deleteRevision(session, number, item.base.head);
      main = await api<Snapshot>('main');
      message('Published to main.');
    } catch {
      message('Published to main. Check private PR #' + number + ' and reload. Do not publish again.');
    }
  });

element('save').onclick = () =>
  void run(async () => {
    if (!draft) return;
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
    if (!(await boards.prepare(item, images))) return;
    if (Object.values(images).reduce((size, value) => size + value.length, 0) > 7900000) {
      throw new Error('Images exceed the save limit. Remove an image or use a smaller file.');
    }
    message(demo ? 'Saving demo…' : 'Saving privately…');
    const result = await api<{ head: string; revision: Revision }>('save', {
      number: item.base.revision?.number,
      id: item.id,
      title: item.title,
      description: item.description,
      head: item.base.head,
      operation: item.operation,
      files: item.changes,
      images,
    });
    item.base = { head: result.head, revision: result.revision, files: content, uploads: { ...item.base.uploads, ...images } };
    setPrivateUploads(item.base.uploads);
    item.changes = {};
    item.images = {};
    item.operation = crypto.randomUUID();
    autoSlug = false;
    await del(prefix + previous);
    local.delete(previous);
    revisions = [result.revision, ...revisions.filter((pr) => pr.number !== result.revision.number)];
    index = postIndex(content);
    message((demo ? 'Saved demo #' : 'Saved privately · PR #') + result.revision.number);
  });
controls();
if (session) void run(connect);
