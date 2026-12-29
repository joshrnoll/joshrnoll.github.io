import {
  checkPrivate,
  commitFiles,
  github,
  owner,
  Problem,
  repo,
  repository,
  sha,
  site,
  toBase64,
  uuid,
  type Pull,
} from './cms-github';

export type Board = {
  id: string;
  name: string;
  scene: string;
  deleted: boolean;
  head?: string;
  number?: number;
  images: Record<
    string,
    {
      name: string;
      alt: string;
      versions: { png: string; scene: string; date: string }[];
    }
  >;
};

const prefix = 'cms-whiteboard/';
const manifest = 'whiteboard.json';
const maxImage = 5 * 1024 * 1024;
const invalid = () => new Problem(422, 'Invalid whiteboard or image.');
const conflict = () =>
  new Problem(409, 'Whiteboard changed on GitHub. Local edits are still on this device.');

function checkPath(path: string) {
  if (!path.startsWith('uploads/') || !path.endsWith('.png') || !uuid.test(path.slice(8, -4)))
    throw invalid();
}

// Excalidraw can put an editable drawing inside ancillary PNG chunks.
export function cleanPng(png: string): string {
  if (typeof png !== 'string' || png.length > 4 * Math.ceil(maxImage / 3) || !png.startsWith('iVBORw0KGgo'))
    throw invalid();
  const raw = atob(png);
  if (raw.length > maxImage) throw invalid();
  let clean = raw.slice(0, 8);
  let pixels = false;
  for (let pos = 8; pos + 12 <= raw.length; ) {
    const size =
      ((raw.charCodeAt(pos) * 256 + raw.charCodeAt(pos + 1)) * 256 + raw.charCodeAt(pos + 2)) * 256 +
      raw.charCodeAt(pos + 3);
    const end = pos + 12 + size;
    const tag = raw.slice(pos + 4, pos + 8);
    if (end > raw.length || (pos === 8 ? tag !== 'IHDR' || size !== 13 : tag === 'IHDR')) throw invalid();
    if (['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS'].includes(tag)) clean += raw.slice(pos, end);
    if (tag === 'IDAT') pixels = true;
    if (tag === 'IEND' && pixels && !size) return btoa(clean);
    pos = end;
  }
  throw invalid();
}

function isBoard(pr: Pull) {
  return (
    pr.head.repo?.full_name === repo &&
    pr.base.ref === 'main' &&
    pr.head.ref.startsWith(prefix) &&
    uuid.test(pr.head.ref.slice(prefix.length)) &&
    sha.test(pr.head.sha)
  );
}

function checkBoard(board: Board) {
  if (
    !uuid.test(board.id) ||
    !board.name?.trim() ||
    typeof board.deleted !== 'boolean' ||
    typeof board.scene !== 'string' ||
    !board.images ||
    typeof board.images !== 'object' ||
    Array.isArray(board.images)
  )
    throw invalid();
  for (const [path, image] of Object.entries(board.images)) {
    checkPath(path);
    if (
      typeof image.name !== 'string' ||
      typeof image.alt !== 'string' ||
      !Array.isArray(image.versions) ||
      !image.versions.length
    )
      throw invalid();
    for (const version of image.versions) {
      if (
        typeof version.date !== 'string' ||
        typeof version.scene !== 'string' ||
        typeof version.png !== 'string'
      )
        throw invalid();
    }
  }
}

