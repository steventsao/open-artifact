/**
 * Link previews: a chat app or social site that unfurls an address reads its `<title>` and Open Graph / Twitter card
 * tags. A preview follows the artifact's access, as the page behind the address does: the Shell (`/a/<id>`) names an
 * artifact only to whoever may open it, so a crawler (anonymous) gets a preview of a public artifact and nothing of a
 * restricted or link-only one; a share link (`/s/<token>`) that works names its artifact to whoever holds the link,
 * as its join page always has, and one that does not work names nothing.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { previewDescription, withLinkPreview } from '../src/core/app/link-preview.ts';
import type { UserRecord } from '../src/core/types.ts';
import { makeApp, type TestApp } from './app-fixture.ts';

/** The `content` of `<meta property|name="key">`, or null. */
function metaContent(html: string, key: string): string | null {
  const tag = html.match(new RegExp(`<meta\\s+(?:property|name)="${key.replace(/[.:]/g, '\\$&')}"\\s+content="([^"]*)"\\s*/?>`));
  return tag ? tag[1]! : null;
}

describe('Shell link previews', () => {
  let app: TestApp;
  let ada: { user: UserRecord; cookie: string };

  before(async () => {
    app = await makeApp();
    ada = await app.person('Ada');
  });
  after(() => app.close());

  it('a public artifact opened anonymously names itself in <title>, og: and twitter: tags', async () => {
    const pub = await app.artifact(ada.user, { type: 'whiteboard', title: 'Stir the Pot', generalAccess: 'public' });
    const response = await app.fetch(`/a/${pub.id}`, { headers: { accept: 'text/html' } });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<title>Stir the Pot<\/title>/);
    assert.equal(metaContent(html, 'og:title'), 'Stir the Pot');
    assert.equal(metaContent(html, 'og:type'), 'website');
    assert.equal(metaContent(html, 'og:site_name'), 'Open Artifact');
    assert.equal(metaContent(html, 'og:url'), `${app.config.appOrigin}/a/${pub.id}`);
    assert.equal(metaContent(html, 'og:description'), 'Whiteboard · shared on Open Artifact');
    assert.equal(metaContent(html, 'description'), 'Whiteboard · shared on Open Artifact');
    assert.equal(metaContent(html, 'twitter:card'), 'summary');
  });

  it('escapes the title wherever it goes', async () => {
    const title = `Tom & "Jerry" </title><script>alert(1)</script>`;
    const pub = await app.artifact(ada.user, { type: 'docs', title, generalAccess: 'public' });
    const html = await (await app.fetch(`/a/${pub.id}`, { headers: { accept: 'text/html' } })).text();
    assert.ok(!html.includes('<script>alert(1)</script>'), 'the title is never markup');
    assert.match(html, /<title>Tom &amp; &quot;Jerry&quot; &lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/title>/);
    assert.equal(metaContent(html, 'og:title'), 'Tom &amp; &quot;Jerry&quot; &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('a restricted artifact shows a crawler nothing of itself', async () => {
    const secret = await app.artifact(ada.user, { type: 'docs', title: 'Board minutes', generalAccess: 'restricted' });
    const response = await app.fetch(`/a/${secret.id}`, { headers: { accept: 'text/html' } });
    assert.equal(response.status, 303);
    const html = await response.text();
    assert.ok(!html.includes('Board minutes'));
    assert.equal(metaContent(html, 'og:title'), null);
  });

  it('its owner sees the same preview tags (the page is one page for everyone who may open it)', async () => {
    const own = await app.artifact(ada.user, { type: 'design', title: 'Landing page', generalAccess: 'restricted' });
    const html = await (await app.fetch(`/a/${own.id}`, { cookie: ada.cookie, headers: { accept: 'text/html' } })).text();
    assert.match(html, /<title>Landing page<\/title>/);
    assert.equal(metaContent(html, 'og:description'), 'Design · shared on Open Artifact');
  });

  it('a type this host does not know is described by its id', async () => {
    const odd = await app.artifact(ada.user, { type: 'page', title: 'Lunch poll', generalAccess: 'public' });
    const html = await (await app.fetch(`/a/${odd.id}`, { headers: { accept: 'text/html' } })).text();
    assert.equal(metaContent(html, 'og:description'), 'page · shared on Open Artifact');
  });
});

