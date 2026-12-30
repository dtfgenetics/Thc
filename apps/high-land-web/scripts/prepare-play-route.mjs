// Both the familiar root (including old room invitations) and the advertised
// play URL use the same built game and assets. Only the small HTML is copied.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function preparePlayRoute(dist) {
  const html = readFileSync(resolve(dist, 'index.html'), 'utf8');
  const bundle = html.match(/<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["'](\/games\/high-land\/assets\/[^"']+\.js)["'])[^>]*>/i)?.[1];
  if (!bundle || !/<div\b[^>]*\bid=["']root["']/i.test(html) ||
      !html.includes('href="/games/high-land/play/"')) {
    throw new Error('High Land build is missing its mount, compiled bundle, or direct play link');
  }
  readFileSync(resolve(dist, bundle.slice('/games/high-land/'.length)));
  const play = resolve(dist, 'play/index.html');
  mkdirSync(dirname(play), { recursive: true });
  writeFileSync(play, html);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  preparePlayRoute(fileURLToPath(new URL('../dist/', import.meta.url)));
}
