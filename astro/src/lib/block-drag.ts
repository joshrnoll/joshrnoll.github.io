import type { Editor } from '@tiptap/core';

// The handle captures a single pointer. Short presses still open the command menu.
export function bindDrag(handle: HTMLButtonElement, getEditor: () => Editor | undefined, close: () => void) {
  let suppressClick = false;
  handle.addEventListener(
    'click',
    (event) => {
      if (suppressClick && event.detail) {
        event.stopImmediatePropagation();
        suppressClick = false;
      }
    },
    true,
  );
  handle.oncontextmenu = (event) => event.preventDefault();
  handle.onpointerdown = (event) => {
    const editor = getEditor();
    if (!editor?.isEditable || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    suppressClick = false;
    handle.setPointerCapture(event.pointerId);
    const root = editor.view.dom;
    const { doc, selection } = editor.state;
    const index = selection.$from.index(0);
    const block = root.children[index] as HTMLElement;
    if (!block) return;
    const line = document.createElement('div');
    line.className = 'drop-line';
    let y = event.clientY;
    let target = index;
    let frame = 0;
    const draw = () => {
      const viewport = window.parent.visualViewport;
      const bottom = Math.min(
        innerHeight - 90,
        (viewport?.height ?? innerHeight) + (viewport?.offsetTop ?? 0),
      );
      if (y < 55 || y > bottom - 45) window.scrollBy(0, y < 55 ? -10 : 10);
      const bounds = Array.from(root.children, (child) => child.getBoundingClientRect());
      target = bounds.findIndex((rect) => y < rect.top + rect.height / 2);
      if (target === -1) target = bounds.length;
      const rect = root.getBoundingClientRect();
      line.style.left = rect.left + 'px';
      line.style.width = rect.width + 'px';
      line.style.top = (bounds[target]?.top ?? bounds[bounds.length - 1].bottom) + 'px';
      frame = requestAnimationFrame(draw);
    };
    const start = () => {
      close();
      suppressClick = true;
      block.style.opacity = '.4';
      document.body.append(line);
      draw();
    };
    const timer = window.setTimeout(start, 300);
    handle.onpointermove = (move) => {
      y = move.clientY;
      if (!frame && event.pointerType === 'mouse' && Math.abs(y - event.clientY) > 5) {
        clearTimeout(timer);
        start();
      }
    };
    const finish = (end: PointerEvent) => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      line.remove();
      block.style.opacity = '';
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = null;
      if (
        !frame ||
        end.type !== 'pointerup' ||
        doc !== editor.state.doc ||
        target === index ||
        target === index + 1
      )
        return;
      const start = selection.$from.depth ? selection.$from.before(1) : selection.from;
      const node = doc.child(index);
      let destination = 0;
      for (let i = 0; i < target; i++) if (i !== index) destination += doc.child(i).nodeSize;
      editor.view.dispatch(editor.state.tr.delete(start, start + node.nodeSize).insert(destination, node));
      editor.commands.focus(destination + 1);
    };
    handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish;
  };
}
