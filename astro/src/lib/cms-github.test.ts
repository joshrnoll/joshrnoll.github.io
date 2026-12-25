import { afterEach, expect, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { deleteRevision, publishRevision, revisionsApi, type Save } from './cms-github';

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
const branch = `cms-revision/${id}`;
const pr = {
  number: 12,
  title: 'Homepage and note',
  body: 'One revision.',
  html_url: 'https://github.com/joshrnoll/website-drafts/pull/12',
  state: 'open',
  head: { ref: branch, sha: saved, repo: { full_name: 'joshrnoll/website-drafts' } },
  base: { ref: 'main' },
};

test('refuses a different GitHub account or an expired token', async () => {
  mockGitHub(async () => Response.json({ login: 'someone-else' }));
  await expect(revisionsApi(token, 'owner')).rejects.toThrow(/cannot edit/);
  mockGitHub(async () => new Response(null, { status: 401 }));
  await expect(revisionsApi(token, 'owner')).rejects.toMatchObject({ status: 401 });
});

test('one commit includes content and uploads and survives a PR creation retry', async () => {
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==';
  const article = `---\ntitle: Article\ndate: 2026-12-23\n---\n![Image](/uploads/${id}.png)\n`;
  let branchHead: string | undefined;
  let commits = 0;
  let pullAttempts = 0;
  mockGitHub(async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname === '/repos/joshrnoll/website-drafts')
      return Response.json({ private: true, full_name: pr.head.repo.full_name });
    if (pathname.endsWith(`/git/ref/heads/${branch}`)) {
      return branchHead
        ? Response.json({ object: { sha: branchHead } })
        : new Response(null, { status: 404 });
    }
    if (pathname.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    if (pathname.endsWith('/git/trees/' + head)) return Response.json({ tree: [] });
    if (pathname.endsWith('/git/refs')) {
      assert.deepEqual(JSON.parse(init.body), { ref: `refs/heads/${branch}`, sha: head });
      branchHead = head;
      return Response.json({});
    }
    if (pathname === '/graphql') {
      commits++;
      const { input } = JSON.parse(init.body).variables;
      assert.equal(input.branch.repositoryNameWithOwner, 'joshrnoll/website-drafts');
      assert.equal(input.expectedHeadOid, head);
      assert.equal(input.message.body, `CMS save ${operation}`);
      assert.deepEqual(
        input.fileChanges.additions.map((file: { path: string; contents: string }) => [
          file.path,
          atob(file.contents),
        ]),
        [
          ['astro/src/content/site/home.yaml', 'tagline: After\nother: keep\n'],
          [
            'astro/src/content/notes/example.md',
            '---\ntitle: Example\ndate: 2026-12-23T12:00:00.000Z\n---\nBody\n',
          ],
          ['astro/src/content/blog/example.md', article],
          [`astro/public/uploads/${id}.png`, atob(png)],
          ['.cms-base', head + '\n'],
        ],
      );
      branchHead = saved;
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: saved } } } });
    }
    if (pathname.endsWith(`/git/commits/${saved}`)) {
      return Response.json({ message: `Save site revision\n\nCMS save ${operation}\n` });
    }
    if (pathname.endsWith('/pulls') && init.method === 'GET') return Response.json([]);
    if (pathname.endsWith('/pulls')) {
      pullAttempts++;
      assert.deepEqual(JSON.parse(init.body), {
        title: pr.title,
        body: pr.body,
        head: branch,
        base: 'main',
      });
      if (pullAttempts === 1) return new Response(null, { status: 503 });
      return Response.json(pr);
    }
    assert.fail(`Unexpected GitHub request ${url}`);
  });

  const save = () =>
    revisionsApi(token, 'save', {
      id,
      operation,
      head,
      title: pr.title,
      description: pr.body,
      images: { [`uploads/${id}.png`]: png },
      files: {
        'site/home.yaml': 'tagline: After\nother: keep\n',
        'notes/example.md': '---\ntitle: Example\ndate: 2026-12-23T12:00:00.000Z\n---\nBody\n',
        'blog/example.md': article,
      },
    });
  await expect(save()).rejects.toThrow(/503/);
  await expect(save()).resolves.toMatchObject({ head: saved, revision: { number: 12 } });
  expect(commits).toBe(1);
});

