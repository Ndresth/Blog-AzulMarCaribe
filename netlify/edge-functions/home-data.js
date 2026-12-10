import { listPosts, listPostsCategoria, safeJson, preloadImagen, paraCliente, cabecerasHtml, CAMPOS_POST } from "../shared/firestore.js";

const CATEGORIAS = ["Cultural", "Entretenimiento", "Noticias"];

// Portada (y portada filtrada por sección con ?cat=): las 10 noticias más recientes
// viajan dentro del HTML y la foto destacada se precarga, así la página se pinta sin
// esperar a Firestore.
export default async (request, context) => {
  const url = new URL(request.url);
  if (url.pathname !== "/") return context.next();

  // Otros parámetros (fbclid, utm_*...) se ignoran; una sección desconocida no se toca
  const cat = url.searchParams.get("cat") || "Todas";
  if (cat !== "Todas" && !CATEGORIAS.includes(cat)) return context.next();

  try {
    const posts = cat === "Todas"
      ? await listPosts({ max: 10, fields: CAMPOS_POST })
      : await listPostsCategoria(cat, { max: 10, fields: CAMPOS_POST });
    if (!posts.length) return context.next();

    const originalResponse = await context.next();
    const page = await originalResponse.text();

    const extra = [
      preloadImagen(posts[0].imagen, "(min-width: 992px) 66vw, 100vw"),
      `<script>window.__HOME_INICIAL__=${safeJson({ cat, posts: posts.map(paraCliente), t: Date.now() })}</script>`,
    ].filter(Boolean).join("\n    ");

    const updatedPage = page.replace(/<\/head>/i, `    ${extra}\n  </head>`);
    const headers = cabecerasHtml(new Headers(originalResponse.headers));
    // La caché del CDN solo distingue por ?cat= (no por fbclid, utm_*...)
    headers.set("netlify-vary", "query=cat");
    return new Response(updatedPage, { status: originalResponse.status, headers });
  } catch (error) {
    console.log("Error home-data:", error);
  }
  return context.next();
};
