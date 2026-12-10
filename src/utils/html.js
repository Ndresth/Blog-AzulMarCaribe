// DOMParser crea un documento inerte: no ejecuta scripts ni carga imágenes
// (a diferencia de asignar innerHTML a un <div>, que sí dispara onerror).
const parse = (html) => new DOMParser().parseFromString(html || '', 'text/html');

// Marcas de formato de WhatsApp que llegan al copiar y pegar: *negrita* y _cursiva_
const BORDE_IZQ = /(^|[\s"“«(¿¡•·\-–—])_+/g;
const BORDE_DER = /_+(?=$|[\s.,;:!?"”»)…\-–—])/g;
export const limpiarMarcas = (texto) =>
  (texto || '').replace(/\*/g, '').replace(BORDE_IZQ, '$1').replace(BORDE_DER, '');

// Títulos y resúmenes: sin marcas, sin viñetas al inicio y con espacios normalizados
export const limpiarTitulo = (texto) =>
  limpiarMarcas(texto)
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')   // caracteres invisibles de WhatsApp
    .replace(/\s*•\s*/g, ' • ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s•·\-–—]+/, '')
    .trim();

export const htmlToText = (html) =>
  limpiarTitulo(parse(html).body.textContent || '');

export const resumen = (html, max = 140) => {
  const texto = htmlToText(html);
  return texto.length > max ? texto.substring(0, max).replace(/\s+\S*$/, '') + '…' : texto;
};

// Minutos de lectura estimados (≈200 palabras por minuto)
export const tiempoLectura = (html) => {
  const palabras = htmlToText(html).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(palabras / 200));
};

const ALLOWED_TAGS = new Set(['P', 'BR', 'B', 'I', 'U', 'STRONG', 'EM', 'UL', 'OL', 'LI', 'H2', 'H3', 'H4', 'A', 'BLOCKQUOTE']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'TITLE', 'META', 'LINK']);
const SAFE_HREF = /^(https?:|mailto:)/i;
const BLOQUES = new Set(['P', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE', 'UL', 'OL']);
const EN_LINEA = new Set(['B', 'I', 'U', 'STRONG', 'EM', 'A']);

const cleanNode = (node, doc) => {
  [...node.childNodes].forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) return;
    if (child.nodeType !== Node.ELEMENT_NODE) { child.remove(); return; }

    const tag = child.tagName;
    if (DROP_WITH_CONTENT.has(tag)) { child.remove(); return; }

    cleanNode(child, doc);

    // El editor y el texto pegado usan <div> para cada párrafo: se convierte en <p>
    // (si el div ya contiene bloques, solo se desenvuelve para no anidar párrafos)
    if (tag === 'DIV') {
      const tieneBloques = [...child.children].some((c) => BLOQUES.has(c.tagName));
      if (tieneBloques) { child.replaceWith(...child.childNodes); return; }
      const p = doc.createElement('p');
      p.append(...child.childNodes);
      child.replaceWith(p);
      return;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      // Etiqueta no permitida (span, font...): se conserva solo su contenido
      child.replaceWith(...child.childNodes);
      return;
    }

    const href = tag === 'A' ? (child.getAttribute('href') || '').trim() : null;
    [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));

    if (tag === 'A') {
      if (SAFE_HREF.test(href)) {
        child.setAttribute('href', href);
        child.setAttribute('target', '_blank');
        child.setAttribute('rel', 'noopener noreferrer nofollow');
      } else {
        child.replaceWith(...child.childNodes);
      }
    }
  });
};

// Convierte *texto* en negrita y _texto_ en cursiva dentro de un nodo de texto,
// y quita las marcas que queden sueltas
const aplicarMarcas = (doc, nodo) => {
  const texto = nodo.nodeValue;
  if (!/[*_]/.test(texto)) return;
  const re = /\*([^*\n]{1,300}?)\*|(^|[\s"“«(¿¡])_([^_\n]{1,300}?)_(?=$|[\s.,;:!?"”»)…])/g;
  const frag = doc.createDocumentFragment();
  let ultimo = 0, m;
  while ((m = re.exec(texto))) {
    frag.append(limpiarMarcas(texto.slice(ultimo, m.index)));
    if (m[1] !== undefined) {
      const b = doc.createElement('b'); b.textContent = limpiarMarcas(m[1]); frag.append(b);
    } else {
      frag.append(m[2]);
      const i = doc.createElement('i'); i.textContent = limpiarMarcas(m[3]); frag.append(i);
    }
    ultimo = re.lastIndex;
  }
  frag.append(limpiarMarcas(texto.slice(ultimo)));
  nodo.replaceWith(frag);
};

const recorrerTexto = (doc, raiz) => {
  const walker = doc.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const nodos = [];
  while (walker.nextNode()) nodos.push(walker.currentNode);
  nodos.forEach((n) => aplicarMarcas(doc, n));
};

// Quita párrafos, títulos y negritas vacíos (líneas en blanco del editor)
const quitarVacios = (raiz) => {
  [...raiz.querySelectorAll('*')].reverse().forEach((el) => {
    const vacio = !el.textContent.trim();
    if (vacio && EN_LINEA.has(el.tagName) && el.tagName !== 'A') el.replaceWith(...el.childNodes);
    else if (vacio && BLOQUES.has(el.tagName)) el.remove();
  });
  // Subtítulos escritos en MAYÚSCULAS en un párrafo propio: se muestran en negrita
  raiz.querySelectorAll('p').forEach((p) => {
    const t = p.textContent.trim();
    const letras = t.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
    if (t.length >= 4 && t.length <= 100 && letras.length >= 4 && letras === letras.toUpperCase()
        && !/[.:]$/.test(t) && !p.querySelector('b, strong')) {
      const b = p.ownerDocument.createElement('b');
      b.append(...p.childNodes);
      p.append(b);
    }
  });
  // Saltos de línea sobrantes al principio o al final
  while (raiz.firstChild?.nodeName === 'BR') raiz.firstChild.remove();
  while (raiz.lastChild?.nodeName === 'BR') raiz.lastChild.remove();
};

// Deja solo etiquetas de texto básicas y enlaces http/https/mailto, sin atributos peligrosos
export const sanitizeHtml = (html) => {
  if (!html) return '';
  // Una negrita/cursiva abierta y sin texto justo antes de cerrar un bloque (<div><b></div>)
  // hace que el navegador ponga en negrita todo lo que sigue: se quita antes de interpretar
  const doc = parse(html
    .replace(/<(b|strong|i|em|u)>\s*(?=<\/(div|p|h[1-6]|li)>)/gi, '')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, ''));
  cleanNode(doc.body, doc);
  recorrerTexto(doc, doc.body);
  quitarVacios(doc.body);
  return doc.body.innerHTML.trim();
};

// Soporta youtube.com/watch?v=, youtu.be/, /shorts/, /live/ y /embed/
export const getYouTubeEmbedUrl = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www\.|m\.)/, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else {
        const m = u.pathname.match(/^\/(embed|shorts|live)\/([^/?#]+)/);
        if (m) id = m[2];
      }
    }
    if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
    return `https://www.youtube-nocookie.com/embed/${id}`;
  } catch {
    return null;
  }
};
