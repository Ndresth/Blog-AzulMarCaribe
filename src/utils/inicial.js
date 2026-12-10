// Datos que la Edge Function incluye en el HTML (portada y noticias) para pintar
// sin esperar a Firestore. Después se consulta Firestore en segundo plano para
// tener los datos al día (likes, noticias nuevas).
export const homeInicial = () => {
  const d = typeof window !== 'undefined' ? window.__HOME_INICIAL__ : null;
  return Array.isArray(d?.posts) && d.posts.length ? d.posts : null;
};

export const postInicial = (id) => {
  const p = typeof window !== 'undefined' ? window.__POST_INICIAL__ : null;
  return p && p.id === id ? p : null;
};
