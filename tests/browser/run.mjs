/*
 * Menjalankan semua tes browser satu per satu dan menampilkan ringkasan.
 *   node tests/browser/run.mjs             semua
 *   node tests/browser/run.mjs rooms fit   hanya yang namanya disebut
 * Keluar dengan kode 1 kalau ada tes gagal atau berhenti dengan galat.
 * Perlu Node 22 ke atas dan Chrome atau Edge (atur CHROME_PATH kalau tidak ketemu).
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const want = process.argv.slice(2).map((s) => s.replace(/\.mjs$/, ''));
const files = readdirSync(HERE).filter((f) => f.endsWith('.mjs') && !['lib.mjs', 'run.mjs'].includes(f)).sort()
  .filter((f) => !want.length || want.includes(f.replace(/\.mjs$/, '')));
if (!files.length) { console.log('Tidak ada tes yang cocok.'); process.exit(1); }

function run(file) {
  return new Promise((res) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, [path.join(HERE, file)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('exit', (code) => {
      const m = /(\d+) lulus, (\d+) gagal/.exec(out);
      res({ file, code, out, pass: m ? +m[1] : 0, fail: m ? +m[2] : 0, parsed: !!m, secs: Math.round((Date.now() - t0) / 1000) });
    });
  });
}

let bad = 0, total = 0;
console.log('tes'.padEnd(18) + 'lulus'.padStart(7) + 'gagal'.padStart(7) + 'detik'.padStart(7));
for (const f of files) {
  const r = await run(f);
  total += r.pass;
  const failed = r.fail > 0 || r.code !== 0 || !r.parsed;
  if (failed) {
    bad++;
    console.log(r.file.replace(/\.mjs$/, '').padEnd(18) + String(r.pass).padStart(7) + String(r.fail).padStart(7) + String(r.secs).padStart(7) + '   <-- GAGAL');
    console.log(r.out.split('\n').filter((l) => /FAIL|ERROR|error/i.test(l)).slice(0, 12).map((l) => '    ' + l.slice(0, 200)).join('\n'));
  } else {
    console.log(r.file.replace(/\.mjs$/, '').padEnd(18) + String(r.pass).padStart(7) + String(r.fail).padStart(7) + String(r.secs).padStart(7));
  }
}
console.log('\n' + total + ' pemeriksaan lulus, ' + bad + ' berkas gagal');
process.exit(bad ? 1 : 0);
