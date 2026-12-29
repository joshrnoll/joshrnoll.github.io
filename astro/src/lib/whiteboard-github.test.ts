import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import {
  cleanPng,
  latestBoardPngs,
  listBoards,
  publishReplacement,
  readPublicPng,
  saveBoard,
  type Board,
} from './whiteboard-github';

afterEach(() => vi.unstubAllGlobals());

const id = '80f6d295-da7b-4cf2-be55-905c8ee39924';
const path = 'uploads/' + id + '.png';
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==';
const marked = btoa(atob(png).slice(0, 33) + '\0\0\0\x06tEXtsecret0000' + atob(png).slice(33));
const main = 'a'.repeat(40);
const template = 'ac8cd333847cd2d01d37278459ff688fa436bc03';
const repo = 'joshrnoll/website-drafts';
const branch = 'cms-whiteboard/' + id;
const scene = JSON.stringify({ title: '図', files: [{ dataURL: 'data:image/png;base64,' + png }] });
const board: Board = {
  id,
  name: 'Diagram',
  scene,
  deleted: false,
  images: { [path]: { name: 'Export', alt: 'A drawing', versions: [{ date: '2026-01-01', scene, png }] } },
};

function mockRepo() {
  let head = '';
  let open = false;
  let failPull = true;
  const files = new Map<string, string>();
  const blobs = new Map<string, string>();
  const commits: string[][] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      const { pathname } = new URL(url);
      const body = options.body && JSON.parse(String(options.body));
      const pr = {
        number: 42,
        state: 'open',
        head: { ref: branch, sha: head, repo: { full_name: repo } },
        base: { ref: 'main' },
      };
      if (pathname === '/repos/' + repo) return Response.json({ private: true, full_name: repo });
      if (pathname.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: main } });
      if (pathname.endsWith('/git/ref/heads/' + branch))
        return head ? Response.json({ object: { sha: head } }) : new Response(null, { status: 404 });
      if (pathname.endsWith('/git/refs')) {
        expect(body).toEqual({ ref: 'refs/heads/' + branch, sha: template });
        head = template;
        return Response.json({});
      }
      if (pathname.includes('/git/trees/'))
        return Response.json({
          tree: pathname.endsWith(template) ? [] : [...files].map(([path, sha]) => ({ type: 'blob', path, sha })),
        });
      if (pathname.includes('/git/blobs/'))
        return Response.json({ content: blobs.get(pathname.split('/').at(-1)!) });
      if (pathname === '/graphql') {
        const input = body.variables.input;
        expect(input.branch).toEqual({ repositoryNameWithOwner: repo, branchName: branch });
        expect(input.expectedHeadOid).toBe(head);
        const additions = input.fileChanges.additions;
        for (const { path, contents } of additions) {
          const bytes = Buffer.from(contents, 'base64');
          const oid = createHash('sha1')
            .update('blob ' + bytes.length + '\0')
            .update(bytes)
            .digest('hex');
          blobs.set(oid, contents);
          files.set(path, oid);
        }
        for (const { path } of input.fileChanges.deletions ?? []) files.delete(path);
        commits.push(additions.map((f: { path: string }) => f.path));
        head = String(commits.length).repeat(40);
        return Response.json({ data: { createCommitOnBranch: { commit: { oid: head } } } });
      }
      if (pathname.endsWith('/pulls/42')) return Response.json(pr);
      if (pathname.endsWith('/pulls')) {
        if (!body)
          return Response.json(open ? [pr, { ...pr, head: { ...pr.head, ref: 'cms-revision/' + id } }] : []);
        expect(body.head).toBe(branch);
        if (failPull) {
          failPull = false;
          return new Response(null, { status: 500 });
        }
        open = true;
        return Response.json(pr);
      }
      throw Error('Unexpected request ' + url);
    }),
  );
  return { files, blobs, commits };
}

test('one private PR survives a failed PR creation, detects stale saves and keeps PNGs after deletion', async () => {
  const { files, blobs, commits } = mockRepo();
  await expect(saveBoard('token', board)).rejects.toThrow(/HTTP 500/);
  const saved = await saveBoard('token', board);
  expect(saved.number).toBe(42);
  expect(commits).toHaveLength(1);
  expect(await listBoards('token')).toEqual([saved]);
  const requests = vi.mocked(fetch).mock.calls;
  const start = requests.length;
  expect(await listBoards('token', [saved])).toEqual([saved]);
  expect(requests.slice(start).some(([url]) => String(url).includes('/git/'))).toBe(false);
  expect(await latestBoardPngs('token', new Set([path]))).toEqual({ [path]: png });
  expect(requests.slice(start).filter(([url]) => String(url).includes('/git/blobs/'))).toHaveLength(2);
  const next = await saveBoard('token', { ...saved, name: 'Renamed' });
  expect(commits[1]).toEqual(['whiteboard.json']);
  await expect(saveBoard('token', { ...saved, scene: 'different' })).rejects.toMatchObject({ status: 409 });
  const removed = await saveBoard('token', { ...next, deleted: true });
  expect(removed.scene).toBe('');
  expect(removed.images[path].versions[0]).toEqual({ date: '2026-01-01', scene: '', png });
  expect(await listBoards('token')).toEqual([removed]);
  expect(files.size).toBe(2);
  expect([...files.values()].map((oid) => blobs.get(oid))).toContain(png);
});

test('plain PNGs keep their pixels, embedded metadata and trailing bytes are removed', () => {
  expect(cleanPng(marked)).toBe(png);
  expect(cleanPng(btoa(atob(png) + 'private'))).toBe(png);
  expect(() => cleanPng(png.slice(0, 40))).toThrow();
});

test('replacement checks the existing file and commits only a flattened PNG at the reviewed head', async () => {
  let exists = true;
  const commits: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/graphql')) {
      commits.push(JSON.parse(String(options.body)).variables.input);
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: main } } } });
    }
    expect(url).toContain('/joshrnoll.github.io/contents/astro/public/' + path + '?ref=' + main);
    return exists ? Response.json({ type: 'file', content: png }) : new Response(null, { status: 404 });
  });
  expect(await readPublicPng('token', path, main)).toBe(png);
  await publishReplacement('token', path, marked, main);
  exists = false;
  await expect(publishReplacement('token', path, png, main)).rejects.toThrow();
  await expect(publishReplacement('token', '../' + path, png, main)).rejects.toThrow();
  expect(commits).toHaveLength(1);
  expect(commits[0]).toMatchObject({
    branch: { repositoryNameWithOwner: 'joshrnoll/joshrnoll.github.io', branchName: 'main' },
    expectedHeadOid: main,
    fileChanges: { additions: [{ path: 'astro/public/' + path, contents: png }] },
  });
});
