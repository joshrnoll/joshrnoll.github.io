import { parseDocument } from 'yaml';
import { readPost, validate, type Files, type Snapshot } from './cms-content';

export type Save = {
  head: string;
  operation: string;
  files: Files;
  images?: Files;
  id?: string;
  number?: number;
  title?: string;
  description?: string;
};
type Pull = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  base: { ref: string };
};

const repo = 'joshrnoll/website-drafts';
const site = 'joshrnoll/joshrnoll.github.io';
const owner = 'joshrnoll';
const contentPath =
  /^(?:(?:blog|notes)\/[a-z0-9]+(?:-[a-z0-9]+)*\.md|site\/(?:home|scraps|projects|homelab)\.yaml)$/;
const imagePath = /^uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const branchPrefix = 'cms-revision/';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{40}$/;

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function github(token: string, path: string, body?: unknown, { missing = false } = {}) {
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
      `GitHub returned HTTP ${response.status}. Try again or check the revision on GitHub.`,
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
  if (route === 'main' || /^[1-9][0-9]*$/.test(route))
    return (reader ?? new RevisionReader()).read(token, route);
  if (route === 'save' && value) return saveRevision(token, readSave(value));
  throw new Problem(400, 'Invalid revision request.');
}

const repository = (token: string, path: string, body?: unknown, options?: { missing: boolean }) =>
  github(token, `/repos/${repo}${path}`, body, options);

function isRevision(pr: Pull) {
  return (
    pr.head.repo?.full_name === repo &&
    pr.base.ref === 'main' &&
    pr.head.ref.startsWith(branchPrefix) &&
    uuid.test(pr.head.ref.slice(branchPrefix.length))
  );
}

function summary(pr: Pull) {
  return { number: pr.number, title: pr.title, description: pr.body ?? '', url: pr.html_url };
}

async function listRevisions(token: string) {
  const revisions = [];
  for (let page = 1; ; page++) {
    const pulls: Pull[] = await repository(token, `/pulls?state=open&base=main&per_page=100&page=${page}`);
    revisions.push(...pulls.filter((pr) => pr.state === 'open' && isRevision(pr)).map(summary));
    if (pulls.length < 100) return revisions;
  }
}

async function getPull(token: string, number: string | number, allowClosed = false) {
  const pr = await repository(token, `/pulls/${number}`, undefined, { missing: true });
  if (!pr || !isRevision(pr)) throw new Problem(404, 'Revision not found.');
  if (!allowClosed && pr.state !== 'open')
    throw new Problem(409, 'This revision is closed. Start another from Main.');
  return pr;
}

function toBase64(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function checkPrivate(token: string) {
  const info = await repository(token, '');
  if (!info.private || info.full_name !== repo) throw new Problem(403, 'Draft repository must be private.');
  return info.node_id as string;
}

export async function deleteRevision(token: string, number: number, head: string) {
  if (!Number.isSafeInteger(number) || number < 1 || !sha.test(head))
    throw new Problem(400, 'Invalid revision.');
  const repositoryId = await checkPrivate(token);
  const pr = await getPull(token, number, true);
  if (!repositoryId || !pr.node_id || pr.merged || pr.head.sha !== head)
    throw new Problem(409, 'Revision changed or merged. Check the private PR before deleting.');

  // A retry may find a closed PR if the second request failed.
  if (pr.state === 'open') {
    const closed = await github(token, '/graphql', {
      query: `mutation Close($id: ID!) {
        closePullRequest(input: { pullRequestId: $id }) { pullRequest { state } }
      }`,
      variables: { id: pr.node_id },
    });
    if (closed.data?.closePullRequest?.pullRequest?.state !== 'CLOSED')
      throw new Problem(409, 'Could not confirm the private PR closed. Check GitHub and retry.');
  }

  // Compare and delete atomically so a concurrent push survives even after PR closure.
  try {
    const result = await github(token, '/graphql', {
      query: 'mutation Delete($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: {
          repositoryId,
          refUpdates: [{ name: 'refs/heads/' + pr.head.ref, beforeOid: head, afterOid: '0'.repeat(40) }],
        },
      },
    });
    if (result.data?.updateRefs && !result.errors?.length) return;
    const ref = await repository(token, '/git/ref/heads/' + pr.head.ref, undefined, { missing: true });
    if (!ref) return;
  } catch (error) {
    if (error instanceof Problem && error.status === 401) throw error;
  }
  throw new Problem(
    409,
    'Private PR closed. Check the branch for newer edits before retrying Delete revision.',
  );
}

