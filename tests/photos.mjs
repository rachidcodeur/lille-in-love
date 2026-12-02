// Vérifie de vrais fichiers et le JPEG qui sera envoyé au stockage.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

const output = mkdtempSync(join(tmpdir(), 'lil-photos-'));
try {
  execFileSync('node_modules/.bin/tsc', [
    'src/lib/prepare-photo.ts', 'src/lib/photo-timeout.ts', '--outDir', output, '--target', 'ES2022',
    '--module', 'commonjs', '--moduleResolution', 'node', '--esModuleInterop', '--skipLibCheck',
  ], { stdio: 'inherit' });
  writeFileSync(join(output, 'package.json'), '{"type":"commonjs"}');
  symlinkSync(join(process.cwd(), 'node_modules'), join(output, 'node_modules'));
  const require = createRequire(import.meta.url);
  const { photoTimeout } = require(join(output, 'photo-timeout.js'));
  assert.equal(await photoTimeout(Promise.resolve('ok'), 50, 'TIMEOUT'), 'ok');
  await assert.rejects(photoTimeout(new Promise(() => {}), 10, 'TIMEOUT'), /TIMEOUT/);
  console.log('OK préparation bloquée bornée dans le temps');
  const { preparePhoto } = require(join(output, 'prepare-photo.js'));
  const { PHOTO_STORAGE_MAX_BYTES } = require(join(output, 'photo-limits.js'));
  for (const format of ['jpeg', 'png', 'webp', 'avif', 'gif', 'tiff']) {
    const input = await sharp({ create: { width: 2400, height: 1200, channels: 4,
      background: { r: 220, g: 140, b: 80, alpha: 0.5 } } }).toFormat(format).toBuffer();
    const result = await preparePhoto(input);
    const meta = await sharp(result.bytes).metadata();
    assert.equal(result.mimeType, 'image/jpeg');
    assert.equal(meta.format, 'jpeg');
    assert.equal(meta.width, 2000);
    assert.equal(meta.height, 1000);
    assert(result.bytes.length <= PHOTO_STORAGE_MAX_BYTES);
    console.log(`OK ${format} → JPEG compatible avec le stockage`);
  }
  if (process.env.PHOTO_HEIC_FIXTURE) {
    const heic = readFileSync(process.env.PHOTO_HEIC_FIXTURE);
    for (const bytes of [heic, Buffer.concat([heic, Buffer.alloc(9 * 1024 * 1024)])]) {
      const result = await preparePhoto(bytes);
      assert.equal(result.mimeType, 'image/jpeg');
      assert(result.bytes.length < PHOTO_STORAGE_MAX_BYTES);
    }
    console.log('OK HEIC réel, y compris un conteneur dépassant 8 Mo');
  }
  const large = await sharp(randomBytes(2000 * 2000 * 3), {
    raw: { width: 2000, height: 2000, channels: 3 },
  }).png({ compressionLevel: 0 }).toBuffer();
  assert(large.length > 8 * 1024 * 1024);
  assert((await preparePhoto(large)).bytes.length < PHOTO_STORAGE_MAX_BYTES);
  console.log('OK photo de plus de 8 Mo compressée');
  const rotated = await sharp({ create: { width: 120, height: 80, channels: 3,
    background: 'white' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const meta = await sharp((await preparePhoto(rotated)).bytes).metadata();
  assert.equal(meta.width, 80);
  assert.equal(meta.height, 120);
  assert.equal(meta.exif, undefined);
  await assert.rejects(() => preparePhoto(Buffer.from('ceci est un faux fichier image')));
  await assert.rejects(() => preparePhoto(Buffer.concat([Buffer.from([255,216,255]), Buffer.alloc(30)])));
  console.log('OK orientation, retrait EXIF et rejet des images corrompues');
} finally {
  rmSync(output, { recursive: true, force: true });
}
