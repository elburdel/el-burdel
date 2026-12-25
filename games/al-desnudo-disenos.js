// El Burdel al Desnudo — diseños y dibujo de tapas (sin Firebase).
// La tapa se dibuja SIEMPRE a 600×800 px y se escala entera: panel, miniaturas y público ven la misma composición.

export const SLOTS = ["s1", "s2", "s3", "s4"];
export const MAX_BAJADA = 90, MAX_CINTILLO = 50;
export const maxTitular = (slot) => (slot === "s1" ? 60 : 40);

// huecos: [x, y, ancho, alto] en % de la tapa
export const DISENOS = {
  d01: { nombre: "Exclusiva", huecos: [[0,0,100,100]] },
  d02: { nombre: "Glamour", huecos: [[0,0,100,100]] },
  d03: { nombre: "Expediente", huecos: [[8,20,84,70]] },
  d04: { nombre: "Duelo", huecos: [[0,18,50,82],[50,18,50,82]] },
  d05: { nombre: "La tercera", huecos: [[0,0,100,100],[56,50,40,42]] },
  d06: { nombre: "Doble bomba", huecos: [[0,16,100,46],[0,62,100,38]] },
  d07: { nombre: "Tríptico", huecos: [[0,18,100,48],[0,66,50,34],[50,66,50,34]] },
  d08: { nombre: "Columna", huecos: [[0,16,66,84],[66,16,34,42],[66,58,34,42]] },
  d09: { nombre: "Polaroids", huecos: [[13,16,74,47],[3,65,46,33.5],[51,65,46,33.5]] },
  d10: { nombre: "Cuarteto", huecos: [[0,18,50,41],[50,18,50,41],[0,59,50,41],[50,59,50,41]] },
  d11: { nombre: "Portada total", huecos: [[0,0,100,74],[0,74,33.3,26],[33.3,74,33.4,26],[66.7,74,33.3,26]] },
};

export const slotsDe = (diseno) => SLOTS.slice(0, (DISENOS[diseno] || DISENOS.d01).huecos.length);

const nuevoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const historiaNueva = () => ({ hid: nuevoId("h"), titular: "", bajada: "" });

const limitar = (n, a, b, def) => (Number.isFinite(+n) ? Math.min(b, Math.max(a, +n)) : def);
export const encuadre = (f) => ({ x: limitar(f?.x, 0, 100, 50), y: limitar(f?.y, 0, 100, 50), zoom: limitar(f?.zoom, 1, 3, 1) });

export function aplicarEncuadre(img, foto) {
  const { x, y, zoom } = encuadre(foto);
  img.style.objectPosition = `${x}% ${y}%`;
  img.style.transformOrigin = `${x}% ${y}%`;
  img.style.transform = `scale(${zoom})`;
}

const el = (tag, cls, texto) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto != null) e.textContent = texto; // nunca innerHTML con texto del usuario
  return e;
};

const fechaLinda = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(f || "") ? f.split("-").reverse().join("/") : "");

function construir(ed, fotos) {
  const id = DISENOS[ed.diseno] ? ed.diseno : "d01";
  const tapa = el("div", `tapa ${id}`);
  DISENOS[id].huecos.forEach(([x, y, w, h], i) => {
    const slot = SLOTS[i];
    const hist = ed.historias?.[slot] || {};
    const caja = el("div", `tp-slot ${slot}`);
    caja.dataset.slot = slot;
    Object.assign(caja.style, { left: x + "%", top: y + "%", width: w + "%", height: h + "%" });
    const marco = el("div", "tp-marco");
    const src = fotos?.[slot] || hist.foto?.mini;
    if (src) {
      const img = el("img");
      img.alt = hist.titular || "";
      img.draggable = false;
      img.src = src;
      aplicarEncuadre(img, hist.foto);
      marco.append(img);
    } else marco.append(el("span", "tp-sinfoto", "Sin foto"));
    const texto = el("div", "tp-texto");
    if (hist.titular) texto.append(el("h3", null, hist.titular));
    if (hist.bajada) texto.append(el("p", null, hist.bajada));
    caja.append(marco, texto);
    tapa.append(caja);
  });
  const cab = el("div", "tp-cab");
  const marca = el("div", "tp-marca");
  marca.append(el("span", null, "El Burdel"), el("strong", null, "al Desnudo"));
  const datos = [ed.numero ? `N.º ${ed.numero}` : "", fechaLinda(ed.fecha)].filter(Boolean).join(" · ");
  cab.append(marca, el("small", null, datos));
  tapa.append(cab);
  if (ed.cintillo) tapa.append(el("div", "tp-cintillo", ed.cintillo));
  if (id === "d04") tapa.append(el("div", "tp-vs", "VS"));
  if (id === "d03") tapa.append(el("div", "tp-sello", "CONFIDENCIAL"));
  return tapa;
}

