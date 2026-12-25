import type { z } from 'astro/zod';
import type { homelabSchema, projectsSchema, scrapsSchema } from './content-schemas';
import { inlineTools, type InlineTools } from './cms-inline';
import { editHome } from './cms-home';
import { type postIndex, slugify, type Files } from './cms-content';
import { loadImage, pickImage } from './cms-images';

export function editSite(
  doc: Document,
  files: Files,
  editable: boolean,
  change: (path: string, text: string) => void,
  head: string,
  index: ReturnType<typeof postIndex>,
) {
  const ctx = inlineTools(doc, files, editable, change);
  switch (doc.location.pathname) {
    case '/homelab/':
      return homelab(ctx);
    case '/projects/':
      return projects(ctx, head, index);
    case '/':
      featured(ctx);
  }
  editHome(ctx);
}

function homelab(ctx: InlineTools) {
  const { doc, bind, tools, input, button, order, markdown, documentFor, editable } = ctx;
  const { data, save } = documentFor('homelab');
  const page: z.infer<typeof homelabSchema> = data.toJS();
  const article = doc.querySelector('.post-content')!;
  const header = article.querySelector('header')!;
  const prose = article.querySelector('.prose')!;
  const frame = prose.querySelector('iframe')!;
  const links = frame.nextElementSibling!;
  const fields = tools(header);
  bind(header.querySelector('h1')!, page.title, 'Page title', (title) => {
    data.set('title', title);
    save();
  });
  input(fields, 'Page description', page.description, (value) => {
    data.set('description', value);
    save();
  });
  const diagram = (key: keyof typeof page.diagram) => (value: string) => {
    data.setIn(['diagram', key], value);
    save();
  };
  bind(prose.querySelector('#diagram')!, page.diagram.heading, 'Diagram heading', diagram('heading'));
  frame.title = page.diagram.frameTitle;
  const caption = tools(prose);
  if (editable) frame.after(caption);
  input(caption, 'Diagram accessibility title', frame.title, (value) => {
    frame.title = value;
    diagram('frameTitle')(value);
  });
  bind(links.querySelector('a')!, page.diagram.fullScreenLink, 'Full screen link', diagram('fullScreenLink'));
  bind(links.querySelector('a:last-child')!, page.diagram.rawSvgLink, 'SVG link', diagram('rawSvgLink'));
  const sections = page.sections;
  const persist = () => {
    data.set('sections', sections);
    save();
  };
  const commit = () => {
    persist();
    draw();
  };
  function draw() {
    while (links.nextSibling) links.nextSibling.remove();
    sections.forEach((section, i) => {
      const heading = doc.createElement(section.level);
      heading.id = section.id || slugify(section.heading);
      bind(heading, section.heading, 'Section heading ' + (i + 1), (v) => {
        section.heading = v;
        persist();
      });
      const body = doc.createElement('div');
      markdown(body, section.body, 'Section text ' + (i + 1), (v) => {
        section.body = v;
        persist();
      });
      prose.append(heading, body);
      const row = tools(prose);
      const level = doc.createElement('select');
      level.setAttribute('aria-label', 'Heading level');
      level.add(new Option('Heading', 'h2'));
      level.add(new Option('Subheading', 'h3'));
      level.value = section.level;
      level.onchange = () => {
        section.level = level.value === 'h2' ? 'h2' : 'h3';
        commit();
      };
      row.append(level);
      input(row, 'Section anchor', section.id ?? '', (v) => {
        section.id = v;
        heading.id = v || slugify(section.heading);
        persist();
      });
      order(row, sections, i, commit, 'section');
    });
    tools(prose).append(
      button('+ Section', () => {
        sections.push({ heading: '', level: 'h2', body: '' });
        commit();
        prose
          .querySelectorAll<HTMLElement>('[aria-label^="Section heading"]')
          .item(sections.length - 1)
          .focus();
      }),
    );
  }
  draw();
}