// A merged private revision would silently seed later revisions with its contents.
async function templateHead(token: string): Promise<string> {
  const head = (await repository(token, '/git/ref/heads/main')).object.sha;
  const tree = await repository(token, `/git/trees/${head}?recursive=1`);
  if (
    tree.truncated ||
    tree.tree.some(
      ({ path }: { path: string }) =>
        path === '.cms-base' ||
        (path.startsWith('astro/src/content/') &&
          contentPath.test(path.slice('astro/src/content/'.length))) ||
        (path.startsWith('astro/public/') && imagePath.test(path.slice('astro/public/'.length))),
    )
  )
    throw new Problem(
      409,
      'Private main contains draft files. Restore the empty template before continuing.',
    );
  return head;
}

async function publicHead(token: string): Promise<string> {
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
        throw new Problem(502, 'Could not load the revision from GitHub.');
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

async function overlayBase(token: string, head: string) {
  const marker = await repository(token, `/contents/.cms-base?ref=${head}`);
  const base = atob(marker.content).trim();
  if (!sha.test(base)) throw new Problem(422, 'Invalid public base in .cms-base.');
  return base;
}

async function readOverlay(token: string, head: string) {
  const base = await overlayBase(token, head);
  const [original, edits] = await Promise.all([readFiles(token, site, base), readFiles(token, repo, head)]);
  const files = { ...original, ...edits };
  return { base, original, edits, files };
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
    const pr = await getPull(token, ref);
    const head = pr.head.sha;
    const cached = this.snapshots.get(head);
    if (cached) return { ...cached, revision: summary(pr) };
    const [original, edits] = await Promise.all([
      overlayBase(token, head).then((base) => this.publicAt(token, base)),
      readFiles(token, repo, head),
    ]);
    const uploads = await readUploads(token, head, edits);
    const snapshot = { head, files: { ...original, ...edits }, revision: summary(pr), uploads };
    // Each snapshot can hold several MB of image data.
    if (this.snapshots.size >= 5) this.snapshots.delete(this.snapshots.keys().next().value!);
    this.snapshots.set(head, snapshot);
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
  if (!entries.length || entries.length > 50 || images.length > 20) {
    throw new Problem(422, 'Save between 1 and 50 files and up to 20 images at once.');
  }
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
  const validText = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim() !== '' && value.length <= max;
  if (
    !data ||
    typeof data.head !== 'string' ||
    !sha.test(data.head) ||
    typeof data.operation !== 'string' ||
    !uuid.test(data.operation) ||
    (data.number == null &&
      (typeof data.id !== 'string' ||
        !uuid.test(data.id) ||
        !validText(data.title, 200) ||
        typeof data.description !== 'string' ||
        data.description.length > 5000)) ||
    (data.number != null && (!Number.isSafeInteger(data.number) || data.number < 1)) ||
    !data.files ||
    typeof data.files !== 'object'
  ) {
    throw new Problem(422, 'Check the revision title and content before saving.');
  }
  return data;
}

async function saveRevision(token: string, data: Save) {
  const additions = prepareChanges(data);
  await checkPrivate(token);
  if (data.number == null) additions.push({ path: '.cms-base', contents: toBase64(data.head + '\n') });
  let pr = data.number == null ? null : await getPull(token, data.number);
  const branch = pr?.head.ref ?? branchPrefix + data.id;
  const retryMarker = `CMS save ${data.operation}`;
  const refPath = `/git/ref/heads/${branch}`;
  let current = (await repository(token, refPath, undefined, { missing: true }))?.object.sha;

  const expected = data.number == null ? await templateHead(token) : data.head;
  if (current && current !== expected) {
    const commit = await repository(token, `/git/commits/${current}`);
    if (commit.message.trimEnd().split('\n').at(-1) !== retryMarker) {
      throw new Problem(
        409,
        'The revision has newer changes on GitHub. Your draft is still in this browser.',
      );
    }
  } else {
    if (!current && data.number != null) throw new Problem(409, 'The revision branch has been removed.');

    if (!current) {
      await repository(token, '/git/refs', { ref: `refs/heads/${branch}`, sha: expected });
    }
    current = await commitFiles(token, repo, branch, expected, additions, retryMarker);
  }

  if (!pr) {
    const existing = await repository(
      token,
      `/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&base=main`,
    );
    pr = existing.find(isRevision);
    if (pr && pr.state !== 'open') throw new Problem(409, 'This revision has already been closed.');
    if (!pr) {
      pr = await repository(token, '/pulls', {
        title: data.title,
        body: data.description,
        base: 'main',
        head: branch,
      });
    }
  }

  return { head: current, revision: summary(pr) };
}

async function commitFiles(
  token: string,
  target: string,
  branch: string,
  expected: string,
  additions: ReturnType<typeof prepareChanges>,
  marker: string,
): Promise<string> {
  const result = await github(token, '/graphql', {
    query:
      'mutation Save($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
    variables: {
      input: {
        branch: { repositoryNameWithOwner: target, branchName: branch },
        expectedHeadOid: expected,
        message: { headline: 'Save site revision', body: marker },
        fileChanges: { additions },
      },
    },
  });
  const current = result.data?.createCommitOnBranch?.commit?.oid;
  if (!current)
    throw new Problem(409, 'GitHub could not update the branch. Your draft is still in this browser.');
  return current;
}

// Publication starts with a fresh read of the saved, immutable private snapshot.
// Never copy private PR metadata, commit messages, or Git ancestry into the site.
export async function publishRevision(
  token: string,
  number: number,
  head: string,
  approve: (paths: string[]) => boolean,
) {
  await checkPrivate(token);
  await templateHead(token);
  const checkHead = async () => {
    if ((await getPull(token, number)).head.sha !== head)
      throw new Problem(409, 'Private revision changed. Reopen it before publishing.');
  };
  await checkHead();
  const { base, original, edits } = await readOverlay(token, head);
  const main = await publicHead(token);
  const latest = main === base ? original : await readFiles(token, site, main);
  const files: Files = {};
  for (const [path, text] of Object.entries(edits)) {
    if (text === latest[path] || text === original[path]) continue;
    if (original[path] !== latest[path])
      throw new Problem(409, 'Public main changed. Reconcile ' + path + ' before publishing.');
    if (path.endsWith('.md') && readPost(text).meta.get('draft'))
      throw new Problem(422, 'Clear the hidden setting before publishing ' + path);
    files[path] = text;
  }
  if (!Object.keys(files).length) throw new Problem(422, 'No changes to publish.');
  validate({ ...latest, ...files }, files);
  const images = await readUploads(token, head, files);
  const additions = prepareChanges({ files, images });
  if (!approve(additions.map((file) => file.path))) return;
  await checkHead();
  if ((await publicHead(token)) !== main) throw new Problem(409, 'Public main changed. Try again.');
  return createPublicPull(token, main, additions);
}

async function createPublicPull(token: string, main: string, additions: ReturnType<typeof prepareChanges>) {
  const request = (path: string, body?: unknown, missing = false) =>
    github(token, `/repos/${site}${path}`, body, { missing });
  // Retry the same publication after a network failure without duplicating the public commit.
  const bytes = new TextEncoder().encode(JSON.stringify([main, additions]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const id = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const branch = 'cms-publish/' + id.slice(0, 24);
  const marker = 'CMS publication ' + id;
  const ref = await request('/git/ref/heads/' + branch, undefined, true);
  if (!ref) await request('/git/refs', { ref: 'refs/heads/' + branch, sha: main });
  if (!ref || ref.object.sha === main) {
    await commitFiles(token, site, branch, main, additions, marker);
  } else {
    const commit = await request('/git/commits/' + ref.object.sha);
    if (!commit.message.trimEnd().endsWith(marker))
      throw new Problem(409, 'Check the existing public branch.');
  }
  const pulls: Pull[] = await request(
    '/pulls?state=all&base=main&head=' + encodeURIComponent(owner + ':' + branch),
  );
  const existing = pulls.find((pr) => pr.head.repo?.full_name === site && pr.head.ref === branch);
  if (existing && existing.state !== 'open') throw new Problem(409, 'Public PR already closed.');
  const pr =
    existing ?? (await request('/pulls', { title: 'Publish site revision', head: branch, base: 'main' }));
  return pr.number as number;
}
