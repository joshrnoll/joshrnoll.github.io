import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { blogSchema, notesSchema, homeSchema, scrapsSchema, homelabSchema, projectsSchema } from './lib/content-schemas';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: blogSchema,
});

const notes = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/notes' }),
  schema: notesSchema,
});

// Page copy edited in the CMS. Each collection holds one YAML file in
// src/content/site/, read with getEntry('<collection>', '<collection>').
const site = (name: string) => glob({ pattern: `${name}.yaml`, base: './src/content/site' });
const home = defineCollection({
  loader: site('home'),
  schema: homeSchema,
});

const scraps = defineCollection({
  loader: site('scraps'),
  schema: scrapsSchema,
});

const homelab = defineCollection({
  loader: site('homelab'),
  schema: homelabSchema,
});

const projects = defineCollection({
  loader: site('projects'),
  schema: projectsSchema,
});

export const collections = { blog, notes, home, scraps, homelab, projects };
