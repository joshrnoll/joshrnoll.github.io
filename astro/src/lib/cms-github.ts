import { parseDocument } from 'yaml';
import { readPost, validate, type Files, type Snapshot } from './cms-content';

export type Save = {
  head: string;
  operation: string;
  files: Files;
  images?: Files;
  path: string;
  existing: boolean;
};
export type Pull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  base: { ref: string };
};

export const repo = 'joshrnoll/website-drafts';
export const site = 'joshrnoll/joshrnoll.github.io';
export const owner = 'joshrnoll';
const contentPath =
  /^(?:(?:blog|notes)\/[a-z0-9]+(?:-[a-z0-9]+)*\.md|site\/(?:home|scraps|projects|homelab)\.yaml)$/;
const imagePath = /^uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const contentRoot = 'astro/src/content/';
const baseRoot = '.cms/bases/';
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const sha = /^[a-f0-9]{40}$/;

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function github(token: string, path: string, body?: unknown, { missing = false } = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(45000),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (missing && response.status === 404) return null;
  if (response.status === 401) throw new Problem(401, 'GitHub authorization expired. Sign in again.');
  if (!response.ok)
    throw new Problem(
      502,
      `GitHub returned HTTP ${response.status}. Try again or check the draft on GitHub.`,
    );
  return response.json();
}

export async function revisionsApi(token: string, route: 'main'): Promise<Snapshot>;
export async function revisionsApi(
  token: string,
  route: string,
  value?: Save,
  reader?: RevisionReader,
): Promise<unknown>;
export async function revisionsApi(token: string, route: string, value?: Save, reader?: RevisionReader) {
  if (!token) throw new Problem(401, 'Sign in with GitHub.');
  if (route === 'owner') {
    const [user, repositoryId] = await Promise.all([github(token, '/user'), checkPrivate(token)]);
    if (user.login.toLowerCase() !== owner)
      throw new Problem(403, 'This GitHub account cannot edit the site.');
    return repositoryId;
  }
  if (route === 'list') return listRevisions(token);
  if (route === 'main' || contentPath.test(route)) return (reader ?? new RevisionReader()).read(token, route);
  if (route === 'save' && value) return saveRevision(token, readSave(value));
  throw new Problem(400, 'Invalid draft request.');
}

export const repository = (token: string, path: string, body?: unknown, options?: { missing: boolean }) =>
  github(token, `/repos/${repo}${path}`, body, options);

function summary(path: string, text: string, head: string) {
  let title = path;
  if (path.endsWith('.md')) {
    try {
      title = String(readPost(text).meta.get('title') || path);
    } catch {
      // A malformed frontmatter block must not hide other drafts.
    }
  }
  return { path, title, text, head };
}

async function privateHead(token: string): Promise<string> {
  return (await repository(token, '/git/ref/heads/main')).object.sha;
}

async function privateTree(token: string, head: string) {
  if (!sha.test(head)) throw new Problem(422, 'Invalid draft commit.');
  const tree = await repository(token, '/git/trees/' + head + '?recursive=1');
  if (tree.truncated) throw new Problem(422, 'Cannot list all private files.');
  const files = new Map<string, string>();
  for (const entry of tree.tree) {
    if (entry.type !== 'blob' || !sha.test(entry.sha)) continue;
    files.set(entry.path, entry.sha);
  }
  return files;
}

async function readText(token: string, oid: string) {
  const blob = await repository(token, '/git/blobs/' + oid);
  return new TextDecoder('utf-8', { fatal: true }).decode(
    Uint8Array.from(atob(blob.content), (c) => c.charCodeAt(0)),
  );
}

async function listRevisions(token: string) {
  const head = await privateHead(token);
  const tree = await privateTree(token, head);
  const drafts = [];
  for (const [file, oid] of tree) {
    const path = file.slice(contentRoot.length);
    if (file.startsWith(contentRoot) && contentPath.test(path))
      drafts.push(summary(path, await readText(token, oid), head));
  }
  return drafts;
}