describe('link previews follow link permissions', () => {
  let app: TestApp;
  let ada: { user: UserRecord; cookie: string };

  before(async () => {
    app = await makeApp();
    ada = await app.person('Ada');
  });
  after(() => app.close());

  it("an 'anyone with the link' artifact's own address shows a crawler nothing of it", async () => {
    const linked = await app.artifact(ada.user, { type: 'whiteboard', title: 'Offsite plan', generalAccess: 'link' });
    await app.catalog.createLink(linked.id, 'viewer', { enabled: true });
    const response = await app.fetch(`/a/${linked.id}`, { headers: { accept: 'text/html' } });
    assert.equal(response.status, 303);
    const html = await response.text();
    assert.ok(!html.includes('Offsite plan'));
    assert.equal(metaContent(html, 'og:title'), null);
  });

  it('a working share link previews its artifact, at the share address (the one a crawler can open again)', async () => {
    const linked = await app.artifact(ada.user, { type: 'whiteboard', title: 'Offsite plan', generalAccess: 'link' });
    const { token } = await app.catalog.createLink(linked.id, 'viewer', { enabled: true });
    const response = await app.fetch(`/s/${token}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<title>Offsite plan<\/title>/);
    assert.equal(metaContent(html, 'og:title'), 'Offsite plan');
    assert.equal(metaContent(html, 'og:description'), 'Whiteboard · shared on Open Artifact');
    assert.equal(metaContent(html, 'og:url'), `${app.config.appOrigin}/s/${token}`);
    assert.equal(metaContent(html, 'twitter:card'), 'summary');
  });

  it('a share link that is off previews nothing', async () => {
    const linked = await app.artifact(ada.user, { type: 'whiteboard', title: 'Offsite plan', generalAccess: 'link' });
    const { token } = await app.catalog.createLink(linked.id, 'viewer', { enabled: false });
    const html = await (await app.fetch(`/s/${token}`)).text();
    assert.ok(!html.includes('Offsite plan'));
    assert.equal(metaContent(html, 'og:title'), null);
  });

  it('a share link of an artifact made restricted again previews nothing', async () => {
    const was = await app.artifact(ada.user, { type: 'whiteboard', title: 'Offsite plan', generalAccess: 'restricted' });
    const { token } = await app.catalog.createLink(was.id, 'viewer', { enabled: true });
    const html = await (await app.fetch(`/s/${token}`)).text();
    assert.ok(!html.includes('Offsite plan'));
    assert.equal(metaContent(html, 'og:title'), null);
  });
});

describe('withLinkPreview', () => {
  const preview = { title: 'Ramen Night', description: 'Slides · shared on Open Artifact', url: 'https://oa.example/a/art_x' };

  it("replaces the built Shell's placeholder <title> rather than adding a second one", () => {
    const built = '<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>Artifact</title><script>1</script></head><body></body></html>';
    const html = withLinkPreview(built, preview);
    assert.equal(html.match(/<title>/g)?.length, 1);
    assert.match(html, /<title>Ramen Night<\/title>/);
    assert.equal(metaContent(html, 'og:title'), 'Ramen Night');
  });

  it('puts the tags in <head>, before any script, and leaves the scripts as they were', () => {
    const built = '<!doctype html><html><head><script>window.x=1;</script></head><body><script>2</script></body></html>';
    const html = withLinkPreview(built, preview);
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    assert.ok(head.includes('og:title'), 'the tags are in <head>');
    assert.ok(head.indexOf('og:title') < head.indexOf('<script>'), 'crawlers that stop early still see the tags');
    assert.ok(html.includes('<script>window.x=1;</script>') && html.includes('<script>2</script>'));
  });
});

describe('previewDescription', () => {
  it("names the type by its short title, without the installed type's explanation in brackets", () => {
    assert.equal(previewDescription('Slides (presentation deck)'), 'Slides · shared on Open Artifact');
    assert.equal(previewDescription('Page (free HTML pages)'), 'Page · shared on Open Artifact');
    assert.equal(previewDescription('Design System'), 'Design System · shared on Open Artifact');
  });
});
