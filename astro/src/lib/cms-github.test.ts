import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import {
  deleteRevision,
  publishRevision,
  publishedBlobs,
  RevisionReader,
  revisionsApi,
  type Save,
} from './cms-github';

afterEach(() => vi.unstubAllGlobals());
function mockGitHub(reply: (url: string, init: { method: string; body: string }) => Promise<Response>) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(new URL(url).origin).toBe('https://api.github.com');
    expect(init.redirect).toBe('error');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer ' + token });
    return reply(url, init as { method: string; body: string });
  });
}
const id = '80f6d295-da7b-4cf2-be55-905c8ee39924';
const operation = '54e49aee-0823-4c3b-a7a6-c07c79a028cb';
const head = 'a'.repeat(40);
const saved = 'b'.repeat(40);
const token = 'github-access-token';
const repo = 'joshrnoll/website-drafts';
const path = 'notes/sample.md';
const file = 'astro/src/content/' + path;
const marker = '.cms/bases/' + path;
const article = '---\ntitle: Example\ndate: 2026-12-23\n---\nBody';
const save: Save = { head, operation, path, existing: false, files: { [path]: article } };
const blob = (path: string, sha: string) => ({ path, sha, type: 'blob' });
const entries = [blob(file, saved), blob(marker, head)];
const ref = (sha: string) => Response.json({ object: { sha } });
const content = (text: string) => Response.json({ content: btoa(text) });
const commit = (oid: string) => Response.json({ data: { createCommitOnBranch: { commit: { oid } } } });
const info = () => Response.json({ private: true, full_name: repo });

test('refuses a different GitHub account or an expired token', async () => {
  mockGitHub(async (url) =>
    Response.json(url.endsWith('/user') ? { login: 'someone-else' } : { private: true, full_name: repo }),
  );
  await expect(revisionsApi(token, 'owner')).rejects.toThrow(/cannot edit/);
  mockGitHub(async () => new Response(null, { status: 401 }));
  await expect(revisionsApi(token, 'owner')).rejects.toMatchObject({ status: 401 });
});

test('a lost save response can be retried without duplicating the commit', async () => {
  let commits = 0;
  const image = 'uploads/' + id + '.png';
  const text = article + '\n![](/' + image + ')';
  const png = 'iVBORw0KGgo=';
  mockGitHub(async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname === '/repos/' + repo) return info();
    if (pathname.endsWith('/git/ref/heads/main')) return ref(commits ? saved : head);
    if (pathname.includes('/git/trees/'))
      return Response.json({ tree: commits ? [...entries, blob('astro/public/' + image, 'd'.repeat(40))] : [] });
    if (pathname.endsWith('/git/blobs/' + 'd'.repeat(40))) return Response.json({ content: png });
    if (pathname.endsWith('/commits'))
      return Response.json([{ sha: saved, commit: { message: 'CMS save ' + operation } }]);
    if (pathname.endsWith('/git/blobs/' + saved)) return content(text);
    assert.equal(pathname, '/graphql');
    const input = JSON.parse(init.body).variables.input;
    assert.deepEqual(input.branch, { repositoryNameWithOwner: repo, branchName: 'main' });
    assert.equal(input.expectedHeadOid, head);
    assert.equal(input.message.body, 'CMS save ' + operation);
    assert.deepEqual(input.fileChanges.additions, [
      { path: file, contents: btoa(text) },
      { path: 'astro/public/' + image, contents: png },
      { path: marker, contents: btoa(head + '\n') },
    ]);
    commits++;
    return new Response(null, { status: 503 });
  });
  const attempt = () =>
    revisionsApi(token, 'save', { ...save, files: { [path]: text }, images: { [image]: png } });
  await expect(attempt()).rejects.toThrow(/503/);
  await expect(attempt()).resolves.toMatchObject({ head: saved, revision: { path, title: 'Example', text } });
  expect(commits).toBe(1);
});

test('a lost image-only refresh is already saved when the document and uploads match', async () => {
  const image = 'uploads/' + id + '.png';
  const text = article + '\n![](/' + image + ')';
  const png = 'iVBORw0KGgo=';
  const imageOid = 'd'.repeat(40);
  mockGitHub(async (url, init) => {
    assert.equal(init.method, 'GET');
    const { pathname } = new URL(url);
    if (pathname === '/repos/' + repo) return info();
    if (pathname.endsWith('/git/ref/heads/main')) return ref(saved);
    if (pathname.includes('/git/trees/'))
      return Response.json({
        tree: [...entries, blob('astro/public/' + image, pathname.endsWith(saved) ? imageOid : head)],
      });
    if (pathname.endsWith('/git/blobs/' + imageOid)) return Response.json({ content: png });
    if (pathname.endsWith('/git/blobs/' + saved)) return content(text);
    if (pathname.endsWith('/commits'))
      return Response.json([{ sha: head, commit: { message: 'Earlier document edit' } }]);
    assert.fail(url);
  });
  const data = { ...save, existing: true, files: { [path]: text }, images: { [image]: png } };
  await expect(revisionsApi(token, 'save', data)).resolves.toMatchObject({ head: saved });
});