export function toBase64(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export async function checkPrivate(token: string) {
  const info = await repository(token, '');
  if (!info.private || info.full_name !== repo) throw new Problem(403, 'Draft repository must be private.');
  return info.node_id as string;
}

function conflict() {
  return new Problem(
    409,
    'The private draft changed. Reopen it before continuing. Your local edits are safe.',
  );
}

async function lastEdit(token: string, head: string, path: string) {
  const [last] = await repository(
    token,
    '/commits?sha=' + head + '&path=' + encodeURIComponent(contentRoot + path) + '&per_page=1',
  );
  if (!last || !sha.test(last.sha)) throw conflict();
  return last;
}

// Check history too. Deleting and recreating a document can produce identical blobs.
async function checkDraft(
  token: string,
  path: string,
  head: string,
  current: string,
  tree: Map<string, string>,
  stored?: Save,
) {
  if (!tree.has(contentRoot + path) || !tree.has(baseRoot + path)) throw conflict();
  if (head === current) return;
  const [before, previous, latest] = await Promise.all([
    privateTree(token, head),
    lastEdit(token, head, path),
    lastEdit(token, current, path),
  ]);
  if (
    previous.sha !== latest.sha ||
    before.get(contentRoot + path) !== tree.get(contentRoot + path) ||
    before.get(baseRoot + path) !== tree.get(baseRoot + path)
  )
    throw conflict();
  const text = await readText(token, tree.get(contentRoot + path)!);
  for (const match of text.matchAll(/\/(uploads\/[a-f0-9-]{36}\.(?:png|jpg|webp|gif))\b/g)) {
    const upload = 'astro/public/' + match[1];
    if (before.get(upload) !== tree.get(upload) && !stored?.images?.[match[1]]) throw conflict();
  }
  return stored && text === stored.files[path];
}

async function checkUploads(token: string, tree: Map<string, string>, images: Files) {
  const changed = new Set<string>();
  let allStored = true;
  for (const [path, data] of Object.entries(images)) {
    const oid = tree.get('astro/public/' + path);
    if (!oid) {
      allStored = false;
      continue;
    }
    const blob = await repository(token, '/git/blobs/' + oid);
    if (blob.content.replace(/\s/g, '') !== data) changed.add(path);
  }
  if (!changed.size) return allStored;

  // Ordinary uploads are immutable. Several drafts may share a board's latest export.
  const { latestBoardPngs } = await import('./whiteboard-github');
  const latest = await latestBoardPngs(token, changed);
  for (const path of changed) {
    if (latest[path] !== images[path])
      throw new Problem(409, 'An image already uses this path. Upload it again or refresh the board.');
  }
  return false;
}

async function updateDraft(token: string, path: string, head: string, save?: Save) {
  if (!contentPath.test(path) || !sha.test(head)) throw new Problem(400, 'Invalid draft.');
  const additions = save ? prepareChanges(save) : [];
  if (save && !save.existing) additions.push({ path: baseRoot + path, contents: toBase64(head + '\n') });
  const marker = save ? 'CMS save ' + save.operation : 'Remove private draft';
  await checkPrivate(token);
  for (let attempt = 0; ; attempt++) {
    const current = await privateHead(token);
    const tree = await privateTree(token, current);
    const oid = tree.get(contentRoot + path);
    if (!save && !oid && !tree.has(baseRoot + path)) return current;
    const imagesStored = save && (await checkUploads(token, tree, save.images ?? {}));
    if (save && imagesStored && oid && tree.has(baseRoot + path) && (!save.existing || head !== current)) {
      const latest = await lastEdit(token, current, path);
      if (
        latest.commit.message.trimEnd().split('\n').at(-1) === marker &&
        (await readText(token, oid)) === save.files[path]
      )
        return current;
    }
    if (save && !save.existing) {
      if (oid || tree.has(baseRoot + path)) throw conflict();
    } else {
      // An image refresh may leave the document blob and its last edit unchanged.
      if (await checkDraft(token, path, head, current, tree, imagesStored ? save : undefined)) return current;
    }
    // Uploads can be shared by several documents. Never remove them with a draft.
    const deletions = save ? [] : [{ path: contentRoot + path }, { path: baseRoot + path }];
    try {
      return await commitFiles(token, repo, 'main', current, additions, marker, deletions);
    } catch (error) {
      if (
        !(error instanceof Problem) ||
        error.status !== 409 ||
        attempt >= 2 ||
        (await privateHead(token)) === current
      )
        throw error;
    }
  }
}

export async function deleteRevision(token: string, path: string, head: string) {
  await updateDraft(token, path, head);
}

export async function publicHead(token: string): Promise<string> {
  return (await github(token, `/repos/${site}/git/ref/heads/main`)).object.sha;
}

async function readFiles(token: string, name: string, head: string) {
  const files: Files = {};
  // Read the three directories at one immutable commit, including unpublished posts.
  await Promise.all(
    directories.map(async (directory) => {
      const result = await github(token, '/graphql', {
        query: `query Files($ref: String!) {
        repository(owner: "joshrnoll", name: "${name.split('/')[1]}") {
          object(expression: $ref) { ... on Tree {
            entries { name object { ... on Blob { text isTruncated } } }
          } }
        }
      }`,
        variables: { ref: `${head}:astro/src/content/${directory}` },
      });
      const entries = result.data?.repository?.object?.entries;
      if (!entries || result.errors?.length)
        throw new Problem(502, 'Could not load content from GitHub.');
      for (const entry of entries) {
        const path = directory + '/' + entry.name;
        if (!contentPath.test(path)) continue;
        if (entry.object?.isTruncated || typeof entry.object?.text !== 'string') {
          throw new Problem(422, `Cannot read ${path} in full.`);
        }
        files[path] = entry.object.text;
      }
    }),
  );
  return files;
}

async function readDraft(token: string, path: string, head: string) {
  if (!contentPath.test(path)) throw new Problem(400, 'Invalid draft path.');
  const tree = await privateTree(token, head);
  const oid = tree.get(contentRoot + path);
  const marker = tree.get(baseRoot + path);
  if (!oid) throw new Problem(404, 'Draft not found.');
  if (!marker) throw new Problem(422, 'Missing public base for ' + path);
  const [raw, text] = await Promise.all([readText(token, marker), readText(token, oid)]);
  const base = raw.trim();
  if (!sha.test(base)) throw new Problem(422, 'Invalid public base for ' + path);
  return { base, text };
}

// A stale deployment is safe as a source of blobs, never as a branch head.
// Compute Git IDs locally so only byte-identical published text can be reused.
export async function publishedBlobs(posts: string[]) {
  const blobs = new Map<string, string>();
  const encoder = new TextEncoder();
  await Promise.all(
    posts.map(async (text) => {
      const length = encoder.encode(text).length;
      const digest = await crypto.subtle.digest('SHA-1', encoder.encode(`blob ${length}\0${text}`));
      const oid = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      blobs.set(oid, text);
    }),
  );
  return blobs;
}

const directories = ['site', 'blog', 'notes'];

// One reader per signed-in tab. Always recheck mutable refs, even on cache hits.
export class RevisionReader {
  private publicFiles = new Map<string, Files>();
  private snapshots = new Map<string, Snapshot>();

  constructor(private seed = Promise.resolve(new Map<string, string>())) {}

  private async publicAt(token: string, head: string) {
    if (!sha.test(head)) throw new Problem(422, 'Invalid public commit.');
    const cached = this.publicFiles.get(head);
    if (cached) return cached;
    const fields = directories.map(
      (dir) =>
        `${dir}: object(expression: "${head}:astro/src/content/${dir}") {
        ... on Tree { entries { name oid } }
      }`,
    );
    const [result, blobs] = await Promise.all([
      github(token, '/graphql', {
        query: `query Index {
        repository(owner: "joshrnoll", name: "joshrnoll.github.io") { ${fields.join(' ')} }
      }`,
      }),
      this.seed,
    ]);
    const files: Files = {};
    const missing: { path: string; oid: string }[] = [];
    for (const dir of directories) {
      const entries = result.data?.repository?.[dir]?.entries;
      if (!entries || result.errors?.length) throw new Problem(502, 'Could not list public content.');
      for (const { name, oid } of entries) {
        const path = dir + '/' + name;
        if (!contentPath.test(path)) continue;
        if (!sha.test(oid)) throw new Problem(502, 'Invalid public blob.');
        const text = blobs.get(oid);
        if (text === undefined) missing.push({ path, oid });
        else files[path] = text;
      }
    }
    // Bound query size even when the deployed index is missing or far behind.
    for (let start = 0; start < missing.length; start += 25) {
      const batch = missing.slice(start, start + 25);
      const lookups = batch.map(
        ({ oid }, i) => `b${i}: object(oid: "${oid}") { ... on Blob { text isTruncated } }`,
      );
      const response = await github(token, '/graphql', {
        query: `query Blobs {
        repository(owner: "joshrnoll", name: "joshrnoll.github.io") { ${lookups.join(' ')} }
      }`,
      });
      if (response.errors?.length) throw new Problem(502, 'Could not read public content.');
      batch.forEach(({ path, oid }, i) => {
        const blob = response.data?.repository?.['b' + i];
        if (blob?.isTruncated || typeof blob?.text !== 'string')
          throw new Problem(422, `Cannot read ${path} in full.`);
        files[path] = blob.text;
        blobs.set(oid, blob.text);
      });
    }
    this.publicFiles.set(head, files);
    return files;
  }

  async read(token: string, ref: string): Promise<Snapshot> {
    if (ref === 'main') {
      const head = await publicHead(token);
      return { head, files: await this.publicAt(token, head), revision: null };
    }
    const head = await privateHead(token);
    const key = head + ':' + ref;
    const cached = this.snapshots.get(key);
    if (cached) return cached;
    const { base, text } = await readDraft(token, ref, head);
    const [original, uploads] = await Promise.all([
      this.publicAt(token, base),
      readUploads(token, head, { [ref]: text }),
    ]);
    const snapshot = {
      head,
      files: { ...original, [ref]: text },
      revision: summary(ref, text, head),
      uploads,
    };
    // Each snapshot can hold several MB of image data.
    if (this.snapshots.size >= 5) this.snapshots.delete(this.snapshots.keys().next().value!);
    this.snapshots.set(key, snapshot);
    return snapshot;
  }
}

async function readUploads(token: string, head: string, files: Files) {
  const paths = new Set<string>();
  for (const text of Object.values(files)) {
    for (const match of text.matchAll(/\/(uploads\/[a-f0-9-]{36}\.(?:png|jpg|webp|gif))\b/g))
      paths.add(match[1]);
  }
  const images: Files = {};
  if (!paths.size) return images;
  const tree = await repository(token, `/git/trees/${head}?recursive=1`);
  if (tree.truncated) throw new Problem(422, 'Cannot list all private uploads.');
  const pending: { path: string; oid: string }[] = [];
  for (const entry of tree.tree) {
    const path = entry.path.slice('astro/public/'.length);
    if (!entry.path.startsWith('astro/public/') || !paths.has(path)) continue;
    if (entry.type !== 'blob' || entry.size > 5 * 1024 * 1024 || !sha.test(entry.sha))
      throw new Problem(422, 'Invalid private upload.');
    pending.push({ path, oid: entry.sha });
  }
  // Keep large image responses bounded while overlapping network waits.
  for (let i = 0; i < pending.length; i += 4) {
    await Promise.all(
      pending.slice(i, i + 4).map(async ({ path, oid }) => {
        const blob = await repository(token, '/git/blobs/' + oid);
        images[path] = blob.content.replace(/\s/g, '');
      }),
    );
  }
  return images;
}

function prepareChanges(data: Pick<Save, 'files' | 'images'>) {
  const entries = Object.entries(data.files ?? {});
  const images = Object.entries(data.images ?? {});
  if (entries.length !== 1 || images.length > 20)
    throw new Problem(422, 'Save one document and up to 20 images at once.');
  const additions = [];
  for (const [path, text] of entries) {
    if (!contentPath.test(path) || typeof text !== 'string' || text.length > 500000) {
      throw new Problem(422, 'Invalid content file.');
    }
    const post = path.endsWith('.md');
    const header = post ? /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] : text;
    const doc = parseDocument(header ?? '');
    if (doc.errors.length || !doc.contents || (post && (!doc.get('title') || !doc.get('date')))) {
      throw new Problem(422, `Check the metadata in ${path}.`);
    }
    additions.push({ path: 'astro/src/content/' + path, contents: toBase64(text) });
  }
  for (const [path, contents] of images) {
    const type = imagePath.exec(path)?.[1];
    const prefix: Record<string, string> = { jpg: '/9j/', png: 'iVBORw0KGgo', gif: 'R0lGOD', webp: 'UklGR' };
    if (
      !type ||
      typeof contents !== 'string' ||
      !contents.startsWith(prefix[type]) ||
      contents.length > Math.ceil((5 * 1024 * 1024) / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(contents) ||
      contents.length % 4
    ) {
      throw new Problem(422, 'Invalid uploaded image.');
    }
    additions.push({ path: 'astro/public/' + path, contents });
  }
  return additions;
}

function readSave(data: Save) {
  if (
    !data ||
    !sha.test(data.head) ||
    !uuid.test(data.operation) ||
    typeof data.existing !== 'boolean' ||
    typeof data.path !== 'string' ||
    !contentPath.test(data.path) ||
    !data.files ||
    Object.keys(data.files).length !== 1 ||
    !Object.hasOwn(data.files, data.path)
  )
    throw new Problem(422, 'Save one document at a time.');
  return data;
}

async function saveRevision(token: string, data: Save) {
  const head = await updateDraft(token, data.path, data.head, data);
  return { head, revision: summary(data.path, data.files[data.path], head) };
}

export async function commitFiles(
  token: string,
  target: string,
  branch: string,
  expected: string,
  additions: ReturnType<typeof prepareChanges>,
  marker: string,
  deletions: { path: string }[] = [],
): Promise<string> {
  const result = await github(token, '/graphql', {
    query:
      'mutation Save($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
    variables: {
      input: {
        branch: { repositoryNameWithOwner: target, branchName: branch },
        expectedHeadOid: expected,
        message: { headline: 'Update site content', body: marker },
        fileChanges: { additions, ...(deletions.length ? { deletions } : {}) },
      },
    },
  });
  const current = result.data?.createCommitOnBranch?.commit?.oid;
  if (!current)
    throw new Problem(409, 'GitHub could not update the branch. Your draft is still in this browser.');
  return current;
}

// Publication starts with a fresh read of the saved, immutable private snapshot.
export async function publishRevision(
  token: string,
  path: string,
  head: string,
  approve: (paths: string[]) => boolean,
) {
  if (!contentPath.test(path) || !sha.test(head)) throw new Problem(400, 'Invalid draft.');
  await checkPrivate(token);
  const checkHead = async () => {
    const current = await privateHead(token);
    if (current !== head) await checkDraft(token, path, head, current, await privateTree(token, current));
  };
  await checkHead();
  const { base, text } = await readDraft(token, path, head);
  const original = await readFiles(token, site, base);
  const main = await publicHead(token);
  const latest = main === base ? original : await readFiles(token, site, main);
  if (text === latest[path] || text === original[path]) throw new Problem(422, 'No changes to publish.');
  if (original[path] !== latest[path])
    throw new Problem(409, 'Public main changed. Reconcile ' + path + ' before publishing.');
  if (path.endsWith('.md') && readPost(text).meta.get('draft'))
    throw new Problem(422, 'Clear the hidden setting before publishing ' + path);
  const files = { [path]: text };
  validate({ ...latest, ...files }, files);
  const images = await readUploads(token, head, files);
  const paths = new Set(
    Object.values(files).flatMap((text) =>
      [...text.matchAll(/\/(uploads\/[a-f0-9-]{36}\.png)\b/g)].map((match) => match[1]),
    ),
  );
  if (paths.size || Object.keys(images).length) {
    const tree = await github(token, `/repos/${site}/git/trees/${main}?recursive=1`);
    if (tree.truncated) throw new Problem(422, 'Cannot verify published images.');
    // Existing URLs change only through the separate replacement confirmation.
    for (const entry of tree.tree) {
      if (!entry.path.startsWith('astro/public/')) continue;
      const path = entry.path.slice('astro/public/'.length);
      delete images[path];
      paths.delete(path);
    }
    if (paths.size) {
      const { latestBoardPngs } = await import('./whiteboard-github');
      const latest = await latestBoardPngs(token, paths);
      for (const [path, png] of Object.entries(latest)) {
        if (png !== images[path])
          throw new Problem(409, 'Whiteboard image changed. Save privately to refresh it before publishing.');
      }
    }
  }
  const additions = prepareChanges({ files, images });
  if (!approve(additions.map((file) => file.path))) return;
  await checkHead();
  if ((await publicHead(token)) !== main) throw new Problem(409, 'Public main changed. Try again.');
  return commitFiles(token, site, 'main', main, additions, 'Publish website content');
}