function bytesOf(binary: string) {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function oid(contents: string) {
  const binary = atob(contents);
  const bytes = bytesOf('blob ' + binary.length + '\0' + binary);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function decode(contents: string) {
  return new TextDecoder().decode(bytesOf(atob(contents)));
}

async function pack(board: Board) {
  checkBoard(board);
  const files = new Map<string, string>();
  const hashes = new Map<string, string>();
  async function store(contents: string) {
    let hash = hashes.get(contents);
    if (!hash) {
      hash = await oid(contents);
      hashes.set(contents, hash);
      files.set('whiteboard/' + hash, contents);
    }
    return hash;
  }
  // Store embedded screenshots once even when several saved snapshots contain them.
  async function scene(text: string) {
    if (board.deleted || !text) return '';
    const hashes = [];
    for (const part of text.split(/(data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]+)/)) {
      if (part) hashes.push(await store(toBase64(part)));
    }
    return hashes.join(' ');
  }
  const index: Board = {
    id: board.id,
    name: board.name,
    deleted: board.deleted,
    scene: await scene(board.scene),
    images: {},
  };
  for (const [path, image] of Object.entries(board.images)) {
    const versions = [];
    for (const { date, png, scene: snapshot } of image.versions)
      versions.push({ date, png: await store(cleanPng(png)), scene: await scene(snapshot) });
    index.images[path] = { name: image.name, alt: image.alt, versions };
  }
  files.set(manifest, toBase64(JSON.stringify(index)));
  return files;
}

async function treeAt(token: string, head: string) {
  const result = await repository(token, '/git/trees/' + head + '?recursive=1');
  if (result.truncated) throw invalid();
  const files = new Map<string, string>();
  for (const entry of result.tree) {
    if (entry.path !== manifest && !/^whiteboard\/[a-f0-9]{40}$/.test(entry.path)) continue;
    if (
      entry.type !== 'blob' ||
      !sha.test(entry.sha) ||
      (entry.path !== manifest && entry.path !== 'whiteboard/' + entry.sha)
    )
      throw invalid();
    files.set(entry.path, entry.sha);
  }
  return files;
}

async function readIndex(token: string, pr: Pull) {
  const head = pr.head.sha;
  const files = await treeAt(token, head);
  const cache = new Map<string, string>();
  async function read(path: string) {
    const hash = files.get(path);
    if (!hash) throw invalid();
    let contents = cache.get(hash);
    if (!contents) {
      const blob = await repository(token, '/git/blobs/' + hash);
      contents = String(blob.content).replace(/\s/g, '');
      cache.set(hash, contents);
    }
    return contents;
  }
  async function scene(ref: string) {
    if (!ref) return '';
    let text = '';
    for (const hash of ref.split(' ')) text += decode(await read('whiteboard/' + hash));
    return text;
  }
  const board: Board = JSON.parse(decode(await read(manifest)));
  checkBoard(board);
  if (pr.head.ref !== prefix + board.id) throw invalid();
  return { board, read, scene };
}

async function readBoard(token: string, pr: Pull) {
  const { board, read, scene } = await readIndex(token, pr);
  board.scene = await scene(board.scene);
  for (const image of Object.values(board.images)) {
    for (const version of image.versions) {
      version.png = cleanPng(await read('whiteboard/' + version.png));
      version.scene = await scene(version.scene);
    }
  }
  return { ...board, head: pr.head.sha, number: pr.number };
}

async function boardPulls(token: string) {
  await checkPrivate(token);
  const boards: Pull[] = [];
  for (let page = 1; ; page++) {
    const pulls: Pull[] = await repository(token, '/pulls?state=open&base=main&per_page=100&page=' + page);
    boards.push(...pulls.filter((pr) => pr.state === 'open' && isBoard(pr)));
    if (pulls.length < 100) return boards;
  }
}

export async function listBoards(token: string, cached: Board[] = []): Promise<Board[]> {
  const boards: Board[] = [];
  for (const pr of await boardPulls(token)) {
    const known = cached.find(
      (board) =>
        board.number === pr.number && board.head === pr.head.sha && prefix + board.id === pr.head.ref,
    );
    boards.push(known ?? (await readBoard(token, pr)));
  }
  return boards;
}

export async function latestBoardPngs(token: string, paths: Set<string>): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  if (!paths.size) return images;
  for (const pr of await boardPulls(token)) {
    const { board, read } = await readIndex(token, pr);
    for (const [path, image] of Object.entries(board.images)) {
      if (!paths.has(path)) continue;
      if (images[path]) throw new Problem(409, 'Several boards claim the same image. Review the exports.');
      images[path] = cleanPng(await read('whiteboard/' + image.versions.at(-1)!.png));
    }
  }
  return images;
}

