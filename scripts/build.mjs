import { copyFileSync, readFileSync, mkdirSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8');
const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), m => m[1]));
for (const [,anchor] of html.matchAll(/href="#([^"]+)"/g)) {
  if (!ids.has(anchor)) throw new Error('Missing section ' + anchor);
}
mkdirSync('public', {recursive:true});
copyFileSync('index.html','public/index.html');
