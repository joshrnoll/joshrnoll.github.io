import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { postIndex, readPost, validate, validateSite } from './cms-content';

const raw = import.meta.glob<string>('../content/{blog/*.md,notes/*.md,site/*.yaml}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const files = Object.fromEntries(
  Object.entries(raw).map(([key, value]) => [key.slice('../content/'.length), value]),
);

it('preserves frontmatter byte-for-byte on body edits across the archive', () => {
  const posts = postIndex(files);
  expect(posts.length).toBeGreaterThan(50);
  for (const { path } of posts) {
    const post = readPost(files[path]);
    expect(post.write(post.body + 'extra')).toBe(files[path] + 'extra');
  }
  expect(() => validate(files, files)).not.toThrow();
});

it('keeps explicit URLs and unknown metadata when renaming articles', () => {
  const post = readPost(files['blog/my-story.md']);
  post.meta.set('title', 'Updated title');
  const updated = readPost(post.write(post.body, true));
  expect(updated.meta.get('slug')).toBe('my-story');
  expect(updated.meta.get('decription')).toBe(post.meta.get('decription'));
  expect(updated.body).toBe(post.body);
});

it('rejects invalid scratch styles before a save', () => {
  const scraps = parse(files['site/scraps.yaml']);
  scraps.wall[0].paper = 'unknown';
  expect(() => validateSite('site/scraps.yaml', scraps)).toThrow(/wall.0.paper/);
});

it('indexes new and edited revision posts without changing the main archive', () => {
  const main = { 'blog/original.md': '---\ntitle: Original\ndate: 2025-01-01\n---\n' };
  const revision = postIndex({
    ...main,
    'blog/original.md': main['blog/original.md'].replace('Original', 'Edited'),
    'notes/new.md': '---\ntitle: New note\ndate: 2026-01-01\ntags: [Astro]\n---\n',
    'blog/new.md': '---\ntitle: New article\ndate: 2026-02-01\ndescription: Latest\n---\n',
    'notes/hidden.md': '---\ntitle: Hidden\ndate: 2026-03-01\ndraft: true\n---\n',
  });
  expect(revision.filter(post => !post.hidden)).toMatchObject([
    { title: 'New article', href: '/new/', description: 'Latest', kind: 'article' },
    { title: 'New note', href: '/notes/new/', tags: ['Astro'], kind: 'note' },
    { title: 'Edited', href: '/original/' },
  ]);
  expect(postIndex(main).map(post => post.title)).toEqual(['Original']);
});

it('prevents duplicate project anchors from making featured links ambiguous', () => {
  const projects = parse(files['site/projects.yaml']);
  projects.projects[1].id = projects.projects[0].id;
  expect(() => validateSite('site/projects.yaml', projects)).toThrow(/Duplicate project anchor/);
});
