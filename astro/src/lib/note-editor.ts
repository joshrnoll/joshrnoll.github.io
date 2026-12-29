import { CanvasCode, canvasImage } from './cms-markdown';
import { common, createLowlight } from 'lowlight';
import powershell from 'highlight.js/lib/languages/powershell';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import { bindDrag } from './block-drag';
import { Editor, getMarkRange } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from '@tiptap/markdown';

const lowlight = createLowlight({ ...common, powershell, dockerfile });

export class NoteEditor extends HTMLElement {
  whiteboard?: (insert: (src: string, alt: string) => void) => void;
  pickImage?: (insert: (src: string, alt: string) => void) => void;
  private editor?: Editor;
  private language = this.querySelector<HTMLSelectElement>('.language')!;
  private upload = this.querySelector<HTMLInputElement>('input')!;
  private raw = this.querySelector<HTMLTextAreaElement>('.source')!;
  private storeImage?: (path: string, data: string) => Promise<void>;
  private head = '';
  private source?: object;
  private insert = this.querySelector<HTMLButtonElement>('.insert')!;
  private menu = this.querySelector<HTMLElement>('.commands')!;
  private selected = 0;
  private manual = false;
  private slash = '';
  private onEdit?: (body: string) => void;

  connectedCallback() {
    // Keep the caret in the current block when tapping the controls.
    bindDrag(
      this.insert,
      () => this.editor,
      () => this.closeMenu(),
    );
    this.insert.title = 'Tap for options · Hold and drag to move';
    this.language.replaceChildren(new Option('Plain text', ''));
    for (const lang of 'bash powershell shell python javascript typescript json yaml toml html css markdown go rust java c cpp csharp sql dockerfile hcl xml diff ruby php'.split(
      ' ',
    )) {
      this.language.add(new Option(lang, lang));
    }
    this.language.onchange = () => {
      // On iOS, focusing the editor immediately refreshes the picker from the document.
      const editor = this.editor;
      if (!editor?.isEditable) return;
      editor.commands.updateAttributes('codeBlock', { language: this.language.value || null });
      editor.commands.focus();
    };
    this.menu.onpointerdown = (event) => event.preventDefault();
    this.insert.onclick = () => {
      if (!this.menu.hidden) {
        this.closeMenu();
        return;
      }
      this.manual = true;
      this.refresh();
    };
    document.addEventListener('pointerdown', this.dismissOutside, true);
    document.addEventListener('focusin', this.dismissOutside, true);
  }

  private dismissOutside = (event: Event) => {
    if (this.menu.hidden) return;
    const path = event.composedPath();
    if (path.includes(this.insert) || path.includes(this.menu)) return;
    if (event.type === 'focusin' && path.includes(this)) return;
    this.closeMenu();
  };

  private closeMenu() {
    this.manual = false;
    this.menu.hidden = true;
    this.insert.setAttribute('aria-expanded', 'false');
  }

  disconnectedCallback() {
    document.removeEventListener('pointerdown', this.dismissOutside, true);
    document.removeEventListener('focusin', this.dismissOutside, true);
    this.editor?.destroy();
    this.editor = undefined;
  }

