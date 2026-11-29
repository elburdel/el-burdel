// ============================================================
//  EL CONFESIONARIO — vista del participante
//  Archivo: games/confesionario.js
// ============================================================
//  Estructura Firebase (nodo independiente "confesionario"):
//    confesionario/envios/{id}      → PRIVADO, solo lo lee el admin:
//        { uid, nick, texto, ts, estado, textoPublico?, historial? }
//        estado: pendiente | publicada | rechazada | retirada
//    confesionario/publicados/{id}  → PÚBLICO (usuarios activos):
//        { texto, ts }              ← sin autor: el anonimato lo garantiza la estructura
//    confesionario/limites/{uid}    → último envío (anti-spam: 1 por minuto)
//
//  Nadie se publica solo: el usuario solo crea un envío "pendiente".
//  Lo que se muestra en pantalla se inserta siempre con textContent
//  (nunca como HTML). Las reglas de Firebase repiten las validaciones.
// ============================================================

import { initNavbar } from "../js/navbar.js";
import { onSession, getUserData } from "../js/auth.js";
import { db } from "../js/firebase-init.js";
import {
  ref, push, update, get, query, orderByChild, limitToLast, onValue, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

// ────────────────────────────────────────────────────────────
//  1. Lógica pura (sin DOM ni Firebase), compartida con el admin
// ────────────────────────────────────────────────────────────

export const MIN_CHARS = 10;
export const MAX_CHARS = 1500;
export const ESPERA_MS = 60000;      // mínimo entre envíos de un mismo usuario
export const MAX_PUBLICADOS = 100;   // cuántos se muestran en la vista pública

// Mismo criterio que las reglas: se rechaza solo lo que parece una etiqueta HTML ("<script", "</b", "<!--").
// Cosas como "<3" o ">:(" se aceptan.
const RE_HTML = /<[a-zA-Z/!?]/;

// Unifica saltos de línea y recorta espacios; no deja más de una línea en blanco seguida.
export function normalizarTexto(t) {
  return String(t == null ? "" : t)
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Devuelve un mensaje de error o null si el texto es válido.
// min: mínimo de caracteres (10 para envíos; 1 al editar desde el admin).
export function errorDeTexto(texto, min = MIN_CHARS) {
  if (texto.length < min) {
    return min > 1
      ? `Escribí al menos ${min} caracteres.`
      : "El texto no puede quedar vacío.";
  }
  if (texto.length > MAX_CHARS) return `El máximo es ${MAX_CHARS} caracteres.`;
  if (RE_HTML.test(texto)) return "No se permiten etiquetas HTML (por ejemplo <b> o <script>).";
  return null;
}

export function formatearFecha(ts) {
  if (typeof ts !== "number") return "";
  return new Date(ts).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

// ────────────────────────────────────────────────────────────
//  2. Pantalla
// ────────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

function mostrarEstado(msg, esError) {
  const e = $("cf-estado");
  e.textContent = msg;
  e.classList.toggle("error", !!esError);
  e.classList.remove("hidden");
  $("cf-app").classList.add("hidden");
}

function mensajeDeError(err) {
  const code = err && err.code ? String(err.code) : "";
  if (code.includes("PERMISSION_DENIED") || /permission/i.test(err && err.message || "")) {
    return "No pudimos enviar tu mensaje. Si mandaste otro hace menos de un minuto, esperá un poco y probá de nuevo.";
  }
  return "No pudimos enviar tu mensaje. Revisá tu conexión y probá de nuevo.";
}

// Cuántos ms faltan para poder enviar otro mensaje (0 si ya se puede).
async function esperaRestante(uid) {
  try {
    const snap = await get(ref(db, `confesionario/limites/${uid}`));
    const ult = snap.exists() ? snap.val() : 0;
    if (typeof ult !== "number") return 0;
    return Math.max(0, ult + ESPERA_MS - Date.now());
  } catch (_) {
    return 0; // si no se puede leer, que decidan las reglas
  }
}

function dibujarLista(items) {
  const cont = $("cf-lista");
  cont.textContent = "";
  if (!items.length) {
    const vacio = document.createElement("p");
    vacio.className = "cf-vacio";
    vacio.textContent = "Todavía no hay confesiones publicadas. Podés ser la primera.";
    cont.appendChild(vacio);
    return;
  }
  for (const it of items) {
    const card = document.createElement("article");
    card.className = "cf-card";
    const p = document.createElement("p");
    p.className = "cf-card-texto";
    p.textContent = it.texto;
    const f = document.createElement("time");
    f.className = "cf-card-fecha";
    f.textContent = formatearFecha(it.ts);
    card.append(p, f);
    cont.appendChild(card);
  }
}

function escucharPublicados() {
  const q = query(ref(db, "confesionario/publicados"), orderByChild("ts"), limitToLast(MAX_PUBLICADOS));
  onValue(q, (snap) => {
    const items = [];
    snap.forEach((hijo) => {
      const v = hijo.val();
      if (v && typeof v.texto === "string") items.push({ texto: v.texto, ts: v.ts });
    });
    items.reverse(); // más nuevas primero
    dibujarLista(items);
  }, () => {
    const cont = $("cf-lista");
    cont.textContent = "";
    const e = document.createElement("p");
    e.className = "cf-vacio";
    e.textContent = "No pudimos cargar las confesiones. Recargá la página.";
    cont.appendChild(e);
  });
}

function iniciar(user, datos) {
  const form = $("cf-form");
  const txt = $("cf-texto");
  const cuenta = $("cf-cuenta");
  const btn = $("cf-enviar");
  const msg = $("cf-msg");
  const gracias = $("cf-gracias");
  const otra = $("cf-otra");

  txt.maxLength = MAX_CHARS;
  const actualizarCuenta = () => { cuenta.textContent = `${txt.value.length} / ${MAX_CHARS}`; };
  txt.addEventListener("input", () => { actualizarCuenta(); msg.textContent = ""; });
  actualizarCuenta();

  let enviando = false;
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (enviando) return;
    msg.textContent = "";
    msg.classList.remove("ok");

    const texto = normalizarTexto(txt.value);
    const err = errorDeTexto(texto);
    if (err) { msg.textContent = err; return; }

    enviando = true;
    btn.disabled = true;
    btn.textContent = "Enviando...";
    try {
      const falta = await esperaRestante(user.uid);
      if (falta > 0) {
        msg.textContent = `Esperá ${Math.ceil(falta / 1000)} segundos antes de enviar otro mensaje.`;
        return;
      }
      const clave = push(ref(db, "confesionario/envios")).key;
      // Envío + marca de tiempo anti-spam en una sola escritura: o entran los dos o ninguno.
      await update(ref(db, "confesionario"), {
        [`envios/${clave}`]: {
          uid: user.uid,
          nick: datos.nick,
          texto,
          ts: serverTimestamp(),
          estado: "pendiente",
        },
        [`limites/${user.uid}`]: serverTimestamp(),
      });
      txt.value = "";
      actualizarCuenta();
      form.classList.add("hidden");
      gracias.classList.remove("hidden");
      gracias.focus();
    } catch (e) {
      console.error("Confesionario: error al enviar", e);
      msg.textContent = mensajeDeError(e);
    } finally {
      enviando = false;
      btn.disabled = false;
      btn.textContent = "Confesar";
    }
  });

  otra.addEventListener("click", () => {
    gracias.classList.add("hidden");
    form.classList.remove("hidden");
    txt.focus();
  });

  $("cf-estado").classList.add("hidden");
  $("cf-app").classList.remove("hidden");
  escucharPublicados();
}

function arrancar() {
  initNavbar();
  let iniciado = false;
  onSession(async (user) => {
    if (!user) { window.location.href = "/login.html"; return; }
    const data = await getUserData(user.uid);
    if (!data) { window.location.href = "/login.html"; return; }
    if (data.status === "pending") { window.location.href = "/pending.html"; return; }
    if (data.status === "paused") { window.location.href = "/paused.html"; return; }
    if (data.status !== "active") { window.location.href = "/login.html"; return; }
    if (iniciado) return;
    iniciado = true;
    iniciar(user, data);
  });
}

if (typeof document !== "undefined" && document.getElementById("cf-app")) arrancar();
