import { parseDocument } from 'yaml';

const repo = 'joshrnoll/joshrnoll.github.io';
const owner = 'joshrnoll';
const contentPath =
  /^(?:(?:blog|notes)\/[a-z0-9]+(?:-[a-z0-9]+)*\.md|site\/(?:home|scraps|projects|homelab)\.yaml)$/;
const imagePath = /^uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const branchPrefix = 'cms-revision/';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{40}$/;
const sessionLength = 8 * 60 * 60;

class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function github(token, path, body, { method, missing = false } = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'joshrnoll-revision-editor',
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

export async function createSession(token, origin, env) {
  if (!env.REVISION_SESSIONS) throw new Problem(503, 'Revision sessions are not configured on the Worker.');
  const user = await github(token, '/user');
  if (user.login.toLowerCase() !== owner) throw new Problem(403, 'This GitHub account cannot edit the site.');
  const session = crypto.randomUUID();
  await env.REVISION_SESSIONS.put(session, JSON.stringify({ token, origin }), {
    expirationTtl: sessionLength,
  });
  return session;
}

export async function revisionsApi(request, url, env) {
  const origin = request.headers.get('Origin');
  if (
    !origin ||
    !(env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((value) => value.trim())
      .includes(origin)
  ) {
    return new Response('Origin not allowed', { status: 403 });
  }

  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

  try {
    if (!env.REVISION_SESSIONS) throw new Problem(503, 'Revision sessions are not configured on the Worker.');
    const key = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9-]{36})$/)?.[1];
    const session = key && (await env.REVISION_SESSIONS.get(key, 'json'));
    if (!session || session.origin !== origin) throw new Problem(401, 'Sign in with GitHub to continue.');
    const { token } = session;
    const path = url.pathname.slice('/revisions/'.length);
    let result;

    if (request.method === 'DELETE' && path === 'session') {
      await env.REVISION_SESSIONS.delete(key);
      return new Response(null, { status: 204, headers });
    }
    if (request.method === 'GET' && path === 'list') result = await listRevisions(token);
    else if (request.method === 'GET' && /^(main|[1-9][0-9]*)$/.test(path)) {
      result = await readRevision(token, path);
    } else if (request.method === 'POST' && path === 'save') {
      result = await saveRevision(token, await readSave(request));
    } else throw new Problem(404, 'Revision endpoint not found.');

    return Response.json(result, { headers });
  } catch (error) {
    return Response.json(
      { error: error instanceof Problem ? error.message : 'Could not complete the revision request.' },
      {
        status: error instanceof Problem ? error.status : 500,
        headers,
      },
    );
  }
}

const repository = (token, path, body, options) => github(token, `/repos/${repo}${path}`, body, options);

function isRevision(pr) {
  return (
    pr.head.repo?.full_name === repo &&
    pr.base.ref === 'main' &&
    pr.head.ref.startsWith(branchPrefix) &&
    uuid.test(pr.head.ref.slice(branchPrefix.length))
  );
}

function summary(pr) {
  return { number: pr.number, title: pr.title, description: pr.body ?? '', url: pr.html_url };
}

async function listRevisions(token) {
  const revisions = [];
  for (let page = 1; ; page++) {
    const pulls = await repository(token, `/pulls?state=open&base=main&per_page=100&page=${page}`);
    revisions.push(...pulls.filter(isRevision).map(summary));
    if (pulls.length < 100) return revisions;
  }
}

async function getPull(token, number) {
  const pr = await repository(token, `/pulls/${number}`, undefined, { missing: true });
  if (!pr || !isRevision(pr)) throw new Problem(404, 'Revision not found.');
  if (pr.state !== 'open') throw new Problem(409, 'This revision is closed. Start another from Main.');
  return pr;
}

function toBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function readRevision(token, ref) {
  const pr = ref === 'main' ? null : await getPull(token, ref);
  const head = pr ? pr.head.sha : (await repository(token, '/git/ref/heads/main')).object.sha;
  const files = {};
  // Read the three directories at one immutable commit, including unpublished posts.
  for (const directory of ['site', 'blog', 'notes']) {
    const result = await github(token, '/graphql', {
      query: `query Files($ref: String!) {
        repository(owner: "joshrnoll", name: "joshrnoll.github.io") {
          object(expression: $ref) { ... on Tree {
            entries { name object { ... on Blob { text isTruncated } } }
          } }
        }
      }`,
      variables: { ref: `${head}:astro/src/content/${directory}` },
    });
    const entries = result.data?.repository?.object?.entries;
    if (!entries || result.errors?.length) throw new Problem(502, 'Could not load the revision from GitHub.');
    for (const entry of entries) {
      const path = directory + '/' + entry.name;
      if (!contentPath.test(path)) continue;
      if (entry.object?.isTruncated || typeof entry.object?.text !== 'string') {
        throw new Problem(422, `Cannot read ${path} in full.`);
      }
      files[path] = entry.object.text;
    }
  }
  return { head, files, revision: pr ? summary(pr) : null };
}

function prepareChanges(data) {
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
    const prefix = { jpg: '/9j/', png: 'iVBORw0KGgo', gif: 'R0lGOD', webp: 'UklGR' };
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

async function readSave(request) {
  // Bound the body before decoding JSON, even when no Content-Length was sent.
  const reader = request.body?.getReader();
  if (!reader) throw new Problem(400, 'Missing edit data.');
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 8 * 1024 * 1024) {
      await reader.cancel();
      throw new Problem(413, 'This revision is too large to save at once.');
    }
    chunks.push(value);
  }
  let data;
  try {
    data = JSON.parse(await new Blob(chunks).text());
  } catch {
    throw new Problem(400, 'The edit data is not valid JSON.');
  }
  const validText = (value, max) => typeof value === 'string' && value.trim() !== '' && value.length <= max;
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

async function saveRevision(token, data) {
  let pr = data.number == null ? null : await getPull(token, data.number);
  const branch = pr?.head.ref ?? branchPrefix + data.id;
  const retryMarker = `CMS save ${data.operation}`;
  const refPath = `/git/ref/heads/${branch}`;
  let current = (await repository(token, refPath, undefined, { missing: true }))?.object.sha;

  if (current && current !== data.head) {
    const commit = await repository(token, `/git/commits/${current}`);
    if (commit.message.trimEnd().split('\n').at(-1) !== retryMarker) {
      throw new Problem(
        409,
        'The revision has newer changes on GitHub. Your draft is still in this browser.',
      );
    }
  } else {
    if (!current && data.number != null) throw new Problem(409, 'The revision branch has been removed.');
    const main = (await repository(token, '/git/ref/heads/main')).object.sha;
    if (!current && main !== data.head)
      throw new Problem(409, 'Main has changed. Your draft is still in this browser.');
    const additions = prepareChanges(data);
    if (!current) {
      await repository(token, '/git/refs', { ref: `refs/heads/${branch}`, sha: data.head });
    }
    const result = await github(token, '/graphql', {
      query:
        'mutation Save($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }',
      variables: {
        input: {
          branch: { repositoryNameWithOwner: repo, branchName: branch },
          expectedHeadOid: data.head,
          message: { headline: 'Save site revision', body: retryMarker },
          fileChanges: { additions },
        },
      },
    });
    current = result.data?.createCommitOnBranch?.commit?.oid;
    if (!current)
      throw new Problem(409, 'GitHub could not update the branch. Your draft is still in this browser.');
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
        draft: true,
      });
    }
  }

  return { head: current, revision: summary(pr) };
}
