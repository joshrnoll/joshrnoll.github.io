import { createStore, del, set, values } from 'idb-keyval';
import { pickImage } from './cms-images';
import { publicHead } from './cms-github';
import type { Draft, Files } from './cms-content';
import { listBoards, latestBoardPngs, readPublicPng, saveBoard, type Board } from './whiteboard-github';

export type Insert = (src: string, alt: string) => void;
export type LocalBoard = Board & { dirty?: boolean };

function referenced(files: Files) {
  return new Set(
    Object.values(files).flatMap((text) =>
      [...text.matchAll(/\/(uploads\/[a-f0-9-]{36}\.png)\b/g)].map((m) => m[1]),
    ),
  );
}

export class Whiteboards {
  private store;
  private live = new Map<string, string | null>();
  private state = new Map<string, LocalBoard>();
  constructor(
    readonly token: () => string,
    readonly demo: boolean,
    private message: (text: string) => void,
  ) {
    this.store = createStore(demo ? 'demo-whiteboards' : 'cms-whiteboards', 'boards');
  }

  warm() {
    void import('./whiteboard-view').then((view) => view.preload()).catch(() => {});
  }

  async remember(board: LocalBoard) {
    await set(board.id, board, this.store);
    this.state.set(board.id, board);
  }

  async remove(board: LocalBoard) {
    await del(board.id, this.store);
    this.state.delete(board.id);
  }

  async save(board: LocalBoard) {
    const { dirty, ...data } = board;
    const saved = this.demo ? data : await saveBoard(this.token(), data);
    await this.remember(saved);
    return saved;
  }

  publicImage(path: string) {
    return this.live.get(path);
  }
  async published(path: string, png: string) {
    this.live.set(path, png);
    await set('board-live/' + path, png);
    await this.cache(path, png);
  }

  async cache(path: string, png: string) {
    await set('board-image/' + path, this.live.get(path) ?? png);
  }

  private async refresh() {
    const local = await values<LocalBoard>(this.store);
    this.state = new Map(local.map((board) => [board.id, board]));
    if (!this.demo && navigator.onLine) {
      const remote = await listBoards(
        this.token(),
        local.filter((b) => !b.dirty),
      );
      for (const board of remote) {
        const previous = this.state.get(board.id);
        if (previous?.dirty) {
          if (previous.head === board.head) continue;
          // A fork needs independent image URLs to avoid replacing the remote board's exports.
          const fork = {
            ...previous,
            id: crypto.randomUUID(),
            name: previous.name + ' (local conflict)',
            head: undefined,
            number: undefined,
            images: Object.fromEntries(
              Object.values(previous.images).map((image) => [
                'uploads/' + crypto.randomUUID() + '.png',
                image,
              ]),
            ),
          };
          await this.remember(fork);
          this.message('A conflicting local copy was preserved in Whiteboard.');
        }
        if (!previous || previous.head !== board.head) await this.remember(board);
      }
      for (const board of local) {
        if (board.head && !board.dirty && !remote.some((b) => b.id === board.id)) await this.remove(board);
      }
      const paths = [...this.state.values()].flatMap((b) => Object.keys(b.images));
      if (paths.length) {
        const main = await publicHead(this.token());
        for (const path of paths) {
          const png = await readPublicPng(this.token(), path, main);
          this.live.set(path, png);
          await set('board-live/' + path, png);
        }
      }
    } else {
      const { get } = await import('idb-keyval');
      for (const board of local)
        for (const path of Object.keys(board.images))
          this.live.set(path, (await get('board-live/' + path)) ?? null);
    }
    for (const board of this.state.values())
      for (const [path, image] of Object.entries(board.images))
        await this.cache(path, image.versions.at(-1)!.png);
    return [...this.state.values()];
  }

  async open(insert?: Insert, id?: string) {
    try {
      const view = await import('./whiteboard-view');
      await view.show(this, () => this.refresh(), insert, id);
    } catch (error) {
      this.message(String(error));
    }
  }

  async pick(files: Files, head: string, insert: Insert) {
    const options = new Map<string, { name: string; alt: string; pending: boolean; edit?: () => void }>();
    try {
      for (const board of await this.refresh())
        for (const [path, image] of Object.entries(board.images)) {
          const live = this.live.get(path);
          options.set('/' + path, {
            name: image.name,
            alt: image.alt,
            pending: !!live && live !== image.versions.at(-1)!.png,
            edit: board.deleted ? undefined : () => void this.open(insert, board.id),
          });
        }
    } catch (error) {
      this.message('Cannot refresh whiteboards. ' + String(error));
    }
    pickImage(files, head, insert, options);
  }

  canRefresh(item: Draft) {
    return Object.keys(item.base.uploads ?? {}).some((path) => path.endsWith('.png'));
  }

  private async current(paths: Set<string>): Promise<Files> {
    if (this.demo || !paths.size) return {};
    const latest: Files = await latestBoardPngs(this.token(), paths);
    if (Object.keys(latest).length) {
      const main = await publicHead(this.token());
      for (const [path, png] of Object.entries(latest)) {
        const live = await readPublicPng(this.token(), path, main);
        this.live.set(path, live);
        await set('board-live/' + path, live);
        await this.cache(path, png);
        if (live) delete latest[path];
      }
    }
    return latest;
  }

  async refreshDraft(item: Draft) {
    if (!navigator.onLine) return;
    try {
      await this.current(
        new Set(Object.keys(item.base.uploads ?? {}).filter((path) => path.endsWith('.png'))),
      );
    } catch (error) {
      this.message('Showing saved images. ' + String(error));
    }
  }

  async prepare(item: Draft, images: Files) {
    const paths = referenced(item.changes);
    const all = referenced({ ...item.base.files, ...item.changes });
    for (const path of Object.keys(item.base.uploads ?? {})) if (all.has(path)) paths.add(path);
    if (!paths.size) return true;
    const dirty = (await values<LocalBoard>(this.store)).filter(
      (board) => board.dirty && Object.keys(board.images).some((path) => paths.has(path)),
    );
    if (dirty.length) {
      if (
        !confirm(
          'Save these boards privately first, then save the post?\n\n' + dirty.map((b) => b.name).join('\n'),
        )
      )
        return false;
      for (const board of dirty) await this.save(board);
    }
    const latest = await this.current(paths);
    for (const [path, png] of Object.entries(latest)) {
      if (item.base.uploads?.[path] !== png) images[path] = png;
    }
    if (!Object.keys(item.changes).length && !Object.keys(images).length) {
      this.message('Saved images are up to date.');
      return false;
    }
    return true;
  }
}
