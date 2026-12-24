import { parseDocument } from 'yaml';
import type { Files } from './cms-content';

type Scrap = { text: string; paper: string; ink?: string; target?: string; crossedOut?: boolean };

export function editHome(
  doc: Document,
  files: Files,
  editable: boolean,
  change: (path: string, text: string) => void,
) {
  const grid = doc.querySelector<HTMLElement>('.scrap-grid');
  if (!grid) return;
  const home = parseDocument(files['site/home.yaml']);
  const scraps = parseDocument(files['site/scraps.yaml']);
  const wall: Scrap[] = scraps.toJS().wall ?? [];
  const saveWall = () => {
    scraps.set('wall', wall);
    change('site/scraps.yaml', scraps.toString({ lineWidth: 0 }));
  };
  const bind = (
    node: HTMLElement,
    value: string,
    label: string,
    update: (next: string) => void,
    multiline = false,
  ) => {
    node.textContent = value;
    node.contentEditable = editable ? 'plaintext-only' : 'false';
    node.setAttribute('aria-label', label);
    node.style.whiteSpace = 'pre-wrap';
    node.style.cursor = editable ? 'text' : '';
    node.onbeforeinput = (event) => {
      if (!multiline && event.inputType.startsWith('insert') && /Paragraph|LineBreak/.test(event.inputType)) {
        event.preventDefault();
        node.blur();
      }
    };
    node.oninput = () => update(node.innerText);
  };
  const button = (text: string, action: () => void) => {
    const control = doc.createElement('button');
    control.textContent = text;
    control.onclick = action;
    return control;
  };
  if (!doc.querySelector('#cms-style')) {
    const style = doc.createElement('style');
    style.id = 'cms-style';
    style.textContent = `
      [contenteditable=plaintext-only]:hover {outline:1px dashed var(--blue);outline-offset:4px}
      [contenteditable=plaintext-only]:empty:before {content:attr(aria-label);opacity:.6}
      .wall .rough-side { display:block; }
      .wall .scrap-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
      .wall .thread-arrows {display:none}
      .cms-tools {display:flex;gap:.25rem;flex-wrap:wrap;position:relative;z-index:3;margin:.6rem 0}
      .cms-tools :is(button,select,input) {background:var(--surface);color:var(--fg);font:500 .83rem var(--font-body);border-radius:.45rem;border:1px solid var(--line);padding:.45rem;max-width:100%;cursor:pointer}
      .cms-tools input {width:100%;font-size:1rem}
      .scrap-text[contenteditable] {display:block;min-width:2em;min-height:2em}
    `;
    doc.head.append(style);
  }
  doc.querySelectorAll('.cms-tools').forEach((node) => node.remove());
  doc.title = String(home.get('pageTitle'));
  const title = doc.createElement('div');
  title.className = 'cms-tools';
  const tagline = doc.querySelector<HTMLElement>('[data-cms-tagline]')!;
  if (editable) {
    const input = doc.createElement('input');
    input.setAttribute('aria-label', 'Browser title');
    input.value = String(home.get('pageTitle'));
    input.oninput = () => {
      home.set('pageTitle', input.value);
      doc.title = input.value;
      change('site/home.yaml', home.toString({ lineWidth: 0 }));
    };
    title.append('Browser title', input);
    tagline.closest('header')!.before(title);
  }
  if (editable) {
    doc.querySelector('.writing-area')?.removeAttribute('aria-hidden');
    doc.querySelector('.rough-heading')?.removeAttribute('aria-hidden');
  }
  const fields = [
    ['[data-cms-tagline]', 'tagline'],
    ['.handwriting-name', 'hero.name'],
    ['.final-first', 'hero.finalFirst'],
    ['.final-second', 'hero.finalSecond'],
    ['.about h2', 'about.heading'],
    ['.about .resume-link', 'about.resumeLink'],
  ];
  for (const [selector, key] of fields) {
    const node = doc.querySelector<HTMLElement>(selector);
    if (!node) continue;
    const parts = key.split('.');
    bind(node, String(home.getIn(parts)), key, (value) => {
      home.setIn(parts, value);
      change('site/home.yaml', home.toString({ lineWidth: 0 }));
    });
  }
  const template = doc.querySelector<HTMLTemplateElement>('#scrap-template')!;
  const redraw = () => {
    grid.replaceChildren();
    wall.forEach((item, i) => {
      const slot = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const card = slot.querySelector<HTMLElement>('.scrap')!;
      const text = slot.querySelector<HTMLElement>('.scrap-text')!;
      const restyle = () => {
        card.className = 'scrap paper-' + item.paper + ' ink-' + (item.ink ?? 'black');
        text.style.textDecoration = item.crossedOut ? 'line-through' : '';
      };
      restyle();
      bind(
        text,
        item.text,
        'Scratch note ' + (i + 1),
        (value) => {
          item.text = value;
          saveWall();
        },
        true,
      );
      grid.append(slot);
      if (!editable) return;
      const tools = doc.createElement('div');
      tools.className = 'cms-tools';
      const choose = (label: string, values: string[], current: string, action: (value: string) => void) => {
        const select = doc.createElement('select');
        select.setAttribute('aria-label', label + ' ' + (i + 1));
        for (const value of values) {
          const option = doc.createElement('option');
          option.value = value;
          option.textContent = value || 'No arrow';
          select.append(option);
        }
        select.value = current;
        select.onchange = () => {
          action(select.value);
          restyle();
          saveWall();
        };
        tools.append(select);
      };
      choose(
        'Paper',
        ['yellow', 'pink', 'blue', 'ruled', 'ink'],
        item.paper,
        (value) => (item.paper = value),
      );
      choose('Ink', ['black', 'blue', 'red', 'green'], item.ink ?? 'black', (value) => (item.ink = value));
      choose(
        'Arrow',
        ['', ...Array.from(doc.querySelectorAll('.shipped-card'), (node) => node.id)],
        item.target ?? '',
        (value) => {
          if (value) item.target = value;
          else delete item.target;
        },
      );
      const move = (to: number) => {
        if (to < 0 || to >= wall.length) return;
        wall.splice(i, 1);
        wall.splice(to, 0, item);
        saveWall();
        redraw();
      };
      tools.append(
        button(item.crossedOut ? 'Unstrike' : 'Strike', () => {
          item.crossedOut = !item.crossedOut;
          saveWall();
          redraw();
        }),
        button('↑', () => move(i - 1)),
        button('↓', () => move(i + 1)),
        button('Remove', () => {
          if (confirm('Remove this scratch note?')) {
            wall.splice(i, 1);
            saveWall();
            redraw();
          }
        }),
      );
      slot.append(tools);
    });
    if (editable) {
      const tools = doc.createElement('div');
      tools.className = 'cms-tools';
      tools.append(
        button('+ Scratch note', () => {
          wall.push({ text: '', paper: 'yellow' });
          saveWall();
          redraw();
          grid.querySelectorAll<HTMLElement>('.scrap-text')[wall.length - 1].focus();
        }),
      );
      grid.append(tools);
    }
  };
  redraw();
}
