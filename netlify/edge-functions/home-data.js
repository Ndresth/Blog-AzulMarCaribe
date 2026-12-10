import { listPosts, safeJson, preloadImagen, paraCliente, cabecerasHtml, CAMPOS_POST } from "../shared/firestore.js";

// Portada: las 10 noticias más recientes viajan dentro del HTML y la foto destacada
// se precarga, así la página se pinta sin esperar a Firestore.
export default async (request, context) => {
  const url = new URL(request.url);
  // Solo la portada sin filtros (/?cat=... la resuelve el navegador como siempre)
  if (url.pathname !== "/" || url.search) return context.next();

  try {
    const posts = await listPosts({ max: 10, fields: CAMPOS_POST });
    if (!posts.length) return context.next();

    const originalResponse = await context.next();
    const page = await originalResponse.text();

    const extra = [
      preloadImagen(posts[0].imagen, "(min-width: 992px) 66vw, 100vw"),
      `<script>window.__HOME_INICIAL__=${safeJson({ posts: posts.map(paraCliente), t: Date.now() })}</script>`,
    ].filter(Boolean).join("\n    ");

    const updatedPage = page.replace(/<\/head>/i, `    ${extra}\n  </head>`);
    return new Response(updatedPage, { status: originalResponse.status, headers: cabecerasHtml(new Headers(originalResponse.headers)) });
  } catch (error) {
    console.log("Error home-data:", error);
  }
  return context.next();
};
