// Lectura pública de Firestore vía REST (sin SDK) para las Edge Functions
export const PROJECT_ID = "blog-cultural-app";
export const SITE_URL = "https://blog-azulmarcaribe.netlify.app";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export const escapeXml = (str) =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const toPlainText = (html) =>
  String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    // Marcas de WhatsApp (*negrita*, _cursiva_) y caracteres invisibles
    .replace(/\*/g, "")
    .replace(/(^|[\s"“«(¿¡•])_+/g, "$1")
    .replace(/_+(?=$|[\s.,;:!?"”»)…])/g, "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s•·\-–—]+/, "")
    .trim();

// Convierte los valores tipados de Firestore REST ({stringValue}, {integerValue}...) a JS
const valor = (v) => {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return Date.parse(v.timestampValue);
  if ("booleanValue" in v) return v.booleanValue;
  return undefined;
};

export const docToPost = (d) => {
  const out = { id: d.name.split("/").pop() };
  for (const [k, v] of Object.entries(d.fields || {})) out[k] = valor(v);
  return out;
};

// Guarda las respuestas de Firestore 60 s en la Cache API de Netlify (compartida por
// región), para que las visitas siguientes no esperen a Firestore. Fuera de Netlify
// (pruebas locales) no existe `caches` y se consulta directamente.
const TTL_FIRESTORE = 60;
// `claveCache` permite cachear consultas POST (runQuery) con una clave GET sintética
async function fetchCacheado(url, init, claveCache) {
  if (typeof caches === "undefined") return fetch(url, init);
  try {
    const cache = await caches.open("firestore");
    const req = new Request(claveCache || url);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(url, init);
    if (res.ok) {
      const copia = new Response(await res.clone().arrayBuffer(), {
        status: 200,
        headers: { "content-type": "application/json", "cache-control": `public, s-maxage=${TTL_FIRESTORE}` },
      });
      cache.put(req, copia).catch(() => {});
    }
    return res;
  } catch {
    return fetch(url, init);
  }
}

export async function getPost(id) {
  const res = await fetchCacheado(`${BASE}/posts/${id}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data?.fields ? docToPost(data) : null;
}

// Lista noticias ordenadas por fecha (más recientes primero)
export async function listPosts({ max = 500, fields = ["titulo", "fecha"] } = {}) {
  const posts = [];
  let pageToken = "";
  while (posts.length < max) {
    const params = new URLSearchParams({ pageSize: String(Math.min(300, max - posts.length)), orderBy: "fecha desc" });
    fields.forEach((f) => params.append("mask.fieldPaths", f));
    if (pageToken) params.set("pageToken", pageToken);
    const res = await fetchCacheado(`${BASE}/posts?${params}`);
    if (!res.ok) throw new Error(`Firestore ${res.status}`);
    const data = await res.json();
    (data.documents || []).forEach((d) => posts.push(docToPost(d)));
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return posts;
}

// Últimas noticias de una sección (requiere el índice categoria + fecha, el mismo que usa la web)
export async function listPostsCategoria(categoria, { max = 10, fields = ["titulo", "fecha"] } = {}) {
  const body = JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: "posts" }],
      where: { fieldFilter: { field: { fieldPath: "categoria" }, op: "EQUAL", value: { stringValue: categoria } } },
      orderBy: [{ field: { fieldPath: "fecha" }, direction: "DESCENDING" }],
      limit: max,
      select: { fields: fields.map((f) => ({ fieldPath: f })) },
    },
  });
  const clave = `https://cache.local/categoria?c=${encodeURIComponent(categoria)}&n=${max}&f=${fields.join(",")}`;
  const res = await fetchCacheado(`${BASE}:runQuery`, { method: "POST", headers: { "content-type": "application/json" }, body }, clave);
  if (!res.ok) throw new Error(`Firestore ${res.status}`);
  const filas = await res.json();
  return filas.filter((f) => f.document).map((f) => docToPost(f.document));
}

// ---------- Utilidades para inyectar datos y precargar la foto principal ----------

// Mismas URLs que genera el cliente (src/utils/img.js) para que la precarga se reutilice
const REMOTA = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/blog-cultural-app\.firebasestorage\.app\/o\//;
const imgCdn = (url, w) => `/.netlify/images?url=${encodeURIComponent(url)}&w=${w}&q=75`;

export const preloadImagen = (url, sizes) => {
  if (!REMOTA.test(url || "")) return "";
  const srcset = [640, 960, 1280, 1600].map((w) => `${imgCdn(url, w)} ${w}w`).join(", ");
  return `<link rel="preload" as="image" fetchpriority="high" href="${escapeXml(imgCdn(url, 1200))}" imagesrcset="${escapeXml(srcset)}" imagesizes="${escapeXml(sizes)}" />`;
};

// JSON seguro dentro de <script>: evita que "</script>" o "<!--" cierren la etiqueta
export const safeJson = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");

// Campos que necesita el cliente para pintar sin consultar Firestore
export const CAMPOS_POST = ["titulo", "categoria", "contenido", "imagen", "autor", "fecha", "likes", "videoUrl"];
export const paraCliente = (p) => {
  const out = { id: p.id };
  CAMPOS_POST.forEach((k) => { if (p[k] !== undefined) out[k] = p[k]; });
  return out;
};

// Navegador: siempre revalida. CDN de Netlify: 60 s en caché y luego sirve la copia
// anterior mientras se actualiza en segundo plano (stale-while-revalidate).
// La caché del CDN es por servidor; la de Firestore (arriba) es por región.
export const cabecerasHtml = (headers) => {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.delete("content-length");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set("netlify-cdn-cache-control", "public, s-maxage=60, stale-while-revalidate=600");
  return headers;
};