test('only a current board export may replace an existing private image', async () => {
  const image = 'uploads/' + id + '.png';
  const text = article + '\n![](/' + image + ')';
  const png = 'iVBORw0KGgo=';
  const boards = await import('./whiteboard-github');
  const lookup = vi.spyOn(boards, 'latestBoardPngs').mockResolvedValue({});
  let writes = 0;
  mockGitHub(async (url, init) => {
    if (url.endsWith('/repos/' + repo)) return info();
    if (url.endsWith('/git/ref/heads/main')) return ref(head);
    if (url.includes('/git/trees/'))
      return Response.json({ tree: [blob('astro/public/' + image, saved)] });
    if (url.endsWith('/git/blobs/' + saved)) return content('older bytes');
    assert.equal(init.method, 'POST');
    writes++;
    return commit(saved);
  });
  const attempt = () =>
    revisionsApi(token, 'save', { ...save, files: { [path]: text }, images: { [image]: png } });
  try {
    await expect(attempt()).rejects.toMatchObject({ status: 409 });
    expect(writes).toBe(0);
    lookup.mockResolvedValue({ [image]: png });
    await expect(attempt()).resolves.toMatchObject({ head: saved });
    expect(writes).toBe(1);
  } finally {
    lookup.mockRestore();
  }
});

test('a concurrent unrelated save retries against the latest private main and preserves the base', async () => {
  let commits = 0;
  const latest = 'c'.repeat(40);
  mockGitHub(async (url, init) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/repos/' + repo) return info();
    if (pathname.endsWith('/git/ref/heads/main')) return ref(commits ? latest : saved);
    if (pathname.includes('/git/trees/')) return Response.json({ tree: entries });
    if (pathname.endsWith('/git/blobs/' + saved)) return content('Earlier draft');
    if (pathname.endsWith('/commits')) {
      assert.equal(searchParams.get('path'), file);
      return Response.json([{ sha: saved, commit: { message: 'another save' } }]);
    }
    assert.equal(pathname, '/graphql');
    const { input } = JSON.parse(init.body).variables;
    assert.equal(input.expectedHeadOid, commits ? latest : saved);
    assert.deepEqual(input.fileChanges.additions, [{ path: file, contents: btoa(article) }]);
    return ++commits === 1 ? Response.json({ errors: [{}] }) : commit(head);
  });
  await expect(revisionsApi(token, 'save', { ...save, existing: true, head: saved })).resolves.toMatchObject({
    head,
  });
  expect(commits).toBe(2);
});

test('stale saves and deletes cannot replace a recreated draft even with identical bytes', async () => {
  let deleted = false;
  mockGitHub(async (url, init) => {
    assert.equal(init.method, 'GET');
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/repos/' + repo) return info();
    if (pathname.endsWith('/git/ref/heads/main')) return ref(saved);
    if (pathname.includes('/git/trees/')) return Response.json({ tree: deleted ? [] : entries });
    if (pathname.endsWith('/commits'))
      return Response.json([{ sha: searchParams.get('sha'), commit: { message: 'other' } }]);
    assert.fail(url);
  });
  await expect(revisionsApi(token, 'save', save)).rejects.toMatchObject({ status: 409 });
  await expect(revisionsApi(token, 'save', { ...save, existing: true })).rejects.toMatchObject({
    status: 409,
  });
  await expect(deleteRevision(token, path, head)).rejects.toMatchObject({ status: 409 });
  deleted = true;
  await expect(revisionsApi(token, 'save', { ...save, existing: true })).rejects.toMatchObject({
    status: 409,
  });
  await deleteRevision(token, path, head);
});

test('listing hides metadata, uploads and unsupported paths', async () => {
  mockGitHub(async (url) => {
    if (url.endsWith('/git/ref/heads/main')) return ref(saved);
    if (url.includes('/git/trees/'))
      return Response.json({
        tree: [
          ...entries,
          blob('astro/src/content/blog/.gitkeep', head),
          blob('astro/public/uploads/' + id + '.png', head),
        ],
      });
    if (url.endsWith('/git/blobs/' + saved)) return content(article);
    assert.fail(url);
  });
  expect(await revisionsApi(token, 'list')).toEqual([{ path, title: 'Example', head: saved, text: article }]);
});

