// El Burdel al Desnudo — compresión en el navegador y fotos privadas vía Apps Script
import { auth } from "../js/firebase-init.js";

const GAS_URL = "https://script.google.com/macros/s/AKfycbzIj-RX_YCbunbJs2zU4-y9GX4ZnRM6G7zenIw5x2_D19VAObu3YwQJTHiFNVmOj691/exec";
const cache = new Map(); // fid → dataURL (solo en memoria)

async function llamar(action, datos) {
  if (!auth.currentUser) throw new Error("La sesión venció. Volvé a entrar.");
  const form = new FormData();
  form.append("payload", JSON.stringify({ ...datos, action, idToken: await auth.currentUser.getIdToken() }));
  let r;
  try { r = await (await fetch(GAS_URL, { method: "POST", body: form })).json(); }
  catch { throw new Error("No se pudo hablar con Apps Script. Revisá la conexión y reintentá."); }
  if (!r.ok) throw new Error(r.error === "No autorizado" || r.error === "Acción no reconocida"
    ? `${r.error}. Si recién instalás, revisá que Apps Script tenga la nueva versión publicada.` : r.error);
  return r;
}

export async function comprimir(file) {
  if (!/^image\/(jpeg|webp|png)$/.test(file.type)) throw new Error("Usá una imagen JPEG, WebP o PNG.");
  if (file.size > 25 * 1024 * 1024) throw new Error("La imagen supera los 25 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const jpeg = (lado, q) => {
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d");
      g.fillStyle = "#000";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", q);
    };
    const hasta = (opciones, max) => {
      for (const [lado, q] of opciones) { const d = jpeg(lado, q); if (d.length <= max) return d; }
      throw new Error("La foto es demasiado pesada. Probá con otra.");
    };
    return {
      full: hasta([[1600, .82], [1600, .7], [1400, .65], [1200, .6]], 820000),
      mini: hasta([[240, .7], [240, .5], [180, .5], [140, .4]], 20000),
    };
  } finally { URL.revokeObjectURL(url); }
}

export async function subirFoto(edId, dataUrl) {
  const { fid } = await llamar("ad_subirFoto", { edId, b64: dataUrl });
  cache.set(fid, dataUrl);
  return fid;
}

// Devuelve { slot: dataURL } para las historias que tengan foto. modo: "borrador" | "publicada"
export async function fotosDe(edId, historias, modo) {
  const pares = Object.entries(historias || {}).filter(([, h]) => h?.foto?.fid);
  const faltan = pares.map(([, h]) => h.foto.fid).filter((f) => !cache.has(f));
  if (faltan.length) {
    const { fotos } = await llamar("ad_fotos", { edId, fids: faltan, modo });
    Object.entries(fotos).forEach(([fid, b64]) => cache.set(fid, "data:image/jpeg;base64," + b64));
  }
  return Object.fromEntries(pares.filter(([, h]) => cache.has(h.foto.fid)).map(([s, h]) => [s, cache.get(h.foto.fid)]));
}

export const fotosFaltantes = async (edId, fids) => (await llamar("ad_existen", { edId, fids })).faltan;
export const limpiarFotos = (edId) => llamar("ad_limpiar", { edId });
