// Bakes the BlendSwap scenes listed in scripts/models.json into src/assets/models/*.tmesh with Blender.
//
//   npm run models            (Blender path: $BLENDER, else the portable install under %LOCALAPPDATA%)
//
// Downloads go in blendswap/ (zips are unpacked into blendswap/.extract/<asset id>/). The app picks up
// every .tmesh plus src/assets/models/models.json (credits and roles) at build time.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const blender =
  process.env.BLENDER ?? join(process.env.LOCALAPPDATA ?? '', 'Programs/Blender/blender-5.2.3-windows-x64/blender.exe');
const drop = join(root, 'blendswap');
const extract = join(drop, '.extract');
const outDir = join(root, 'src/assets/models');
const manifest = JSON.parse(readFileSync(join(root, 'scripts/models.json'), 'utf8'));
const only = process.argv.slice(2);

if (!existsSync(blender)) throw new Error(`Blender not found at ${blender} (set BLENDER)`);
mkdirSync(outDir, { recursive: true });

// Unpack any zips that haven't been unpacked yet (file names start with the BlendSwap asset id).
for (const file of readdirSync(drop)) {
  const id = file.split('-')[0];
  if (!file.endsWith('.zip') || existsSync(join(extract, id))) continue;
  mkdirSync(join(extract, id), { recursive: true });
  const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'bsdtar';
  execFileSync(tar, ['-xf', join(drop, file), '-C', join(extract, id)]);
}

const done = [];
for (const m of manifest) {
  if (only.length && !only.includes(m.slug)) continue;
  const blend = join(extract, m.blend);
  if (!existsSync(blend)) {
    console.warn(`skip ${m.slug}: ${m.blend} not found`);
    continue;
  }
  const out = join(outDir, `${m.slug}.tmesh`);
  const r = spawnSync(blender, ['--background', '--factory-startup', '--python', join(root, 'scripts/blend_to_tmesh.py'), '--', blend, out, JSON.stringify(m.options ?? {})], {
    cwd: join(blend, '..'),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const ok = /TMESH_OK (.*)/.exec(r.stdout ?? '');
  if (!ok) {
    console.error(`FAILED ${m.slug}\n${(r.stdout ?? '').slice(-1500)}\n${(r.stderr ?? '').slice(-1500)}`);
    continue;
  }
  console.log(`${m.slug.padEnd(22)} ${ok[1]}`);
  done.push(m.slug);
}

// Credits and roles for the app (every model in the manifest that has a baked mesh).
const baked = manifest
  .filter((m) => existsSync(join(outDir, `${m.slug}.tmesh`)))
  .map(({ slug, title, author, licence, url, role }) => ({ slug, title, author, licence, url, role }));
writeFileSync(join(outDir, 'models.json'), `${JSON.stringify(baked, null, 2)}\n`);
console.log(`baked ${done.length} now; ${baked.length} models available`);
