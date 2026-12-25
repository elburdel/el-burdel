// El Burdel al Desnudo — lecturas y escrituras en Realtime Database (nodo alDesnudo)
import { db } from "../js/firebase-init.js";
import { ref, get, set, update, push, query, orderByChild, limitToLast } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

const BASE = "alDesnudo";
const leer = async (ruta) => (await get(ref(db, `${BASE}/${ruta}`))).val();

export const nuevoEdId = () => push(ref(db, `${BASE}/borradores`)).key;
export const leerBorradores = async () => (await leer("borradores")) || {};
export const leerPublicadas = async () => (await leer("publicadas")) || {};
export const leerBorrador = (id) => leer(`borradores/${id}`);
export const leerPublicada = (id) => leer(`publicadas/${id}`);
export const guardarBorrador = (id, ed) => set(ref(db, `${BASE}/borradores/${id}`), ed);

// Las actualizaciones de varias rutas son atómicas: se aplican todas o ninguna.
export const publicar = (id, borrador, publica) =>
  update(ref(db, BASE), { [`borradores/${id}`]: borrador, [`publicadas/${id}`]: publica });
export const retirar = (id, borrador) =>
  update(ref(db, BASE), { [`borradores/${id}`]: borrador, [`publicadas/${id}`]: null });
export const eliminar = (id) =>
  update(ref(db, BASE), { [`borradores/${id}`]: null, [`publicadas/${id}`]: null });

export async function ultimasPublicadas(cantidad) {
  const snap = await get(query(ref(db, `${BASE}/publicadas`), orderByChild("numero"), limitToLast(cantidad)));
  const lista = [];
  snap.forEach((s) => { lista.push([s.key, s.val()]); });
  return lista.reverse();
}
