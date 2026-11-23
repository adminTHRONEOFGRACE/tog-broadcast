// Writes docs/BROADCAST-GUIDE.md from packages/control/guide.ts (the same text as the Guide app).
// Run: bun scripts/guide.ts      (the PDF is made from the Guide app: see README)
import { writeFileSync } from 'node:fs';
import { GUIDE, TAGS, type Tag } from '../packages/control/guide';

const out: string[] = [];
out.push('# Broadcast OS guide');
out.push('');
out.push('For every member of the RCCG Throne of Grace Media team. Each part is tagged with who it is for.');
out.push('The same guide is in Broadcast OS itself (the Guide button), where you can pick a tag to see just your part.');
out.push('');
out.push('| Tag | For |');
out.push('|---|---|');
for (const [k, t] of Object.entries(TAGS)) out.push(`| **${t.label}** | ${t.who} |`);
out.push('');
out.push('## Contents');
out.push('');
for (const s of GUIDE) out.push(`- [${s.title}](#${s.id}) · ${s.tags.map((t) => TAGS[t as Tag].label).join(', ')}`);
out.push('');
for (const s of GUIDE) {
  out.push(`<a id="${s.id}"></a>`);
  out.push(`## ${s.title}`);
  out.push('');
  out.push(`*For: ${s.tags.map((t) => TAGS[t].label).join(' · ')}*`);
  out.push('');
  let table = false;
  for (const line of s.body) {
    if (line.startsWith('| ')) {
      const cells = line.slice(2).split(' | ');
      out.push('| ' + cells.join(' | ') + ' |');
      if (!table) out.push('|' + cells.map(() => '---').join('|') + '|');
      table = true;
      continue;
    }
    if (table) { out.push(''); table = false; }
    out.push(line);
    if (!line.startsWith('- ') && !/^\d+\. /.test(line)) out.push('');
  }
  if (table) out.push('');
  out.push('');
}
writeFileSync('docs/BROADCAST-GUIDE.md', out.join('\n').replace(/\n{3,}/g, '\n\n'));
console.log('docs/BROADCAST-GUIDE.md written:', GUIDE.length, 'sections');