test('a stale editor can neither overwrite the branch nor open another PR', async () => {
  mockGitHub(async (url, init) => {
    assert.equal(init.method, 'GET');
    const { pathname } = new URL(url);
    if (pathname === '/repos/joshrnoll/website-drafts')
      return Response.json({ private: true, full_name: pr.head.repo.full_name });
    if (pathname.endsWith('/pulls/12')) return Response.json(pr);
    if (pathname.endsWith(`/git/ref/heads/${branch}`)) return Response.json({ object: { sha: saved } });
    if (pathname.endsWith(`/git/commits/${saved}`)) return Response.json({ message: 'Saved in another tab' });
    assert.fail(`Unexpected GitHub request ${url}`);
  });

  await expect(
    revisionsApi(token, 'save', {
      head,
      operation,
      number: 12,
      files: { 'site/home.yaml': 'tagline: Stale edit' },
    }),
  ).rejects.toThrow(/newer changes/);
});
test('reads articles, notes and site documents at the same immutable head', async () => {
  mockGitHub(async (url, init) => {
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    assert.equal(url, 'https://api.github.com/graphql');
    const ref = JSON.parse(init.body).variables.ref;
    assert.ok(ref.startsWith(head + ':astro/src/content/'));
    const name = ref.endsWith('/site') ? 'home.yaml' : 'sample.md';
    const entries = [{ name, object: { text: 'sample', isTruncated: false } }];
    return Response.json({ data: { repository: { object: { entries } } } });
  });

  const snapshot = await revisionsApi(token, 'main');
  assert.deepEqual(Object.keys(snapshot.files).sort(), [
    'blog/sample.md',
    'notes/sample.md',
    'site/home.yaml',
  ]);
});

test('rejects out-of-scope content and image uploads before creating a branch', async () => {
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
      revisionsApi(token, 'save', { head, id, operation, title: 'Test', description: '', ...changes }),
    ).rejects.toMatchObject({ status: 422 });
  }
});
test('excludes forks, unrelated branches and closed revisions', async () => {
  mockGitHub(async () =>
    Response.json([
      pr,
      { ...pr, head: { ...pr.head, repo: null } },
      { ...pr, head: { ...pr.head, ref: 'main' } },
      { ...pr, state: 'closed' },
    ]),
  );
  await expect(revisionsApi(token, 'list')).resolves.toHaveLength(1);
});

