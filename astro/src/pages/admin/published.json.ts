import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';
import { getWriting } from '../../lib/writing';

// Only published writing belongs in this public build artifact. Hidden posts,
// site YAML and private edits are fetched through authenticated GitHub reads.
export const GET: APIRoute = async () => {
  const posts = await getWriting();
  return Response.json(
    await Promise.all(
      posts.map(({ collection, name }) => readFile(`src/content/${collection}/${name}.md`, 'utf8')),
    ),
  );
};