  display(
    source: object | undefined,
    markdown: string,
    editable: boolean,
    update: (body: string) => void,
    sourceMode: boolean,
    storeImage: (path: string, data: string) => Promise<void>,
    head: string,
  ) {
    this.storeImage = storeImage;
    this.head = head;
    this.raw.hidden = !sourceMode;
    this.querySelector<HTMLElement>('.writing')!.hidden = sourceMode;
    if (sourceMode) {
      this.editor?.destroy();
      this.editor = undefined;
      this.insert.hidden = this.language.hidden = true;
      this.closeMenu();
      this.raw.value = markdown;
      this.raw.readOnly = !editable;
      this.raw.oninput = () => update(this.raw.value);
      return;
    }
    this.onEdit = update;
    // Keep undo history local to the selected note.
    if (this.source !== source) {
      this.editor?.destroy();
      this.editor = undefined;
      this.source = source;
    }
    if (!this.editor) {
      this.editor = new Editor({
        element: this.querySelector<HTMLElement>('.writing')!,
        extensions: [
          StarterKit.configure({ link: { openOnClick: false }, codeBlock: false }),
          CanvasCode.configure({
            // Leave unlabelled fences unchanged and skip language guessing while typing.
            lowlight: { ...lowlight, highlightAuto: (text: string) => lowlight.highlight('plaintext', text) },
          }),
          canvasImage(() => this.head),
          Markdown,
          Placeholder.configure({ placeholder: 'Write something or type / for blocks' }),
        ],
        editable,
        content: markdown,
        contentType: 'markdown',
        editorProps: {
          attributes: { 'aria-label': 'Note body', role: 'textbox', 'aria-multiline': 'true' },
          handleKeyDown: (_, event) => this.keydown(event),
        },
        onUpdate: ({ editor }) => {
          if (editor.isEditable) this.onEdit?.(editor.isEmpty ? '' : editor.getMarkdown());
          this.refresh();
        },
        onSelectionUpdate: () => {
          if (!this.manual) this.refresh();
        },
        onFocus: () => this.refresh(),
      });
    } else {
      this.editor.setEditable(editable, false);
      if (this.editor.getMarkdown() !== markdown) {
        this.editor.commands.setContent(markdown, { contentType: 'markdown', emitUpdate: false });
      }
    }
    this.manual = false;
    this.refresh();
  }

  focusBody() {
    if (!this.raw.hidden) this.raw.focus();
    else this.editor?.commands.focus('start');
  }

  private keydown(event: KeyboardEvent) {
    if (event.isComposing) return false;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      this.editLink();
      return true;
    }
    if (this.menu.hidden) return false;
    const buttons = this.menu.querySelectorAll('button');
    if (event.key === 'Enter') buttons[this.selected]?.click();
    else if (event.key === 'Escape') {
      this.closeMenu();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      this.selected =
        (this.selected + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons.forEach((button, i) => button.classList.toggle('selected', i === this.selected));
      buttons[this.selected].scrollIntoView({ block: 'nearest' });
    } else return false;
    return true;
  }

  private canLink() {
    const editor = this.editor;
    if (!editor?.isEditable || editor.isActive('codeBlock') || editor.isActive('code')) return false;
    const { $from, $to } = editor.state.selection;
    return $from.parent.isTextblock && $from.sameParent($to);
  }

  private editLink() {
    if (!this.canLink()) return;
    const editor = this.editor!;
    const { doc, selection, schema } = editor.state;
    const { $from, to } = selection;
    const range = getMarkRange($from, schema.marks.link);
    const existing = range && range.to >= to ? range : undefined;
    const start = existing?.from ?? $from.pos - this.slash.length;
    const end = existing?.to ?? to;
    const text = this.slash ? '' : doc.textBetween(start, end);
    const dialog = window.parent.document.querySelector<HTMLDialogElement>('#link-dialog')!;
    const url = dialog.querySelector<HTMLInputElement>('[name=href]')!;
    const label = dialog.querySelector<HTMLInputElement>('[name=label]')!;
    dialog.querySelector('h1')!.textContent = existing ? 'Edit link' : 'Add link';
    dialog.querySelector<HTMLButtonElement>('[value=remove]')!.hidden = !existing;
    const mark = existing ? schema.marks.link.isInSet(doc.nodeAt(start)!.marks) : undefined;
    url.value = mark?.attrs.href ?? '';
    label.value = text;
    url.setCustomValidity('');
    url.oninput = () => url.setCustomValidity('');
    dialog.querySelector('form')!.onsubmit = (event) => {
      if (event.submitter?.getAttribute('value') === 'remove') return;
      const href = url.value.trim();
      if (!/^(https?:\/\/[^/]|mailto:.|tel:.|\/(?!\/)|#.)/i.test(href) ||
          /[\s\\<>]/.test(href) || !URL.canParse(href, 'https://joshrnoll.com')) {
        event.preventDefault();
        url.setCustomValidity('Enter a web address, site path, #anchor, mailto: or tel: link.');
        url.reportValidity();
      }
    };
    this.closeMenu();
    dialog.returnValue = '';
    dialog.onclose = () => {
      dialog.onclose = null;
      if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc) return;
      const tr = editor.state.tr;
      if (dialog.returnValue === 'remove') {
        tr.removeMark(start, end, schema.marks.link);
      } else if (dialog.returnValue === 'apply') {
        const href = url.value.trim().replace(/\(/g, '%28').replace(/\)/g, '%29');
        const value = label.value.trim() || href;
        if (value !== text) tr.insertText(value, start, end);
        tr.addMark(start, start + value.length, schema.marks.link.create({ ...mark?.attrs, href }));
        tr.setSelection(TextSelection.create(tr.doc, start + value.length));
      }
      if (tr.docChanged) {
        tr.removeStoredMark(schema.marks.link);
        editor.view.dispatch(tr);
      }
      editor.commands.focus();
    };
    dialog.showModal();
    url.select();
  }

