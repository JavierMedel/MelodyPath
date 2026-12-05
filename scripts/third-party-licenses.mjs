/**
 * Writes public/third-party-licenses.txt: the licence texts of everything
 * MelodyPath redistributes in its bundle (code from node_modules, plus the
 * Bravura and Academico fonts that VexFlow embeds). Run: npm run licenses
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const packages = ['vexflow', 'react', 'react-dom', 'scheduler'];
const fonts = [
  { name: 'Bravura music font (embedded in VexFlow)', file: 'licenses/Bravura-LICENSE.txt' },
  { name: 'Academico text font (embedded in VexFlow)', file: 'licenses/Academico-LICENSE.txt' },
];

const rule = '='.repeat(72);
const parts = [
  'MelodyPath – third-party licences',
  '',
  'MelodyPath includes the following software and fonts. Their licences are',
  'reproduced below. The music arrangements, sounds and icons were made for',
  'MelodyPath; see the Credits screen in the app for music sources.',
];

for (const name of packages) {
  const pkg = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));
  const text = readFileSync(join(root, 'node_modules', name, 'LICENSE'), 'utf8').trim();
  parts.push('', rule, `${name} ${pkg.version} – ${pkg.license}`, rule, '', text);
}

for (const font of fonts) {
  const text = readFileSync(join(root, font.file), 'utf8').trim();
  parts.push('', rule, font.name, rule, '', text);
}

const out = join(root, 'public', 'third-party-licenses.txt');
writeFileSync(out, `${parts.join('\n')}\n`, 'utf8');
console.log(`Wrote ${out}`);
