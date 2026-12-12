import { fetchPublicText, PublicFetchError } from '../pipeline/drop-page.js';
import { clip, stripHtml } from '../util.js';

const xHosts = new Set(['x.com', 'twitter.com', 'mobile.twitter.com']);

export function xStatus(url) {
  if (!xHosts.has(url.hostname.replace(/^www\./, ''))) return null;
  const match = url.pathname.match(/^\/([a-z0-9_]{1,15})\/status\/(\d+)(?:\/|$)/i);
  return match && { handle: match[1], id: match[2] };
}

export function publishedIso(value) {
  if (typeof value === 'string' && !/^\d+$/.test(value)) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const date = new Date(Number(value) * 1000);
  return Number.isFinite(+date) ? date.toISOString() : null;
}

export async function readX(url, { id, handle }, options) {
  try {
    const { status } = JSON.parse(await fetchPublicText(`https://api.fxtwitter.com/2/status/${id}`, options));
    const text = typeof status?.text === 'string' ? clip(status.text, options?.max ?? 3000) : '';
    if (!text) throw new Error('FxTwitter 没有返回帖文');
    const screenName = typeof status.author?.screen_name === 'string' && /^[a-z0-9_]{1,15}$/i.test(status.author.screen_name)
      ? status.author.screen_name : handle;
    return {
      title: clip(text, 100), text, author: `X：@${screenName}`,
      publishedAt: publishedIso(status.created_at) ?? publishedIso(status.created_timestamp),
      url, kind: 'x',
    };
  } catch (err) {
    if (err instanceof PublicFetchError) throw err;
    const params = new URLSearchParams({ url, omit_script: '1' });
    const data = JSON.parse(await fetchPublicText(`https://publish.twitter.com/oembed?${params}`, options));
    const html = typeof data?.html === 'string' ? data.html : '';
    const body = html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1];
    const text = clip(stripHtml(body || html), options?.max ?? 3000);
    if (!text) throw new Error('X oEmbed 没有返回帖文');
    const authorName = typeof data.author_name === 'string' ? data.author_name.trim().replace(/^@/, '') : '';
    const screenName = authorName.toLowerCase() === handle.toLowerCase() ? authorName : handle;
    return {
      title: clip(text, 100), text, author: `X：@${screenName}`,
      publishedAt: null, url, kind: 'x',
    };
  }
}