type Projects = z.infer<typeof projectsSchema>;
function featured({ doc, documentFor }: InlineTools) {
  const { data } = documentFor('projects');
  const { projects, featured }: Projects = data.toJS();
  const template = doc.querySelector<HTMLTemplateElement>('#featured-template')!;
  const list = template.parentElement!;
  list.querySelectorAll('li').forEach((card) => card.remove());
  for (const id of featured) {
    const project = projects.find((p) => p.id === id);
    if (!project) continue;
    const card = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    card.id = 'project-' + id;
    card.querySelector('a')!.href = '/projects/#' + id;
    card.querySelector('.card-title')!.textContent = project.title;
    card.querySelector('.project-description')!.textContent = project.description;
    list.append(card);
  }
}

function projects(ctx: InlineTools, head: string, index: ReturnType<typeof postIndex>) {
  const { doc, files, documentFor, bind, tools, input, button, order, editable } = ctx;
  const { data, save } = documentFor('projects');
  const { projects, featured }: Projects = data.toJS();
  const articles = index.filter((post) => post.kind === 'article' && !post.hidden);
  const template = doc.querySelector<HTMLTemplateElement>('#project-template')!;
  const list = doc.querySelector('.project-list')!;
  const scraps = documentFor('scraps');
  const { wall }: z.infer<typeof scrapsSchema> = scraps.data.toJS();
  const targets = (wall ?? []).map((scrap) => projects.find((p) => 'project-' + p.id === scrap.target));
  const expanded = new Set<Projects['projects'][number]>();
  const persist = () => {
    let changed = false;
    targets.forEach((project, i) => {
      if (!project) return;
      const path = ['wall', i, 'target'];
      const target = projects.includes(project) ? 'project-' + project.id : undefined;
      if (scraps.data.getIn(path) === target) return;
      if (target) scraps.data.setIn(path, target);
      else scraps.data.deleteIn(path);
      changed = true;
    });
    if (changed) scraps.save();
    data.set('projects', projects);
    data.set('featured', featured);
    save();
  };
  const commit = () => {
    persist();
    draw();
  };
  const split = (value: string) =>
    value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  const removeFeatured = (id: string) => {
    const i = featured.indexOf(id);
    if (i >= 0) featured.splice(i, 1);
  };
  function draw() {
    list.replaceChildren();
    projects.forEach((project, i) => {
      const card = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      card.id = project.id;
      list.append(card);
      const details = doc.createElement('details');
      const summary = doc.createElement('summary');
      summary.textContent = 'Project options';
      details.className = 'cms-options';
      details.append(summary);
      details.open = expanded.has(project);
      details.ontoggle = () => {
        if (!details.isConnected) return;
        if (details.open) expanded.add(project);
        else expanded.delete(project);
      };
      if (editable) card.append(details);
      const photo = card.querySelector('.project-photo')!;
      const sticky = photo.querySelector('.sticky-note-area')!;
      const paper = sticky.querySelector('.sticky-note-paper')!;
      paper.textContent = project.title;
      const image = doc.createElement('img');
      const preview = () => {
        photo.replaceChildren();
        if (project.image) {
          image.alt = project.imageAlt ?? '';
          void loadImage(image, project.image, head);
          photo.append(image);
        } else photo.append(sticky);
      };
      preview();
      const images = tools(details);
      images.append(
        button('Site images', () =>
          pickImage(files, head, (src, alt) => {
            project.image = src;
            project.imageAlt = alt;
            commit();
          }),
        ),
      );
      const url = input(images, 'Image URL', project.image ?? '', (v) => {
        project.image = v;
        persist();
      });
      url.onchange = preview;
      input(images, 'Image alt text', project.imageAlt ?? '', (v) => {
        image.alt = project.imageAlt = v;
        persist();
      });
      bind(card.querySelector('h2')!, project.title, 'Project title', (v) => {
        paper.textContent = project.title = v;
        persist();
      });
      bind(card.querySelector('p')!, project.description, 'Project description', (v) => {
        project.description = v;
        persist();
      });
      const stack = card.querySelector('.project-stack')!;
      const chip = stack.firstElementChild!;
      const showStack = () =>
        stack.replaceChildren(
          ...(project.stack ?? []).map((name) => {
            const li = chip.cloneNode(false);
            li.textContent = name;
            return li;
          }),
        );
      showStack();
      const links = card.querySelector('.project-links')!;
      const anchor = links.firstElementChild!;
      links.replaceChildren();
      const addLink = (title: string, href: string, external = false) => {
        const a = anchor.cloneNode(false) as HTMLAnchorElement;
        a.textContent = title;
        if (/^(https?:\/\/|\/|#|mailto:)/i.test(href)) a.href = href;
        if (external) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        links.append(a);
        return a;
      };
      const settings = tools(details);
      input(settings, 'Technologies, comma separated', (project.stack ?? []).join(', '), (v) => {
        project.stack = split(v);
        showStack();
        persist();
      });
      const related = project.articles ?? [];
      const showArticles = () => {
        links.querySelectorAll('.project-article').forEach((a) => a.remove());
        for (const name of related) {
          const post = articles.find((p) => p.path === 'blog/' + name + '.md');
          if (post) addLink(post.title + ' →', post.href).className = 'project-article';
        }
      };
      showArticles();
      const relatedTools = tools(details);
      const choose = doc.createElement('select');
      choose.setAttribute('aria-label', 'Link an article');
      choose.add(new Option('Link an article…', ''));
      for (const post of articles) {
        const name = post.path.slice(5, -3);
        if (!related.includes(name)) choose.add(new Option(post.title, name));
      }
      choose.onchange = () => {
        if (!choose.value) return;
        related.push(choose.value);
        project.articles = related;
        commit();
      };
      relatedTools.append(choose);
      for (const [n, name] of related.entries()) {
        const title = articles.find((p) => p.path === 'blog/' + name + '.md')?.title ?? name;
        relatedTools.append(
          button('Unlink ' + title, () => {
            related.splice(n, 1);
            commit();
          }),
        );
      }
      const items = project.links ?? [];
      items.forEach((link, n) => {
        const a = addLink(link.label, link.href, link.external);
        if (!editable) return;
        a.removeAttribute('href');
        bind(a, link.label, 'Link label', (v) => {
          link.label = v;
          persist();
        });
        const row = tools(details);
        input(row, link.label + ' URL', link.href, (v) => {
          link.href = v;
          persist();
        });
        const label = doc.createElement('label'),
          external = doc.createElement('input');
        external.type = 'checkbox';
        external.checked = !!link.external;
        external.onchange = () => {
          link.external = external.checked;
          persist();
        };
        label.append(external, 'New tab');
        row.append(label);
        order(row, items, n, commit, 'link');
      });
      const actions = tools(details);
      actions.append(
        button('+ Link', () => {
          items.push({ label: 'New link', href: '' });
          project.links = items;
          commit();
        }),
      );
      const pos = featured.indexOf(project.id);
      const toggle = button(pos < 0 ? 'Feature on homepage' : 'Featured #' + (pos + 1), () => {
        if (pos < 0) featured.push(project.id);
        else removeFeatured(project.id);
        commit();
      });
      toggle.setAttribute('aria-pressed', String(pos >= 0));
      actions.append(toggle);
      if (pos > 0)
        actions.append(
          button('Feature earlier', () => {
            featured.splice(pos - 1, 0, ...featured.splice(pos, 1));
            commit();
          }),
        );
      const id = input(actions, 'Project anchor', project.id, (v) => {
        const slot = featured.indexOf(project.id);
        if (slot >= 0) featured[slot] = v;
        card.id = project.id = v;
        persist();
      });
      id.pattern = '[a-z0-9-]+';
      order(actions, projects, i, commit, 'project', () => removeFeatured(project.id));
    });
  }
  draw();
  const add = tools(list.parentElement!);
  if (editable) list.before(add);
  add.append(
    button('+ Project', () => {
      projects.unshift({
        title: '',
        description: '',
        id: 'project-' + crypto.randomUUID().slice(0, 8),
        links: [],
        stack: [],
      });
      expanded.add(projects[0]);
      commit();
      list.querySelector('h2')!.focus();
    }),
  );
  const target = doc.location.hash.slice(1);
  if (target) doc.getElementById(target)?.scrollIntoView();
}
