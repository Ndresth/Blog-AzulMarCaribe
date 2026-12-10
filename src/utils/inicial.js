// Datos que la Edge Function incluye en el HTML (portada y noticias) para pintar
// sin esperar a Firestore. Después se consulta Firestore en segundo plano para
// tener los datos al día (likes, noticias nuevas).
// `cat`: 'Todas' o el nombre de la sección; solo se usan los datos de esa misma sección
export const homeInicial = (cat = 'Todas') => {
  const d = typeof window !== 'undefined' ? window.__HOME_INICIAL__ : null;
  if ((d?.cat || 'Todas') !== cat) return null;
  return Array.isArray(d?.posts) && d.posts.length ? d.posts : null;
};

export const postInicial = (id) => {
  const p = typeof window !== 'undefined' ? window.__POST_INICIAL__ : null;
  return p && p.id === id ? p : null;
};