test('reuses only matching published blobs and checks live heads on every switch', async () => {
  const posts = await publishedBlobs(['café']);
  const [oid] = posts.keys();
  assert.equal(oid, createHash('sha1').update('blob 5\0café').digest('hex'));
  const reader = new RevisionReader(Promise.resolve(posts));
  const requests: string[] = [];
  let privateHead = saved;
  let base = head;
  const older = 'd'.repeat(40);
  mockGitHub(async (url, init) => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (path.endsWith('/git/ref/heads/main'))
      return ref(path.includes('website-drafts') ? privateHead : head);
    if (path.includes('/git/trees/')) return Response.json({ tree: entries });
    if (path.endsWith('/git/blobs/' + head)) return content(base);
    if (path.endsWith('/git/blobs/' + saved)) return content(article);
    assert.equal(path, '/graphql');
    const { query } = JSON.parse(init.body);
    if (query.includes('query Index')) {
      for (const dir of ['site', 'blog', 'notes'])
        assert.ok(query.includes(base + ':astro/src/content/' + dir));
      return Response.json({
        data: {
          repository: {
            site: { entries: [{ name: 'home.yaml', oid: saved }] },
            blog: { entries: [{ name: 'sample.md', oid: base === head ? oid : older }] },
            notes: { entries: [] },
          },
        },
      });
    }
    if (query.includes('query Blobs')) {
      assert.ok(!query.includes(oid));
      return Response.json({
        data: { repository: { b0: { text: query.includes(older) ? 'earlier' : 'home' } } },
      });
    }
    assert.fail(query);
  });
  const main = await reader.read(token, 'main');
  assert.deepEqual(main.files, { 'blog/sample.md': 'café', 'site/home.yaml': 'home' });
  assert.equal(requests.length, 3);
  const revision = await reader.read(token, path);
  assert.deepEqual(revision.files, { ...main.files, 'notes/sample.md': article });
  requests.length = 0;
  await reader.read(token, 'main');
  await reader.read(token, path);
  assert.deepEqual(requests, [
    '/repos/joshrnoll/joshrnoll.github.io/git/ref/heads/main',
    '/repos/joshrnoll/website-drafts/git/ref/heads/main',
  ]);
  privateHead = 'c'.repeat(40);
  base = older;
  assert.equal((await reader.read(token, path)).files['blog/sample.md'], 'earlier');
});

test('rejects truncated public blobs and retries without caching partial snapshots', async () => {
  const reader = new RevisionReader();
  let truncated = true;
  mockGitHub(async (url, init) => {
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    if (JSON.parse(init.body).query.includes('query Index'))
      return Response.json({
        data: {
          repository: {
            site: { entries: [{ name: 'home.yaml', oid: saved }] },
            blog: { entries: [] },
            notes: { entries: [] },
          },
        },
      });
    return Response.json({ data: { repository: { b0: { text: 'home', isTruncated: truncated } } } });
  });
  await expect(reader.read(token, 'main')).rejects.toThrow(/in full/);
  truncated = false;
  assert.equal((await reader.read(token, 'main')).files['site/home.yaml'], 'home');
});

test('rejects out-of-scope content and image uploads before saving', async () => {
  mockGitHub(async (url, init) => {
    assert.equal(init.method, 'GET');
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    return new Response(null, { status: 404 });
  });
  const invalid: Pick<Save, 'files' | 'images'>[] = [
    { files: { 'blog/../../outside.md': 'ignored' } },
    { files: { 'site/home.yaml': 'tagline: Test' }, images: { 'uploads/example.html': 'test' } },
  ];
  for (const changes of invalid) {
    await expect(
      revisionsApi(token, 'save', { ...save, path: 'site/home.yaml', ...changes }),
    ).rejects.toMatchObject({ status: 422 });
  }
});
test('refuses to write if the drafts repository becomes public', async () => {
  mockGitHub(async (_url, init) => {
    assert.equal(init.method, 'GET');
    return Response.json({ private: false, full_name: repo });
  });
  await expect(
    revisionsApi(token, 'save', {
      ...save,
      path: 'site/home.yaml',
      files: { 'site/home.yaml': 'tagline: private' },
    }),
  ).rejects.toThrow(/must be private/);
});

