import {
  blogSchema,
  notesSchema,
  homeSchema,
  scrapsSchema,
  homelabSchema,
  projectsSchema,
} from './content-schemas';
import { parse, parseDocument, stringify } from 'yaml';

export type Files = Record<string, string>;
export interface Revision {
  path: string;
  head: string;
  text: string;
  title: string;
}
export interface Snapshot {
  uploads?: Files;
  head: string;
  files: Files;
  revision: Revision | null;
}
export interface Draft {
  localKey?: string;
  id: string;
  title: string;
  description?: string;
  base: Snapshot;
  changes: Files;
  images: Files;
  operation: string;
}

export function readPost(raw: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!match) throw new Error('Missing post metadata.');
  const meta = parseDocument(match[1]);
  if (meta.errors.length) throw new Error('Invalid post metadata.');
  const body = raw.slice(match[0].length);
  return {
    meta,
    body,
    write(next: string, metadataChanged = false) {
      return (metadataChanged ? '---\n' + meta.toString({ lineWidth: 0 }) + '---\n' : match[0]) + next;
    },
  };
}

export function newPost() {
  return '---\n' + stringify({ title: '', date: new Date().toISOString() }) + '---\n';
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 90)
    .replace(/^-|-$/g, '');
}

export function postIndex(files: Files) {
  return Object.keys(files)
    .filter((path) => path.endsWith('.md'))
    .map((path) => {
      const article = path.startsWith('blog/');
      const { meta } = readPost(files[path]);
      const slug = (article && meta.get('slug')) || path.split('/')[1].slice(0, -3);
      const title = String(meta.get('title') || 'Untitled');
      const tags: string[] = meta.toJS().tags ?? [];
      return {
        path,
        href: (article ? '/' : '/notes/') + slug + '/',
        label: (article ? 'Article' : 'Note') + ' · ' + title,
        title,
        kind: article ? 'article' : 'note',
        description: String(meta.get('description') ?? ''),
        tags,
        hidden: meta.get('draft') === true,
        date: Date.parse(String(meta.get('date'))),
      };
    })
    .sort((a, b) => b.date - a.date);
}

export function validateSite(path: string, value: unknown) {
  const schemas = [
    ['site/home.yaml', homeSchema],
    ['site/scraps.yaml', scrapsSchema],
    ['site/homelab.yaml', homelabSchema],
    ['site/projects.yaml', projectsSchema],
  ] as const;
  const schema = schemas.find(([file]) => file === path)?.[1];
  if (!schema) throw new Error('Unknown site document.');
  if (path === 'site/projects.yaml') {
    const projects = projectsSchema.safeParse(value);
    if (projects.success) {
      const ids = new Set<string>();
      for (const project of projects.data.projects) {
        if (!project.title.trim()) throw new Error('Give each project a title.');
        if (ids.has(project.id)) throw new Error('Duplicate project anchor: ' + project.id);
        ids.add(project.id);
      }
    }
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(path + ' · ' + issue.path.join('.') + ' · ' + issue.message);
  }
}

export function validate(files: Files, changes: Files) {
  for (const [file, text] of Object.entries(changes)) {
    if (file.endsWith('.yaml')) validateSite(file, parse(text));
  }
  const routes = new Set([
    '/admin/',
    '/posts/',
    '/blog/',
    '/notes/',
    '/projects/',
    '/homelab/',
    '/archives/',
    '/resume/',
    '/scrapyard/',
  ]);
  for (const { href, path } of postIndex(files)) {
    if (routes.has(href)) throw new Error('Duplicate URL ' + href + '. Change the slug in Post settings.');
    routes.add(href);
    if (path in changes) {
      const { meta, body } = readPost(files[path]);
      const schema = path.startsWith('blog/') ? blogSchema : notesSchema;
      const result = schema.safeParse(meta.toJS());
      if (!result.success) throw new Error(path + ' · ' + result.error.issues[0].message);
      if (!String(meta.get('title') ?? '').trim() || !body.trim())
        throw new Error('Add a title and body to ' + path);
    }
  }
  const home = parse(files['site/home.yaml']);
  if (!home.tagline?.trim() || !home.pageTitle?.trim()) throw new Error('Enter a page title and tagline.');
  if ((parse(files['site/scraps.yaml']).wall ?? []).some((item: { text: string }) => !item.text.trim())) {
    throw new Error('Fill in or remove the blank scratch note.');
  }
}
