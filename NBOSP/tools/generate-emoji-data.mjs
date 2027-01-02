// Rewrites the emoji table in nova-ui.js from unicode-emoji-json. It is inlined
// because sandboxed guests load the kit as a single module.
import { readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../js/libraries/os.nova-ui/nova-ui.js', import.meta.url);
const groups = JSON.parse(readFileSync(new URL('../node_modules/unicode-emoji-json/data-by-group.json', import.meta.url), 'utf8'));
const rows = groups.map(group =>
  `    ${JSON.stringify(group.name)}: ${JSON.stringify(group.emojis.map(item => `${item.emoji} ${item.name}`).join('|'))},`);

const source = readFileSync(target, 'utf8');
const table = /(\/\/ emoji-data:start\n)[\s\S]*?([ \t]*\/\/ emoji-data:end)/;
if (!table.test(source)) throw new Error('emoji-data markers not found in nova-ui.js');
writeFileSync(target, source.replace(table, (_, start, end) => `${start}${rows.join('\n')}\n${end}`));