test('publish checks the private head and never copies private metadata or unreferenced assets', async () => {
  const name = 'notes/example.md';
  const image = 'uploads/' + id + '.png';
  const article = '---\ntitle: Example\ndate: 2026-12-23\n---\n![Example](/' + image + ')';
  const publicRepo = 'joshrnoll/joshrnoll.github.io';
  const requests: string[] = [];
  let latest = head;
  let hidden = false;
  let live = false;
  const boards = await import('./whiteboard-github');
  mockGitHub(async (url, init) => {
    const path = new URL(url).pathname;
    const body = init.body && JSON.parse(init.body);
    if (path === '/repos/' + repo) return Response.json({ private: true, full_name: repo });
    if (path.endsWith('/pulls')) return Response.json([]);
    if (path.endsWith('/commits'))
      return Response.json([{ sha: new URL(url).searchParams.get('sha'), commit: { message: 'other' } }]);
    if (path.endsWith('/git/blobs/' + saved))
      return content(hidden ? article.replace('title:', 'draft: true\ntitle:') : article);
    if (path.endsWith('/git/blobs/' + 'd'.repeat(40))) return content(head);
    if (path.endsWith('/git/ref/heads/main'))
      return Response.json({ object: { sha: path.includes('website-drafts') ? saved : latest } });
    if (live && path === '/repos/' + publicRepo + '/git/trees/' + head)
      return Response.json({ tree: [{ path: 'astro/public/' + image }] });
    if (path.endsWith('/git/trees/' + head)) return Response.json({ tree: [] });
    if (path.endsWith('/git/trees/' + saved))
      return Response.json({
        tree: [
          blob('astro/src/content/' + name, saved),
          blob('.cms/bases/' + name, 'd'.repeat(40)),
          blob(file, head),
          { path: 'astro/public/' + image, type: 'blob', sha: head, size: 8 },
          { path: 'astro/public/uploads/unrelated.png', type: 'blob', sha: saved },
        ],
      });
    if (path.endsWith('/git/blobs/' + head)) return Response.json({ content: 'iVBORw0KGgo=\n' });
    if (path === '/graphql' && body.variables.ref) {
      const ref = body.variables.ref;
      const entries = [];
      if (ref.endsWith('/site') && ref.startsWith(head)) {
        entries.push(
          { name: 'home.yaml', object: { text: 'pageTitle: Test\ntagline: Test' } },
          { name: 'scraps.yaml', object: { text: 'wall: []' } },
        );
      }
      if (ref.endsWith('/notes') && !ref.startsWith(head)) {
        entries.push({
          name: 'example.md',
          object: {
            text: ref.startsWith(saved)
              ? hidden
                ? article.replace('title:', 'draft: true\ntitle:')
                : article
              : 'conflicting edit',
          },
        });
      }
      return Response.json({ data: { repository: { object: { entries } } } });
    }
    requests.push(path);
    if (path === '/graphql') {
      const input = body.variables.input;
      assert.equal(input.branch.repositoryNameWithOwner, publicRepo);
      assert.equal(input.branch.branchName, 'main');
      assert.equal(input.expectedHeadOid, head);
      assert.deepEqual(
        input.fileChanges.additions.map((f: { path: string }) => f.path),
        live ? ['astro/src/content/' + name] : ['astro/src/content/' + name, 'astro/public/' + image],
      );
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: saved } } } });
    }
    assert.fail('Unexpected request ' + path);
  });
  await expect(publishRevision(token, name, head, () => true)).rejects.toThrow(/draft changed/i);
  latest = 'c'.repeat(40);
  await expect(publishRevision(token, name, saved, () => true)).rejects.toThrow(/Public main changed/);
  latest = head;
  hidden = true;
  await expect(publishRevision(token, name, saved, () => true)).rejects.toThrow(/hidden/);
  hidden = false;
  await expect(publishRevision(token, name, saved, () => false)).resolves.toBeUndefined();
  expect(requests).toEqual([]);
  await expect(publishRevision(token, name, saved, (paths) => paths.length === 2)).resolves.toEqual(saved);
  expect(requests).toEqual(['/graphql']);
  const lookup = vi.spyOn(boards, 'latestBoardPngs').mockResolvedValue({ [image]: 'newer' });
  try {
    await expect(publishRevision(token, name, saved, () => true)).rejects.toThrow(/refresh/);
    live = true;
    await expect(publishRevision(token, name, saved, (paths) => paths.length === 1)).resolves.toEqual(saved);
    expect(requests).toEqual(['/graphql', '/graphql']);
  } finally {
    lookup.mockRestore();
  }
});

test('delete removes only the selected document and base, preserving shared uploads', async () => {
  mockGitHub(async (url, init) => {
    if (url.endsWith('/repos/' + repo)) return info();
    if (url.endsWith('/git/ref/heads/main')) return ref(saved);
    if (url.includes('/git/trees/'))
      return Response.json({
        tree: [
          ...entries,
          blob('astro/src/content/site/home.yaml', head),
          blob('astro/public/uploads/' + id + '.png', head),
        ],
      });
    assert.equal(new URL(url).pathname, '/graphql');
    const { input } = JSON.parse(init.body).variables;
    assert.equal(input.expectedHeadOid, saved);
    assert.deepEqual(input.fileChanges, { additions: [], deletions: [{ path: file }, { path: marker }] });
    return commit(head);
  });
  await deleteRevision(token, path, saved);
});