  private refresh() {
    const editor = this.editor;
    this.language.hidden = true;
    this.insert.hidden = !editor?.isEditable;
    this.menu.hidden = true;
    this.insert.setAttribute('aria-expanded', 'false');
    if (!editor?.isEditable) return;
    const { $from, empty } = editor.state.selection;
    const offset = $from.depth ? $from.before(1) : $from.pos;
    const selectedNode = editor.state.doc.nodeAt(offset);
    if (!selectedNode) return;
    const block = editor.view.nodeDOM(offset) as HTMLElement | null;
    const top =
      (block?.getBoundingClientRect().top ?? this.getBoundingClientRect().top) -
      this.getBoundingClientRect().top;
    this.insert.style.top = top + 'px';
    if (editor.isActive('codeBlock')) {
      const lang = editor.getAttributes('codeBlock').language ?? '';
      if (!Array.from(this.language.options).some((option) => option.value === lang))
        this.language.add(new Option(lang, lang));
      this.language.value = lang;
      this.language.style.top = top + 6 + 'px';
      this.language.hidden = false;
    }
    this.slash =
      empty && $from.parent.type.name === 'paragraph'
        ? ($from.parent.textBetween(0, $from.parentOffset).match(/^\/[a-z ]*$/i)?.[0] ?? '')
        : '';
    if (!this.manual && (!this.slash || !editor.isFocused)) return;

    const chain = () => {
      const action = editor.chain().focus();
      if (this.slash) action.deleteRange({ from: $from.pos - this.slash.length, to: $from.pos });
      return action;
    };
    const choices: Record<string, () => void> = {
      Text: () => chain().clearNodes().run(),
      ...(this.canLink() ? { Link: () => this.editLink() } : {}),
      Heading: () => chain().setHeading({ level: 2 }).run(),
      Subheading: () => chain().setHeading({ level: 3 }).run(),
      'Bullet list': () => chain().toggleBulletList().run(),
      'Numbered list': () => chain().toggleOrderedList().run(),
      Quote: () => chain().toggleBlockquote().run(),
      'Code block': () => chain().toggleCodeBlock().run(),
      Whiteboard: () => {
        const action = chain();
        this.whiteboard?.((src, alt) => {
          if (this.editor === editor) action.setImage({ src, alt }).run();
        });
      },
      'Site images': () => {
        const action = chain();
        this.pickImage?.((src, alt) => {
          if (this.editor === editor) action.setImage({ src, alt }).run();
        });
      },
      'Upload image': () => {
        this.upload.value = '';
        const action = chain();
        this.upload.onchange = async () => {
          const file = this.upload.files?.[0];
          if (!file || this.editor !== editor) return;
          try {
            const extension = new Map([
              ['image/jpeg', 'jpg'],
              ['image/png', 'png'],
              ['image/gif', 'gif'],
              ['image/webp', 'webp'],
            ]).get(file.type);
            if (!extension || file.size > 5 * 1024 * 1024)
              throw new Error('Choose a PNG, JPEG, GIF or WebP up to 5 MB.');
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result).split(',')[1]);
              reader.onerror = () => reject(new Error('Could not read image.'));
              reader.readAsDataURL(file);
            });
            if (this.editor !== editor) return;
            const path = 'uploads/' + crypto.randomUUID() + '.' + extension;
            const alt = window.prompt('Image description', file.name.split('.')[0]);
            if (alt === null) return;
            await this.storeImage!(path, data);
            if (this.editor === editor) action.setImage({ src: '/' + path, alt }).run();
          } catch (error) {
            alert(String(error));
          }
        };
        this.upload.click();
      },
      'Image URL': () => {
        const src = window.prompt('Image URL');
        if (src && /^(https?:\/\/|\/[^/])/i.test(src)) {
          chain()
            .setImage({ src, alt: window.prompt('Image description') ?? '' })
            .run();
        }
      },
      'Move up': () => this.move(-1),
      'Move down': () => this.move(1),
      'Delete block': () =>
        chain()
          .deleteRange({ from: offset, to: offset + selectedNode.nodeSize })
          .run(),
    };
    this.selected = 0;
    const buttons = Object.entries(choices)
      .filter(([name]) => name.toLowerCase().includes(this.slash.slice(1).toLowerCase()))
      .filter(([name]) => this.manual || !/^(Move|Delete)/.test(name))
      .filter(([name]) => name !== 'Move up' || offset > 0)
      .filter(
        ([name]) => name !== 'Move down' || offset + selectedNode.nodeSize < editor.state.doc.content.size,
      )
      .map(([name, execute], index) => {
        const button = document.createElement('button');
        button.textContent = name;
        button.classList.toggle('selected', index === 0);
        button.onclick = () => {
          this.closeMenu();
          execute();
        };
        return button;
      });
    if (!buttons.length) return;
    this.menu.replaceChildren(...buttons);
    this.menu.hidden = false;
    this.insert.setAttribute('aria-expanded', 'true');
    this.menu.scrollTop = 0;
    this.positionMenu(top);
  }

  private positionMenu(top: number) {
    // The on-screen keyboard changes the outer visual viewport, not the iframe height.
    const frame = window.frameElement;
    const viewport = frame ? window.parent.visualViewport : window.visualViewport;
    const viewportTop = (viewport?.offsetTop ?? 0) - (frame?.getBoundingClientRect().top ?? 0);
    const viewportBottom = viewportTop + (viewport?.height ?? innerHeight);
    const anchor = this.insert.getBoundingClientRect();
    const above = anchor.top - viewportTop - 12;
    const below = Math.min(innerHeight - 100, viewportBottom) - anchor.bottom - 12;
    const openAbove = below < 220 && above > below;
    const space = openAbove ? above : below;
    this.menu.style.maxHeight = Math.max(100, Math.min(300, space)) + 'px';
    const offset = openAbove ? -this.menu.offsetHeight - 4 : anchor.height + 4;
    this.menu.style.top = top + offset + 'px';
    if (space < 100) this.menu.scrollIntoView({ block: 'center' });
  }

  private move(direction: number) {
    const editor = this.editor!;
    const { doc, selection } = editor.state;
    const index = selection.$from.index(0);
    const target = index + direction;
    if (target < 0 || target >= doc.childCount) return;
    const start = selection.$from.depth ? selection.$from.before(1) : selection.from;
    const node = doc.child(index);
    const destination = start + direction * doc.child(target).nodeSize;
    const tr = editor.state.tr.delete(start, start + node.nodeSize).insert(destination, node);
    editor.view.dispatch(tr);
    editor.commands.focus(destination + 1);
  }
}

if (!customElements.get('note-editor')) customElements.define('note-editor', NoteEditor);
