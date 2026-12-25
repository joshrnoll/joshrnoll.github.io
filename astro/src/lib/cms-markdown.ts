import { loadImage } from './cms-images';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Image from '@tiptap/extension-image';

export const canvasImage = (head: () => string) =>
  Image.extend({
    addNodeView:
      () =>
      ({ node }) => {
        const dom = document.createElement('img');
        dom.alt = node.attrs.alt ?? '';
        const src = String(node.attrs.src);
        void loadImage(dom, src, head());
        return { dom };
      },

    renderMarkdown(node, helpers, context) {
      const alt = String(node.attrs?.alt ?? '').replace(/[\[\]]/g, '\\$&');
      return this.parent!({ ...node, attrs: { ...node.attrs, alt } }, helpers, context);
    },
  });

export const CanvasCode = CodeBlockLowlight.extend({
  renderMarkdown(node, helpers) {
    const body = helpers.renderChildren(node.content ?? []);
    // A Markdown example can itself contain a closing fence.
    const longest = (body.match(/`{3,}/g) ?? []).reduce((size, run) => Math.max(size, run.length), 2);
    const fence = '`'.repeat(longest + 1);
    return [fence + (node.attrs?.language ?? ''), body, fence].join('\n');
  },
});
