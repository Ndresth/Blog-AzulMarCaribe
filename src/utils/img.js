// Netlify Image CDN: redimensiona y convierte a WebP/AVIF las fotos de Firebase Storage
// al vuelo y las guarda en caché. Los archivos originales no se tocan.
// Solo en producción (en `npm run dev` no existe /.netlify/images).
// Solo el bucket del blog (Netlify rechaza cualquier otro, ver netlify.toml)
const REMOTA = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/blog-cultural-app\.firebasestorage\.app\/o\//;

export const puedeOptimizar = (url) => import.meta.env.PROD && REMOTA.test(url || '');

export const imgUrl = (url, ancho) =>
  puedeOptimizar(url) ? `/.netlify/images?url=${encodeURIComponent(url)}&w=${ancho}&q=75` : url;

export const imgSrcSet = (url, anchos) =>
  puedeOptimizar(url) ? anchos.map((w) => `${imgUrl(url, w)} ${w}w`).join(', ') : undefined;

// Si la versión optimizada falla, se intenta la original antes de mostrar el logo de respaldo
export const conRespaldo = (original, onErrorFinal) => (e) => {
  const img = e.currentTarget;
  if (original && img.dataset.original !== '1' && puedeOptimizar(original)) {
    img.dataset.original = '1';
    img.removeAttribute('srcset');
    img.src = original;
    return;
  }
  onErrorFinal(e);
};