// Achica el texto de cada espacio hasta que entre. Devuelve los espacios en los que no entró.
function ajustar(tapa) {
  const mal = [];
  tapa.querySelectorAll(".tp-slot").forEach((caja) => {
    const t = caja.querySelector(".tp-texto");
    const sobra = () => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1;
    let k = 1;
    t.classList.remove("rompe");
    t.style.setProperty("--k", k);
    while (sobra() && k > 0.62) t.style.setProperty("--k", (k -= 0.04).toFixed(2));
    if (sobra()) { t.classList.add("rompe"); if (sobra()) mal.push(caja.dataset.slot); }
  });
  return mal;
}

// Monta la tapa dentro de `destino` y la escala a su ancho. Devuelve los espacios cuyo texto no entra.
export function dibujarTapa(destino, ed, fotos) {
  const tapa = construir(ed, fotos);
  destino.classList.add("tapa-marco");
  destino.replaceChildren(tapa);
  const escalar = () => destino.clientWidth && (tapa.style.transform = `scale(${destino.clientWidth / 600})`);
  escalar();
  destino._obs?.disconnect();
  destino._obs = new ResizeObserver(escalar);
  destino._obs.observe(destino);
  document.fonts.ready.then(() => tapa.isConnected && ajustar(tapa));
  return ajustar(tapa);
}

export async function textosQueNoEntran(ed) {
  await document.fonts.ready;
  const d = el("div");
  d.style.cssText = "position:fixed;left:-9999px;top:0;width:600px";
  document.body.append(d);
  const mal = dibujarTapa(d, ed, {});
  d._obs.disconnect(); d.remove();
  return mal;
}

export function problemasParaPublicar(ed) {
  const p = [];
  if (!DISENOS[ed.diseno]) p.push("Elegí un diseño.");
  if (!Number.isInteger(ed.numero) || ed.numero < 1) p.push("El número tiene que ser un entero mayor que 0.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ed.fecha || "")) p.push("Falta la fecha.");
  if ((ed.cintillo || "").length > MAX_CINTILLO) p.push("El cintillo es demasiado largo.");
  slotsDe(ed.diseno).forEach((s, i) => {
    const h = ed.historias?.[s] || {};
    if (!h.foto?.fid) p.push(`Espacio ${i + 1}: falta la foto.`);
    if (!(h.titular || "").trim()) p.push(`Espacio ${i + 1}: falta el titular.`);
    if ((h.titular || "").length > maxTitular(s)) p.push(`Espacio ${i + 1}: el titular supera los ${maxTitular(s)} caracteres.`);
    if ((h.bajada || "").length > MAX_BAJADA) p.push(`Espacio ${i + 1}: la bajada supera los ${MAX_BAJADA} caracteres.`);
  });
  const textos = [ed.cintillo, ...Object.values(ed.historias || {}).flatMap((h) => [h.titular, h.bajada])];
  if (textos.some((t) => /<[a-zA-Z\/!?]/.test(t || ""))) p.push("Los textos no pueden incluir etiquetas (< seguido de una letra).");
  return p;
}

// Copia pública: solo los espacios del diseño elegido.
export function versionPublica(ed, ahora) {
  const historias = {};
  slotsDe(ed.diseno).forEach((s) => {
    const h = ed.historias[s];
    historias[s] = { hid: h.hid, titular: h.titular.trim(), bajada: (h.bajada || "").trim(),
      foto: { fid: h.foto.fid, mini: h.foto.mini, ...encuadre(h.foto) } };
  });
  return { v: 1, numero: ed.numero, fecha: ed.fecha, diseno: ed.diseno, cintillo: (ed.cintillo || "").trim(),
    historias, actualizadoEn: ahora, publicadaEn: ahora };
}

// ── Demostración para el selector de diseños ──
const retrato = (a, b) => "data:image/svg+xml," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><rect width="600" height="750" fill="${a}"/><circle cx="460" cy="140" r="190" fill="#fff" opacity=".12"/><circle cx="300" cy="290" r="125" fill="${b}"/><path d="M70 750C80 540 180 440 300 440s220 100 230 310z" fill="${b}"/></svg>`);
export const FOTOS_DEMO = { s1: retrato("#7b1f3a", "#f0c39a"), s2: retrato("#174a63", "#e8b48c"), s3: retrato("#5b3b82", "#f2cfae"), s4: retrato("#8a5a12", "#d99c76") };
export const edicionDemo = (diseno) => ({
  diseno, numero: 7, fecha: "2026-12-24", cintillo: "Todo lo que nadie confirmó",
  historias: {
    s1: { titular: "¡Se supo todo!", bajada: "La noche que nadie quiere recordar" },
    s2: { titular: "Ella lo niega", bajada: "Pero hay testigos" },
    s3: { titular: "¿Volvieron?", bajada: "Los vieron juntos" },
    s4: { titular: "Escándalo", bajada: "Nadie pagó la cuenta" },
  },
});
