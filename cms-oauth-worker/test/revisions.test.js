import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';

const origin = 'https://joshrnoll.com';
const workerOrigin = 'https://cms-oauth.example.workers.dev';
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
  html_url: 'https://github.com/joshrnoll/joshrnoll.github.io/pull/12',
  state: 'open',
  head: { ref: branch, sha: saved, repo: { full_name: 'joshrnoll/joshrnoll.github.io' } },
  base: { ref: 'main' },
};

const setup = () => {
  const sessions = new Map([[id, { token, origin }]]);
  return {
    sessions,
    env: {
      GITHUB_CLIENT_ID: 'test-client',
      GITHUB_CLIENT_SECRET: 'test-secret',
      ALLOWED_ORIGINS: origin,
      REVISION_SESSIONS: {
        get: async (key) => sessions.get(key),
        put: async (key, value) => {
          sessions.set(key, JSON.parse(value));
        },
        delete: async (key) => {
          sessions.delete(key);
        },
      },
    },
  };
};

test('revision OAuth stores the GitHub credential in KV and replies with a CMS session', async (context) => {
  const { env, sessions } = setup();
  const start = await worker.fetch(
    new Request(`${workerOrigin}/auth?mode=revisions&origin=${encodeURIComponent(origin)}`),
    env,
  );
  const redirect = new URL(start.headers.get('Location'));
  const cookie = start.headers.get('Set-Cookie').split(';')[0];
  assert.equal(redirect.searchParams.get('code_challenge_method'), 'S256');

  context.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/login/oauth/access_token')) {
      assert.match(JSON.parse(init.body).code_verifier, /^[a-f0-9]{64}$/);
      return Response.json({ access_token: token });
    }
    assert.ok(url.endsWith('/user'));
    return Response.json({ login: 'joshrnoll' });
  });

  const callback = await worker.fetch(
    new Request(`${workerOrigin}/callback?code=abc&state=${redirect.searchParams.get('state')}`, {
      headers: { Cookie: cookie },
    }),
    env,
  );
  const html = await callback.text();
  assert.match(html, /authorization:revisions:success:/);
  assert.ok(!html.includes(token));
  assert.equal(sessions.size, 2);
  for (const session of sessions.values()) assert.deepEqual(session, { token, origin });
});

test('one commit includes content and uploads and survives a PR creation retry', async (context) => {
  const { env } = setup();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==';
  const article = `---\ntitle: Article\ndate: 2026-12-23\n---\n![Image](/uploads/${id}.png)\n`;
  let branchHead;
  let commits = 0;
  let pullAttempts = 0;
  context.mock.method(globalThis, 'fetch', async (url, init) => {
    const { pathname } = new URL(url);
    if (pathname.endsWith(`/git/ref/heads/${branch}`)) {
      return branchHead
        ? Response.json({ object: { sha: branchHead } })
        : new Response(null, { status: 404 });
    }
    if (pathname.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    if (pathname.endsWith('/git/refs')) {
      assert.deepEqual(JSON.parse(init.body), { ref: `refs/heads/${branch}`, sha: head });
      branchHead = head;
      return Response.json({});
    }
    if (pathname === '/graphql') {
      commits++;
      const { input } = JSON.parse(init.body).variables;
      assert.equal(input.expectedHeadOid, head);
      assert.equal(input.message.body, `CMS save ${operation}`);
      assert.deepEqual(
        input.fileChanges.additions.map((file) => [file.path, atob(file.contents)]),
        [
          ['astro/src/content/site/home.yaml', 'tagline: After\nother: keep\n'],
          [
            'astro/src/content/notes/example.md',
            '---\ntitle: Example\ndate: 2026-12-23T12:00:00.000Z\n---\nBody\n',
          ],
          ['astro/src/content/blog/example.md', article],
          [`astro/public/uploads/${id}.png`, atob(png)],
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
        draft: true,
      });
      if (pullAttempts === 1) return new Response(null, { status: 503 });
      return Response.json(pr);
    }
    assert.fail(`Unexpected GitHub request ${url}`);
  });

  const save = () =>
    worker.fetch(
      new Request(`${workerOrigin}/revisions/save`, {
        method: 'POST',
        headers: { Origin: origin, Authorization: `Bearer ${id}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        }),
      }),
      env,
    );

  assert.equal((await save()).status, 502);
  const retry = await save();
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).revision.number, 12);
  assert.equal(commits, 1);
});

test('an expired session or unapproved browser origin cannot read revisions', async (context) => {
  const { env } = setup();
  context.mock.method(globalThis, 'fetch', () => assert.fail('GitHub must not be called'));
  const read = (source, session) =>
    worker.fetch(
      new Request(`${workerOrigin}/revisions/main`, {
        headers: { Origin: source, Authorization: `Bearer ${session}` },
      }),
      env,
    );
  assert.equal((await read('https://other.example', id)).status, 403);
  assert.equal((await read(origin, operation)).status, 401);
});

test('a stale editor can neither overwrite the branch nor open another PR', async (context) => {
  const { env } = setup();
  context.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method, 'GET');
    const { pathname } = new URL(url);
    if (pathname.endsWith('/pulls/12')) return Response.json(pr);
    if (pathname.endsWith(`/git/ref/heads/${branch}`)) return Response.json({ object: { sha: saved } });
    if (pathname.endsWith(`/git/commits/${saved}`)) return Response.json({ message: 'Saved in another tab' });
    assert.fail(`Unexpected GitHub request ${url}`);
  });
  const response = await worker.fetch(
    new Request(`${workerOrigin}/revisions/save`, {
      method: 'POST',
      headers: { Origin: origin, Authorization: `Bearer ${id}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        head,
        operation,
        number: 12,
        files: { 'site/home.yaml': 'tagline: Stale edit' },
      }),
    }),
    env,
  );
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /newer changes/);
});

test('reads articles, notes and site documents at the same immutable head', async (context) => {
  const { env } = setup();
  context.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    assert.equal(url, 'https://api.github.com/graphql');
    const ref = JSON.parse(init.body).variables.ref;
    assert.ok(ref.startsWith(head + ':astro/src/content/'));
    const name = ref.endsWith('/site') ? 'home.yaml' : 'sample.md';
    const entries = [{ name, object: { text: 'sample', isTruncated: false } }];
    return Response.json({ data: { repository: { object: { entries } } } });
  });
  const response = await worker.fetch(
    new Request(`${workerOrigin}/revisions/main`, {
      headers: { Origin: origin, Authorization: `Bearer ${id}` },
    }),
    env,
  );
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.deepEqual(Object.keys(snapshot.files).sort(), [
    'blog/sample.md',
    'notes/sample.md',
    'site/home.yaml',
  ]);
});

test('rejects out-of-scope content and image uploads before creating a branch', async (context) => {
  const { env } = setup();
  context.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method, 'GET');
    if (url.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: head } });
    return new Response(null, { status: 404 });
  });
  for (const changes of [
    { files: { 'blog/../../outside.md': 'ignored' } },
    { files: { 'site/home.yaml': 'tagline: Test' }, images: { 'uploads/example.html': 'test' } },
  ]) {
    const response = await worker.fetch(
      new Request(`${workerOrigin}/revisions/save`, {
        method: 'POST',
        headers: { Origin: origin, Authorization: `Bearer ${id}` },
        body: JSON.stringify({ head, id, operation, title: 'Test', description: '', ...changes }),
      }),
      env,
    );
    assert.equal(response.status, 422);
  }
});
