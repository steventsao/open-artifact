/**
 * Link previews: the `<title>` and the Open Graph and Twitter card tags a chat app or social site reads when it
 * unfurls an address. A preview names an artifact (its title, its type, an address), so it goes only on a page that
 * already names it to whoever asked: the Shell of an artifact the requester may open, and the join page of a share
 * link that works. Nothing here checks access; the routes that call it have.
 */

import { escapeHtml } from '../auth/pages.ts';

/** What a link preview says of an artifact. */
export interface LinkPreview {
  title: string;
  description: string;
  /** The address the preview is of: one its reader can open again (a crawler may fetch it). */
  url: string;
}

/** A link preview's description: the type's short title (without the explanation in brackets) and the site. */
export function previewDescription(typeTitle: string): string {
  const name = typeTitle.replace(/\s*\([^)]*\)\s*$/, '').trim() || typeTitle;
  return `${name} · shared on Open Artifact`;
}

/** The preview's `<meta>` tags (not its `<title>`), escaped. */
export function previewTags(preview: LinkPreview): string {
  const title = escapeHtml(preview.title);
  const description = escapeHtml(preview.description);
  return (
    `<meta name="description" content="${description}">` +
    `<meta property="og:type" content="website">` +
    `<meta property="og:site_name" content="Open Artifact">` +
    `<meta property="og:title" content="${title}">` +
    `<meta property="og:description" content="${description}">` +
    `<meta property="og:url" content="${escapeHtml(preview.url)}">` +
    `<meta name="twitter:card" content="summary">`
  );
}

/**
 * A built page with the preview: its title in `<title>` (in place of the page's own) and the tags, at the top of
 * `<head>` (after `<meta charset>`), ahead of the scripts, for crawlers that read only the start of a page.
 */
export function withLinkPreview(html: string, preview: LinkPreview): string {
  const tags = `<title>${escapeHtml(preview.title)}</title>${previewTags(preview)}`;
  const untitled = html.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, '');
  const charset = /<meta\s+charset\s*=[^>]*>/i;
  if (charset.test(untitled)) return untitled.replace(charset, (tag) => tag + tags);
  return untitled.replace(/<head\b[^>]*>/i, (tag) => tag + tags);
}
