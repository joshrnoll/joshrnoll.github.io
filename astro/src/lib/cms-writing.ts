import type { postIndex } from './cms-content';
import { getAllTags } from '../utils/tags';

type Posts = ReturnType<typeof postIndex>;
const dates = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });

function fillCard(card: Element, post: Posts[number]) {
  card.querySelector('a')!.setAttribute('href', post.href);
  card.querySelector('.card-title a, span.card-title')!.textContent = post.title;
  const time = card.querySelector('time')!;
  time.dateTime = new Date(post.date).toISOString();
  time.textContent = dates.format(post.date);
}

export function renderWriting(doc: Document, index: Posts) {
  const posts = index.filter((post) => !post.hidden);
  const recent = doc.querySelector('[aria-labelledby="writing-title"] ul');
  if (recent) {
    const articles = posts.filter((post) => post.kind === 'article');
    recent.querySelectorAll('li').forEach((card, i) => {
      const article = articles[i];
      card.hidden = !article;
      if (!article) return;
      card.id = 'post-' + article.href.slice(1, -1);
      fillCard(card, article);
    });
    return;
  }

  const list = doc.querySelector('#post-list');
  const template = doc.querySelector<HTMLTemplateElement>('#post-card-template');
  if (!list || !template) return;
  list.replaceChildren(
    ...posts.map((post) => {
      const card = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      fillCard(card, post);
      card.classList.toggle('note-card', post.kind === 'note');
      card.querySelector('.card-kind')!.textContent = post.kind;
      const desc = card.querySelector('.card-desc')!;
      if (post.description) desc.textContent = post.description;
      else desc.remove();
      card.dataset.tags = post.tags.join(',').toLowerCase();
      const tags = card.querySelector('.card-tags')!;
      const badge = tags.firstElementChild!;
      if (!post.tags.length) tags.remove();
      else
        tags.replaceChildren(
          ...post.tags.map((tag) => {
            const node = badge.cloneNode(false);
            node.textContent = tag;
            return node;
          }),
        );
      return card;
    }),
  );

  const pills = doc.querySelector('.tag-pills')!;
  const pill = pills.querySelector('.tag-pill');
  const selected = new Set(
    Array.from(pills.querySelectorAll('[aria-pressed=true]'), (el) => el.textContent?.trim()),
  );
  if (pill)
    pills.replaceChildren(
      ...getAllTags(posts).map((tag) => {
        const button = pill.cloneNode(false) as HTMLButtonElement;
        button.dataset.tag = tag.toLowerCase();
        button.textContent = tag;
        button.setAttribute('aria-pressed', String(selected.has(tag)));
        return button;
      }),
    );
  doc.querySelector('#tag-panel')!.dispatchEvent(new Event('posts-updated'));

  const bar = doc.querySelector('#search-bar')!;
  Object.assign(bar, { revisionPosts: posts });
  const input = doc.querySelector<HTMLInputElement>('#search-input')!;
  if (input.value) input.dispatchEvent(new Event('input'));
}
