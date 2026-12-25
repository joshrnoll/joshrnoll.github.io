import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { parseDocument } from 'yaml';
import type { Files } from './cms-content';

export function inlineTools(
  doc: Document,
  files: Files,
  editable: boolean,
  change: (path: string, text: string) => void,
) {
  doc.querySelectorAll('.cms-tools').forEach((el) => el.remove());
  if (!doc.querySelector('#cms-style')) {
    const style = doc.createElement('style');
    style.id = 'cms-style';
    style.textContent = `
      main {padding-bottom:12rem}
      [contenteditable=plaintext-only] {cursor:text; overflow-wrap:anywhere; min-width:.6em; min-height:1em}
      [contenteditable=plaintext-only]:hover {outline:1px dashed var(--blue); outline-offset:4px}
      [contenteditable=plaintext-only]:empty:before {content:attr(aria-label);opacity:.55}
      .cms-tools {display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;position:relative;z-index:3;margin:.6rem 0;max-width:100%;font:500 .85rem/1.4 var(--font-body);color:var(--comment);letter-spacing:normal}
      .cms-tools :is(button,select,input) {background:var(--surface);color:var(--fg);font:500 .85rem/1.4 var(--font-body);padding:.45rem .55rem;border:1px solid var(--line);border-radius:.45rem;max-width:100%;cursor:pointer}
      .cms-tools button:hover {border-color:var(--blue)}
      .cms-tools label {flex:1 1 13rem;min-width:0}
      .cms-tools input:not([type=checkbox]) {display:block;width:100%;font-size:1rem;cursor:text}
      .cms-tools input[type=checkbox] {margin-right:.5rem}
      .cms-tools button:disabled {opacity:.4}
      .cms-tools [aria-pressed=true] {border-color:var(--green);color:var(--green)}
      .cms-tools a {font-size:.92rem}
      .wall .rough-side { display:block; }
      .wall .scrap-slot {min-width:0}
      @media(max-width:760px){
        .wall .shipped h2:has([contenteditable=plaintext-only]) {position:static;width:auto;height:auto;margin:0 0 1.25rem;overflow:visible;clip-path:none;white-space:normal}
      }
      .wall .thread-arrows {display:none}
      .scrap-text[contenteditable] {display:block;min-width:2em;min-height:2em}
      .handwriting:has([contenteditable=plaintext-only]), .handwriting:has([contenteditable=plaintext-only]) * {animation:none!important;visibility:visible!important;clip-path:none!important}
      .handwriting .writing-area:has([contenteditable=plaintext-only]) {display:block}
      .handwriting .draft-line:has([contenteditable=plaintext-only]) {display:block; margin-bottom:.35em}
      .cms-body {min-height:1.6em}
      .cms-body:focus {white-space:pre-wrap}
      .project-card .cms-tools, .cms-options {width:100%;min-width:0}
      .cms-options {border-top:1px solid var(--line); padding-top:.5rem}
      .cms-options summary {color:var(--blue);font-size:.9rem;cursor:pointer}
      .cms-options .cms-tools + .cms-tools {border-top:1px solid var(--line);padding-top:.7rem}
      .cms-tools button {overflow-wrap:anywhere}
      .cms-edit-label {border:0;background:none;color:var(--blue);cursor:pointer;font-size:1rem;padding:.35rem}
      @media(max-width:550px){.wall .scrap-grid {grid-template-columns:1fr}}
    `;
    doc.head.append(style);
  }
  function documentFor(name: string) {
    const path = 'site/' + name + '.yaml';
    const data = parseDocument(files[path]);
    const save = () => change(path, data.toString({ lineWidth: 0 }));
    return { data, save };
  }
  function bind(
    node: HTMLElement,
    value: string,
    label: string,
    update: (value: string) => void,
    multiline = false,
  ) {
    node.contentEditable = editable ? 'plaintext-only' : 'false';
    node.textContent = value;
    node.setAttribute('aria-label', label);
    node.style.whiteSpace = multiline ? 'pre-wrap' : '';
    node.onbeforeinput = (event) => {
      if (!multiline && /insertParagraph|insertLineBreak/.test(event.inputType)) event.preventDefault();
    };
    node.oninput = () => {
      if (editable) update(multiline ? node.innerText : node.innerText.replace(/[\r\n]+/g, ' '));
    };
  }
  function markdown(node: HTMLElement, value: string, label: string, update: (value: string) => void) {
    bind(
      node,
      value,
      label,
      (next) => {
        value = next;
        update(next);
      },
      true,
    );
    node.classList.add('cms-body');
    node.style.whiteSpace = '';
    const render = () => {
      node.innerHTML = DOMPurify.sanitize(marked.parse(value, { async: false }), {
        USE_PROFILES: { html: true },
      });
    };
    node.onfocus = () => {
      if (editable) node.textContent = value;
    };
    node.onblur = render;
    render();
  }
  function tools(parent: Element) {
    const row = doc.createElement('div');
    row.className = 'cms-tools';
    if (editable) parent.append(row);
    return row;
  }
  function button(text: string, action: () => void) {
    const el = doc.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.onclick = action;
    return el;
  }
  function input(row: Element, label: string, value: string, update: (v: string) => void) {
    const wrapper = doc.createElement('label');
    wrapper.textContent = label;
    const field = doc.createElement('input');
    field.value = value;
    field.oninput = () => update(field.value);
    wrapper.append(field);
    row.append(wrapper);
    return field;
  }
  function order<T>(
    row: Element,
    items: T[],
    i: number,
    commit: () => void,
    name: string,
    remove?: () => void,
  ) {
    const move = (to: number) => {
      items.splice(to, 0, ...items.splice(i, 1));
      commit();
    };
    const up = button('↑', () => move(i - 1)),
      down = button('↓', () => move(i + 1));
    up.disabled = i === 0;
    down.disabled = i === items.length - 1;
    up.setAttribute('aria-label', 'Move ' + name + ' up');
    down.setAttribute('aria-label', 'Move ' + name + ' down');
    row.append(
      up,
      down,
      button('Remove ' + name, () => {
        if (!confirm('Remove this ' + name + '?')) return;
        remove?.();
        items.splice(i, 1);
        commit();
      }),
    );
  }
  return { doc, files, editable, change, documentFor, bind, markdown, tools, button, input, order };
}
export type InlineTools = ReturnType<typeof inlineTools>;