export async function saveBoard(token: string, board: Board): Promise<Board> {
  const files = await pack(board);
  await checkPrivate(token);
  const branch = prefix + board.id;
  let pr: Pull | undefined;
  if (board.number != null) {
    if (!Number.isSafeInteger(board.number) || board.number < 1 || !board.head || !sha.test(board.head))
      throw invalid();
    pr = await repository(token, '/pulls/' + board.number);
    if (!pr || !isBoard(pr) || pr.head.ref !== branch || pr.state !== 'open') throw conflict();
  } else {
    if (board.head) throw invalid();
    const pulls: Pull[] = await repository(
      token,
      '/pulls?state=all&head=' + encodeURIComponent(owner + ':' + branch) + '&base=main',
    );
    pr = pulls.find((p) => isBoard(p) && p.head.ref === branch);
    if (pr && pr.state !== 'open') throw conflict();
  }
  const ref = await repository(token, '/git/ref/heads/' + branch, undefined, { missing: true });
  let head: string = ref?.object.sha;
  if (pr && pr.head.sha !== head) throw conflict();
  // Start new boards at the last empty template so they never inherit private drafts.
  const expected = board.head ?? 'ac8cd333847cd2d01d37278459ff688fa436bc03';
  if (!head) {
    if (pr) throw conflict();
    await repository(token, '/git/refs', { ref: 'refs/heads/' + branch, sha: expected });
    head = expected;
  }
  const old = await treeAt(token, head);
  const additions = [];
  for (const [path, contents] of files) {
    if (old.get(path) !== (path === manifest ? await oid(contents) : path.slice('whiteboard/'.length)))
      additions.push({ path, contents });
  }
  const deletions = [...old.keys()].filter((path) => !files.has(path)).map((path) => ({ path }));
  // A lost response after committing or opening the PR must be safe to retry.
  if (additions.length || deletions.length) {
    if (head !== expected) throw conflict();
    head = await commitFiles(token, repo, branch, head, additions, 'Save private whiteboard', deletions);
  }
  if (!pr) {
    pr = await repository(token, '/pulls', {
      title: 'Whiteboard: ' + board.name.slice(0, 180),
      head: branch,
      base: 'main',
    });
    if (!pr || !isBoard(pr) || pr.head.ref !== branch || pr.state !== 'open' || pr.head.sha !== head)
      throw conflict();
  }
  const saved = structuredClone(board);
  if (saved.deleted) saved.scene = '';
  for (const image of Object.values(saved.images)) {
    for (const version of image.versions) {
      if (saved.deleted) version.scene = '';
      version.png = cleanPng(version.png);
    }
  }
  return { ...saved, head, number: pr.number };
}

export async function readPublicPng(token: string, path: string, main: string): Promise<string | null> {
  checkPath(path);
  if (!sha.test(main)) throw invalid();
  const base = '/repos/' + site;
  const file = await github(token, base + '/contents/astro/public/' + path + '?ref=' + main, undefined, {
    missing: true,
  });
  if (!file) return null;
  if (file.type !== 'file' || file.size > maxImage) throw invalid();
  if (file.content) return cleanPng(file.content.replace(/\s/g, ''));
  if (!sha.test(file.sha)) throw invalid();
  const blob = await github(token, base + '/git/blobs/' + file.sha);
  return cleanPng(blob.content.replace(/\s/g, ''));
}

export async function publishReplacement(token: string, path: string, png: string, expectedMain: string) {
  const contents = cleanPng(png);
  if (!(await readPublicPng(token, path, expectedMain))) throw new Problem(409, 'Image is not published.');
  return commitFiles(
    token,
    site,
    'main',
    expectedMain,
    [{ path: 'astro/public/' + path, contents }],
    'Replace whiteboard PNG',
  );
}
