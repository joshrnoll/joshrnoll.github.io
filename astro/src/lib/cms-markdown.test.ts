import { expect, it } from 'vitest';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { CanvasCode, canvasImage } from './cms-markdown';

const markdown = new MarkdownManager({
  extensions: [StarterKit.configure({ codeBlock: false }), CanvasCode, canvasImage(() => '')],
});

it.each(['Total] price', '[Partial', 'A [full] caption'])('keeps an image with alt text %s', (alt) => {
  const image = { type: 'image', attrs: { alt, src: '/uploads/book.png', title: 'Cover' } };
  const text = markdown.serialize({ type: 'doc', content: [image] });
  expect(markdown.parse(text).content).toMatchObject([image]);
});

it.each(['```js\nalert(1)\n```', '````\n```\n````', 'x = 1'])(
  'keeps code intact through save and reopen',
  (text) => {
    const code = { type: 'codeBlock', attrs: { language: 'markdown' }, content: [{ type: 'text', text }] };
    const serialized = markdown.serialize({ type: 'doc', content: [code] });
    expect(markdown.parse(serialized).content).toMatchObject([code]);
  },
);
