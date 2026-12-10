// Product photos come from the API at /api/products/images/<id>. The server can send a smaller copy
// (?w=240, 480 or 800; WebP where the browser takes it), which loads much faster on mobile data.
// Other pictures (built-in images, sample products, photos being edited) are returned unchanged.
const API_PHOTO = /\/api\/products\/images\/[0-9a-f-]{36}$/i;

export function photoSize(src, width) {
  if (typeof src !== 'string' || !API_PHOTO.test(src)) return src;
  return `${src}?w=${width}`;
}
