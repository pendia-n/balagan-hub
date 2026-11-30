import { readFile, writeFile, readdir } from 'node:fs/promises';

const i18n = new URL('../public/i18n/', import.meta.url);
const output = new URL('../dist/client/locale.js', import.meta.url);
const entries = await Promise.all(
 (await readdir(i18n)).filter(name => name.endsWith('.json') && name !== 'en.json').sort().map(async name => [
  name.slice(0,-5),
  JSON.parse(await readFile(new URL(name,i18n),'utf8'))
 ])
);
const source = await readFile(output,'utf8');
const marker = 'const embedded = null;';
if (!source.includes(marker)) throw new Error('Shared language catalog insertion point is missing.');
await writeFile(output,source.replace(marker,() => 'const embedded = ' + JSON.stringify(Object.fromEntries(entries)) + ';'));
