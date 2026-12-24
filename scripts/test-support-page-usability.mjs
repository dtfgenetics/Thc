import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const about = await readFile('site/wordpress/pages/about.html', 'utf8');
const fallback = await readFile('site/wordpress/pages/gallery.html', 'utf8');
const links = html => Array.from(html.matchAll(/<a\b[^>]*href="([^"]+)"/g), m => m[1]);
const aboutRoutes = ['/seeds/', '/learn/', '/tools/', '/games/', '/gallery/', '/community/'];
assert.deepEqual(links(about).sort(), aboutRoutes.sort(), 'Every About destination appears exactly once');
assert.equal((about.match(/<details>/g) || []).length, 5);
assert.equal((about.match(/<summary>/g) || []).length, 5);
assert.ok(!/<details\b[^>]*\bopen\b/.test(about));
for (const route of aboutRoutes) assert.ok(!new RegExp('<details[^>]*>(?:(?!</details>)[\\s\\S])*href="' + route + '"').test(about), 'Primary route hidden: ' + route);
assert.ok(about.includes('data-dtf-layout="about-visual-v2"'));
assert.ok(about.includes('One brand. Four core experiences.'));
assert.deepEqual(links(fallback).sort(), ['/seeds/', '/learn/', '/games/', '/tools/', '/community/'].sort());

const empty = process.argv.includes('--empty');
const fixtureDir = process.env.SUPPORT_FIXTURE_DIR;
const backup = await mkdtemp(join(tmpdir(), 'gallery-ux-'));
Object.assign(process.env, {
  WP_SITE_URL: 'https://fixture.invalid',
  WP_API_USERNAME: 'fixture',
  WP_API_PASSWORD: 'fixture',
  BACKUP_ROOT: backup,
  APPLY_GALLERY_VISUAL_V3: 'true'
});
let page = { id: 1, title: {raw:'Gallery'}, content: {raw:'old'}, status:'publish' };
let writes = 0;
const media = [
  {id:1, slug:'dtf-approved-visual-example', source_url:'https://fixture.invalid/approved.png', title:{raw:'Reviewed diagram'}, alt_text:'Reviewed diagram'},
  {id:2, slug:'dtf-approved-visual-duplicate', source_url:'https://fixture.invalid/approved.png', title:{raw:'Reviewed diagram'}},
  {id:3, slug:'dtf-edu-unapproved', source_url:'https://fixture.invalid/unapproved.png', title:{raw:'Unapproved diagram'}}
];
// Intercept every request; the publisher has no network access in this test.
globalThis.fetch = async (url, options = {}) => {
  const u = new URL(url);
  assert.equal(u.origin, 'https://fixture.invalid');
  if (u.pathname === '/wp-json/wp/v2/pages' && options.method !== 'POST') return Response.json([page]);
  if (u.pathname === '/wp-json/wp/v2/media') return Response.json(empty ? media.slice(2) : media);
  if (u.pathname === '/wp-json/wp/v2/pages/1' && options.method === 'POST') {
    const data = JSON.parse(options.body);
    page = {...page, ...data, content:{raw:data.content}};
    writes++;
    return Response.json(page);
  }
  if (u.pathname === '/wp-json/wp/v2/pages/1') return Response.json(page);
  throw Error('Unexpected fixture request: ' + url);
};
try {
  await import('./finalize-wordpress-gallery-visual-v3.mjs');
  const html = page.content.raw;
  assert.equal(writes, 1);
  assert.equal((html.match(/<img\b/g) || []).length, empty ? 4 : 5, 'No duplicated hero images');
  assert.ok(!html.includes('unapproved.png'));
  assert.ok(!html.includes('<div class="genetics-mosaic"'));
  assert.ok(html.includes('data-dtf-gallery-media-policy="approved-only"'));
  for (const target of ['dtf-genetics-gallery','thc-visual-gallery']) {
    assert.ok(links(html).includes('#' + target));
    assert.ok(html.includes('id="' + target + '"'));
  }
  for (const route of ['/seeds/','/learn/','/growlens/','/games/','/learn/infographics/']) assert.ok(links(html).includes(route));
  if (empty) {
    assert.ok(html.includes('Explore plant science in the learning library.'));
    assert.ok(!html.includes('<details class="gallery-details">'));
  } else {
    assert.ok(html.includes('<details class="gallery-details"><summary>View 1 approved visual</summary>'));
    assert.equal((html.match(/<img[^>]+approved\.png/g)||[]).length,1);
  }
  if (fixtureDir) await writeFile(join(fixtureDir, empty ? 'gallery-empty.html' : 'gallery.html'), html);
  console.log('Support-page usability contract passed (' + (empty?'empty':'approved') + ' gallery)');
} finally {
  await rm(backup, {recursive:true,force:true});
}