test('refuses to write if the drafts repository becomes public', async () => {
  mockGitHub(async (_url, init) => {
    assert.equal(init.method, 'GET');
    return Response.json({ private: false, full_name: pr.head.repo.full_name });
  });
  await expect(
    revisionsApi(token, 'save', {
      id,
      operation,
      head,
      title: 'Draft',
      description: '',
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
  mockGitHub(async (url, init) => {
    const path = new URL(url).pathname;
    const body = init.body && JSON.parse(init.body);
    if (path === '/repos/' + pr.head.repo.full_name)
      return Response.json({ private: true, full_name: pr.head.repo.full_name });
    if (path.endsWith('/pulls/12')) return Response.json(pr);
    if (path.endsWith('/contents/.cms-base')) return Response.json({ content: btoa(head) });
    if (path.endsWith('/git/ref/heads/main'))
      return Response.json({ object: { sha: path.includes('website-drafts') ? head : latest } });
    if (path.endsWith('/git/trees/' + head)) return Response.json({ tree: [] });
    if (path.endsWith('/git/trees/' + saved))
      return Response.json({
        tree: [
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
      assert.equal(input.expectedHeadOid, head);
      assert.deepEqual(
        input.fileChanges.additions.map((f: { path: string }) => f.path),
        ['astro/src/content/' + name, 'astro/public/' + image],
      );
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: saved } } } });
    }
    assert.ok(path.startsWith('/repos/' + publicRepo + '/'));
    if (path.includes('/git/ref/heads/cms-publish/')) return new Response(null, { status: 404 });
    if (path.endsWith('/git/refs')) return Response.json({});
    assert.ok(path.endsWith('/pulls'));
    if (!body) return Response.json([]);
    assert.deepEqual(body, { title: 'Publish site revision', base: 'main', head: body.head });
    assert.match(body.head, /^cms-publish\//);
    return Response.json({ number: 83 });
  });
  await expect(publishRevision(token, 12, head, () => true)).rejects.toThrow(/Private revision changed/);
  latest = 'c'.repeat(40);
  await expect(publishRevision(token, 12, saved, () => true)).rejects.toThrow(/Public main changed/);
  latest = head;
  hidden = true;
  await expect(publishRevision(token, 12, saved, () => true)).rejects.toThrow(/hidden/);
  hidden = false;
  await expect(publishRevision(token, 12, saved, () => false)).resolves.toBeUndefined();
  expect(requests).toEqual([]);
  await expect(publishRevision(token, 12, saved, (paths) => paths.length === 2)).resolves.toEqual(83);
  expect(requests).toHaveLength(5);
});

test('prevents a merged revision from seeding another private branch', async () => {
  mockGitHub(async (url, init) => {
    assert.equal(init.method, 'GET');
    if (url.endsWith('/website-drafts'))
      return Response.json({ private: true, full_name: pr.head.repo.full_name });
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    if (url.includes('/git/trees/'))
      return Response.json({ tree: [{ path: 'astro/src/content/blog/old.md' }] });
    return new Response(null, { status: 404 });
  });
  await expect(
    revisionsApi(token, 'save', {
      id,
      operation,
      head,
      title: 'New',
      description: '',
      files: { 'site/home.yaml': 'tagline: new' },
    }),
  ).rejects.toThrow(/empty template/);
});

test('deletion closes only the private PR and conditionally removes its branch, including retries', async () => {
  const repo = pr.head.repo.full_name;
  const privatePull = { ...pr, node_id: 'pull-id' };
  let attempts = 0;
  mockGitHub(async (url, init) => {
    if (url.endsWith('/repos/' + repo))
      return Response.json({ private: true, full_name: repo, node_id: 'repo-id' });
    if (url.endsWith('/pulls/12')) return Response.json(privatePull);
    if (url.endsWith('/git/ref/heads/' + branch)) return Response.json({ object: { sha: saved } });
    assert.equal(url, 'https://api.github.com/graphql');
    const { query, variables } = JSON.parse(init.body);
    if (query.includes('closePullRequest')) {
      assert.equal(privatePull.state, 'open');
      assert.equal(variables.id, 'pull-id');
      privatePull.state = 'closed';
      return Response.json({ data: { closePullRequest: { pullRequest: { state: 'CLOSED' } } } });
    }
    assert.equal(privatePull.state, 'closed');
    assert.match(query, /updateRefs/);
    assert.deepEqual(variables.input, {
      repositoryId: 'repo-id',
      refUpdates: [{ name: 'refs/heads/' + branch, beforeOid: saved, afterOid: '0'.repeat(40) }],
    });
    attempts++;
    if (attempts === 1) return Response.json({ errors: [{ message: 'branch protected' }] });
    return Response.json({ data: { updateRefs: { clientMutationId: null } } });
  });
  await expect(deleteRevision(token, 12, saved)).rejects.toThrow(/Private PR closed/);
  await deleteRevision(token, 12, saved);
  assert.equal(attempts, 2);
});

test('deletion rejects stale, merged, unrelated and forked revisions before any mutation', async () => {
  for (const pull of [
    { ...pr, head: { ...pr.head, sha: head } },
    { ...pr, merged: true },
    { ...pr, head: { ...pr.head, ref: 'main' } },
    { ...pr, head: { ...pr.head, repo: { full_name: 'other/website-drafts' } } },
  ]) {
    mockGitHub(async (url, init) => {
      assert.equal(init.method, 'GET');
      if (url.endsWith('/pulls/12')) return Response.json({ ...pull, node_id: 'pull-id' });
      return Response.json({ private: true, full_name: pr.head.repo.full_name, node_id: 'repo-id' });
    });
    await expect(deleteRevision(token, 12, saved)).rejects.toMatchObject({ status: expect.any(Number) });
  }
});
