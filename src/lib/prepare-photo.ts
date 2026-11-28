import sharp from 'sharp';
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
    // Certains serveurs ne disposent pas du codec HEVC. Conserver le repli
    // HEIC existant : le back-office sait le décoder côté navigateur.
    if (format.mimeType === 'image/heic' && bytes.length <= PHOTO_STORAGE_MAX_BYTES) {
      return { bytes, ...format };
    }
    throw new Error('DECODE');
  }
}
