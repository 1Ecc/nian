import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import { clip } from '../util.js';

export function plainText(node, max) {
  for (const block of node?.querySelectorAll('h1, h2, h3, h4, h5, h6, p, div, section, li, br') ?? []) block.append(' ');
  return clip(node?.textContent, max);
}

export function parseGeneric(html, url, max = 3000) {
  const { document } = parseHTML(html);
  const meta = (key) => document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')?.trim();
  const title = meta('og:title') || document.title?.trim();
  const description = meta('og:description');
  const author = meta('author');
  const published = meta('article:published_time');
  let article;
  try {
    article = new Readability(document, { serializer: node => plainText(node, max) }).parse();
  } catch { /* 仍可用网页元数据 */ }
  const text = article?.content || clip(description || title, max);
  if (!text) throw new Error('没有读到网页正文');
  const date = Date.parse(article?.publishedTime || published);
  return {
    title: article?.title || title || clip(text, 100), text, author: article?.byline || author || '',
    publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
    url, kind: 'generic', fromMeta: !article?.content,
  };
}
