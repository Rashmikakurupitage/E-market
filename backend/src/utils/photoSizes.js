// Smaller copies of product photos for slow mobile data.
// A product card only needs a ~480px picture, but sellers upload up to ~1280px. With ?w=240|480|800 the
// photo route sends a resized copy (WebP when the browser accepts it, otherwise JPEG).
// Uses the optional "sharp" package: if it is not installed on the server, the original photo is sent instead.
let sharp = null;
try {
  // eslint-disable-next-line global-require
  sharp = require('sharp');
  sharp.cache(false);
} catch {
  sharp = null;
}

const WIDTHS = [240, 480, 800];
const MAX_CACHED_BYTES = 24 * 1024 * 1024;
const cache = new Map(); // key -> { buffer, type }; oldest first
let cachedBytes = 0;

function pickWidth(value) {
  const asked = Number.parseInt(value, 10);
  if (!Number.isFinite(asked) || asked <= 0) return null;
  return WIDTHS.find((width) => width >= asked) || null;
}

function remember(key, entry) {
  cache.set(key, entry);
  cachedBytes += entry.buffer.length;
  for (const [oldKey, old] of cache) {
    if (cachedBytes <= MAX_CACHED_BYTES) break;
    cache.delete(oldKey);
    cachedBytes -= old.buffer.length;
  }
}

// Returns { buffer, type } for the resized photo, or null to send the original
async function resizedPhoto(id, original, widthParam, acceptHeader) {
  const width = pickWidth(widthParam);
  if (!sharp || !width) return null;
  const webp = /image\/webp/.test(String(acceptHeader || ''));
  const key = `${id}:${width}:${webp ? 'webp' : 'jpeg'}`;
  const hit = cache.get(key);
  if (hit) {
    // Move to the end so often-viewed photos stay in memory
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  try {
    const pipeline = sharp(original, { failOn: 'none' }).rotate().resize({ width, height: width, fit: 'inside', withoutEnlargement: true });
    const buffer = webp ? await pipeline.webp({ quality: 72 }).toBuffer() : await pipeline.jpeg({ quality: 74, progressive: true, mozjpeg: true }).toBuffer();
    // Never send a "smaller" copy that is actually bigger than the original
    if (buffer.length >= original.length) return null;
    const entry = { buffer, type: webp ? 'image/webp' : 'image/jpeg' };
    remember(key, entry);
    return entry;
  } catch (error) {
    console.error('PHOTO_RESIZE_ERROR:', error.message);
    return null;
  }
}

module.exports = { resizedPhoto, photoResizeAvailable: () => Boolean(sharp) };
