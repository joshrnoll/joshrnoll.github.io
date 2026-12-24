import type { InlineTools } from './cms-inline';

type Scrap = { text: string; paper: string; ink?: string; target?: string; crossedOut?: boolean };

export function editHome(ctx: InlineTools) {
  const { doc, editable, documentFor, bind, button, tools, input, markdown } = ctx;
  const yard = doc.location.pathname === '/scrapyard/';
  const grid = doc.querySelector<HTMLElement>(yard ? '.yard-scraps' : '.scrap-grid')!;
  const { data: scraps, save } = documentFor('scraps');
  const key = yard ? 'yard' : 'wall';
  const wall: Scrap[] = scraps.toJS()[key] ?? [];
  const saveWall = () => {
    scraps.set(key, wall);
    save();
  };
  const { data, save: commit } = yard ? { data: scraps, save } : documentFor('home');
  const get = (key: string) => String(data.getIn(key.split('.')) ?? '');
  const set = (key: string) => (value: string) => {
    data.setIn(key.split('.'), value);
    commit();
  };
  const field = (selector: string, key: string, label: string) => {
    const node = doc.querySelector<HTMLElement>(selector)!;
    bind(node, get(key), label, set(key));
  };
  if (yard) {
    field('.yard-header h1 b', 'page.title', 'Scrapyard title');
    field('.yard-header p', 'page.subtitle', 'Subtitle');
    field('.draft-note', 'page.draftNote', 'Add a marker note');
    doc.querySelector<HTMLElement>('.draft-note')!.hidden = !editable && !get('page.draftNote');
    input(
      tools(doc.querySelector('.yard-header')!),
      'Page description',
      get('page.description'),
      set('page.description'),
    );
  } else {
    doc.title = get('pageTitle');
    const header = doc.querySelector('.wall-intro')!;
    const row = tools(header);
    if (editable) header.before(row);
    input(row, 'Browser title', get('pageTitle'), (value) => {
      doc.title = value;
      set('pageTitle')(value);
    });
    doc.querySelector('.writing-area')?.removeAttribute('aria-hidden');
    doc.querySelector('.rough-heading')?.removeAttribute('aria-hidden');
    field('[data-cms-tagline]', 'tagline', 'Tagline');
    field('.handwriting-name', 'hero.name', 'Name');
    field('.first-word', 'hero.erasedFrom', 'First erased phrase');
    field('.second-word', 'hero.erasedTo', 'Second erased phrase');
    field('.final-first', 'hero.finalFirst', 'First line');
    field('.final-second', 'hero.finalSecond', 'Second line');
    field('.rough-heading span', 'wall.scratchHeading', 'Scratch heading');
    field('[data-cms-shipped]', 'wall.shippedHeading', 'Shipped heading');
    field('#writing-title', 'wall.postsHeading', 'Posts heading');
    field('#projects-title', 'wall.projectsHeading', 'Projects heading');
    for (const name of ['posts', 'projects']) {
      const link = doc.querySelector<HTMLAnchorElement>('.group-heading a[href="/' + name + '/"]')!;
      const key = 'wall.' + name + 'Link';
      link.textContent = get(key);
      link.contentEditable = 'false';
      link.parentElement!.querySelector('.cms-edit-label')?.remove();
      if (editable) {
        const edit = button('✎', () => {
          bind(link, get(key), name + ' link label', set(key));
          link.focus();
          link.onblur = () => {
            link.contentEditable = 'false';
          };
        });
        edit.className = 'cms-edit-label';
        edit.setAttribute('aria-label', 'Edit ' + name + ' link label');
        link.after(edit);
      }
    }
    field('.about h2', 'about.heading', 'About heading');
    field('.resume-link span', 'about.resumeLink', 'Resume link');
    markdown(doc.querySelector('[data-cms-about]')!, get('about.body'), 'About text', set('about.body'));
    const image = doc.querySelector<HTMLImageElement>('.about-photo img')!;
    image.alt = get('about.photoAlt');
    input(tools(doc.querySelector('.about-text')!), 'Portrait alt text', image.alt, (value) => {
      image.alt = value;
      set('about.photoAlt')(value);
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
      if (!yard)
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
