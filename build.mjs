// 依存なしのビルドスクリプト: src/ を dist/ にコピーし、簡易ミニファイする
import { cp, rm, readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';

const SRC = 'src';
const OUT = 'dist';

const minify = {
  '.css': (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>])\s*/g, '$1').trim(),
  '.html': (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim(),
};

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

for (const name of await readdir(SRC)) {
  const from = join(SRC, name);
  const to = join(OUT, name);
  const fn = minify[extname(name)];
  if (fn) await writeFile(to, fn(await readFile(from, 'utf8')));
  else await cp(from, to, { recursive: true });
}
await writeFile(join(OUT, '.nojekyll'), '');
console.log(`built -> ${OUT}/`);
