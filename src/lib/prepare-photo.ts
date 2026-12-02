import sharp from 'sharp';
// Ce module CommonJS est chargé uniquement côté serveur.
const convertHeic = require('heic-convert') as (options: { buffer: Buffer; format: 'JPEG'; quality: number }) => Promise<Uint8Array>;
import { formatDe } from './format-image';
import { PHOTO_STORAGE_MAX_BYTES } from './photo-limits';

/** Normalise les images avant stockage, y compris si le navigateur n'a pas pu le faire. */
export async function preparePhoto(bytes: Uint8Array) {
  const format = formatDe(bytes);
  if (!format) throw new Error('FORMAT');
  try {
    const jpeg = await sharp(bytes, { limitInputPixels: 64_000_000, pages: 1 })
      .rotate()
      .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 86 })
      .toBuffer();
    if (jpeg.length > PHOTO_STORAGE_MAX_BYTES) throw new Error('SIZE');
    return { bytes: jpeg, extension: 'jpg', mimeType: 'image/jpeg' };
  } catch {
    if (format.mimeType === 'image/heic') {
      // Décodeur logiciel : ne dépend pas du codec HEVC installé chez l’hébergeur.
      try {
        const decoded = await convertHeic({ buffer: Buffer.from(bytes), format: 'JPEG', quality: 0.9 });
        const jpeg = await sharp(decoded, { limitInputPixels: 64_000_000 })
          .rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 86 }).toBuffer();
        if (jpeg.length > PHOTO_STORAGE_MAX_BYTES) throw new Error('SIZE');
        return { bytes: jpeg, extension: 'jpg', mimeType: 'image/jpeg' };
      } catch { throw new Error('HEIC_DECODE'); }
    }
    throw new Error('DECODE');
  }
}
