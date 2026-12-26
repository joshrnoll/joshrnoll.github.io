import { statSync } from 'node:fs';
import { glob, readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMarkdownProcessor, parseFrontmatter } from '@astrojs/markdown-remark';
import config from '../astro.config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'dist');
const site = new URL(config.site);
const images = [];

function collectMarkdownImages() {
  return (tree, file) => {
    const definitions = new Map();
    const references = [];

    function visit(node) {
      if (node.type === 'definition' && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node.url);
      }
      if (node.type === 'image' || node.type === 'imageReference') references.push(node);
      node.children?.forEach(visit);
    }

    visit(tree);
    for (const node of references) {
      const source = node.type === 'image' ? node.url : definitions.get(node.identifier);
      images.push({ source, path: file.path, line: node.position.start.line });
    }
  };
}

function fileProblem(path, missing) {
  const entry = statSync(path, { throwIfNoEntry: false });
  if (!entry?.isFile()) return missing;
}

async function remoteProblem(url) {
  const response = await fetch(url, {
    headers: { Accept: 'image/*, */*;q=0.8' },
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  if (!response.ok) return `HTTP ${response.status}`;
  if (response.status === 204 || response.status === 205) return `HTTP ${response.status} returned no image`;
  const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mediaType && !mediaType.startsWith('image/') && mediaType !== 'application/octet-stream') {
    return `server returned ${mediaType}`;
  }
}

async function imageProblem(url) {
  switch (url.protocol) {
    case 'file:':
      return fileProblem(fileURLToPath(url), 'image file is missing relative to the Markdown file');
    case 'http:':
    case 'https:': {
      if (url.hostname !== site.hostname || url.port !== site.port) return remoteProblem(url);
      const path = resolve(output, `.${decodeURIComponent(url.pathname)}`);
      if (!path.startsWith(output + sep)) return 'image path is outside the built site';
      return fileProblem(path, 'image file is missing from the built site');
    }
    case 'data:':
      if (!/^data:image\/[^,]+,.+/is.test(url.href)) return 'invalid inline image';
      return;
    default:
      return `unsupported image URL protocol ${url.protocol}`;
  }
}

const markdown = await createMarkdownProcessor({
  ...config.markdown,
  syntaxHighlight: false,
  remarkPlugins: [...(config.markdown?.remarkPlugins ?? []), collectMarkdownImages],
});

for await (const path of glob(['src/content/blog/**/*.md', 'src/content/notes/**/*.md'], { cwd: root })) {
  const fileURL = pathToFileURL(resolve(root, path));
  const source = await readFile(fileURL, 'utf8');
  const { content } = parseFrontmatter(source, { frontmatter: 'empty-with-lines' });
  await markdown.render(content, { fileURL });
}

const checked = new Map();
for (const { source, path, line } of images) {
  let problem;
  try {
    if (!source?.trim() || /^[?#]/.test(source)) {
      problem = 'image URL has no file path';
    } else {
      const url = new URL(source, source.startsWith('/') ? site : pathToFileURL(path));
      if (url.protocol === 'file:' && URL.canParse(source)) {
        problem = 'absolute file URLs are unavailable on the website';
      } else {
        url.hash = '';
        if (!checked.has(url.href)) checked.set(url.href, imageProblem(url));
        problem = await checked.get(url.href);
      }
    }
  } catch (error) {
    problem = error.cause?.message ?? error.message;
  }

  if (problem) {
    console.error(`${path}:${line}: ${JSON.stringify(source)}: ${problem}`);
    process.exitCode = 1;
  }
}

if (!process.exitCode) console.log(`Validated ${images.length} Markdown image links.`);
