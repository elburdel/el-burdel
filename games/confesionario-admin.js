// ============================================================
//  EL CONFESIONARIO — panel de administración
//  Archivo: games/confesionario-admin.js
// ============================================================
//  Lee confesionario/envios (solo el admin puede) y modera cada envío:
//    Publicar  → copia el texto (editado) a confesionario/publicados/{id}  [sin autor]
//                y marca el envío como "publicada".
//    Rechazar  → marca el envío como "rechazada".
//    Retirar   → saca el texto de publicados y marca el envío "retirada".
//  Nada se borra: el envío original, su autor y el historial quedan siempre
//  en confesionario/envios (las reglas de Firebase impiden borrarlos).
//  Cada acción escribe todo junto (publicados + envío + historial) en una
//  sola operación, para que nunca quede a medias.
// ============================================================

import { auth, db } from "../js/firebase-init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { ADMIN_UID } from "../js/auth.js";
import {
  ref, get, update, push, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { MAX_CHARS, normalizarTexto, errorDeTexto } from "./confesionario.js";

const $ = (id) => document.getElementById(id);

const ETIQUETA_ESTADO = {
  pendiente: "Pendiente",
  publicada: "Publicada",
  rechazada: "Rechazada",
  retirada: "Retirada",
};
const ETIQUETA_HISTORIAL = {
  publicada: "Publicada",
  editada: "Texto editado",
  rechazada: "Rechazada",
  retirada: "Retirada",
};
const PESTANAS = [
  { key: "pendientes", label: "Pendientes", estados: ["pendiente"] },
  { key: "publicadas", label: "Publicadas", estados: ["publicada"] },
  { key: "archivo",    label: "Rechazadas y retiradas", estados: ["rechazada", "retirada"] },
];

let envios = [];                 // [{ id, uid, nick, texto, ts, estado, textoPublico, historial: [{accion, ts}] }]
const usuarios = new Map();      // uid → { email, nick }
let pestana = "pendientes";

function fechaHora(ts) {
  if (typeof ts !== "number") return "—";
  return new Date(ts).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" });
}

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

function aviso(msg, tipo) {
  const a = $("cfa-aviso");
  a.textContent = msg || "";
  a.className = "cfa-aviso" + (msg ? ` ${tipo || ""}` : " hidden");
}

function errorLegible(e) {
  const code = e && e.code ? String(e.code) : "";
  if (code.includes("PERMISSION_DENIED")) return "Firebase rechazó la operación (permisos). Revisá que las reglas del Confesionario estén publicadas.";
  return "No se pudo completar la operación: " + ((e && e.message) || "error desconocido");
}

// ────────────────────────────────────────────────────────────
//  Carga de datos
// ────────────────────────────────────────────────────────────

async function cargar() {
  const snap = await get(ref(db, "confesionario/envios"));
  const lista = [];
  if (snap.exists()) {
    snap.forEach((h) => {
      const v = h.val() || {};
      const historial = Object.values(v.historial || {})
        .filter((x) => x && typeof x.ts === "number")
        .sort((a, b) => a.ts - b.ts);
      lista.push({
        id: h.key,
        uid: v.uid || "",
        nick: v.nick || "",
        texto: typeof v.texto === "string" ? v.texto : "",
        ts: v.ts,
        estado: v.estado || "pendiente",
        textoPublico: typeof v.textoPublico === "string" ? v.textoPublico : null,
        historial,
      });
    });
  }
  lista.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  envios = lista;

  // Datos de cuenta de cada autor (email, nick actual), una sola vez por usuario.
  const faltan = [...new Set(lista.map((x) => x.uid))].filter((u) => u && !usuarios.has(u));
  await Promise.all(faltan.map(async (u) => {
    try {
      const s = await get(ref(db, `users/${u}`));
      const d = s.exists() ? s.val() : null;
      usuarios.set(u, { email: d && d.email ? d.email : "", nick: d && d.nick ? d.nick : "", existe: !!d });
    } catch (_) {
      usuarios.set(u, { email: "", nick: "", existe: false });
    }
  }));
}

// ────────────────────────────────────────────────────────────
//  Acciones (cada una es UNA escritura atómica)
// ────────────────────────────────────────────────────────────

function claveHistorial(id) {
  return push(ref(db, `confesionario/envios/${id}/historial`)).key;
}

async function accionPublicar(it, texto) {
  const k = claveHistorial(it.id);
  await update(ref(db, "confesionario"), {
    [`publicados/${it.id}`]: { texto, ts: serverTimestamp() },
    [`envios/${it.id}/estado`]: "publicada",
    [`envios/${it.id}/textoPublico`]: texto,
    [`envios/${it.id}/historial/${k}`]: { accion: "publicada", ts: serverTimestamp() },
  });
}

async function accionGuardarEdicion(it, texto) {
  const k = claveHistorial(it.id);
  await update(ref(db, "confesionario"), {
    [`publicados/${it.id}/texto`]: texto,
    [`envios/${it.id}/textoPublico`]: texto,
    [`envios/${it.id}/historial/${k}`]: { accion: "editada", ts: serverTimestamp() },
  });
}

async function accionRechazar(it) {
  const k = claveHistorial(it.id);
  await update(ref(db, "confesionario"), {
    [`envios/${it.id}/estado`]: "rechazada",
    [`envios/${it.id}/historial/${k}`]: { accion: "rechazada", ts: serverTimestamp() },
  });
}

async function accionRetirar(it) {
  const k = claveHistorial(it.id);
  await update(ref(db, "confesionario"), {
    [`publicados/${it.id}`]: null,
    [`envios/${it.id}/estado`]: "retirada",
    [`envios/${it.id}/historial/${k}`]: { accion: "retirada", ts: serverTimestamp() },
  });
}

// ────────────────────────────────────────────────────────────
//  Pantalla
// ────────────────────────────────────────────────────────────

function dibujarPestanas() {
  const cont = $("cfa-tabs");
  cont.textContent = "";
  for (const p of PESTANAS) {
    const n = envios.filter((x) => p.estados.includes(x.estado)).length;
    const b = el("button", "cfa-tab" + (p.key === pestana ? " active" : ""), `${p.label} (${n})`);
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", p.key === pestana ? "true" : "false");
    b.addEventListener("click", () => { pestana = p.key; aviso(""); render(); });
    cont.appendChild(b);
  }
}

function dibujarItem(it) {
  const card = el("article", "cfa-item");

  // Cabecera: estado + fecha de recepción
  const head = el("div", "cfa-item-head");
  head.appendChild(el("span", `cfa-badge cfa-badge-${it.estado}`, ETIQUETA_ESTADO[it.estado] || it.estado));
  head.appendChild(el("span", "cfa-fecha", `Recibida: ${fechaHora(it.ts)}`));
  card.appendChild(head);

  // Identidad real del autor (solo visible acá)
  const u = usuarios.get(it.uid) || {};
  const autor = el("div", "cfa-autor");
  const nombre = el("div", "cfa-autor-nick");
  nombre.append(el("strong", "", it.nick || u.nick || "(sin nick)"));
  if (u.nick && it.nick && u.nick !== it.nick) nombre.append(el("span", "cfa-autor-dato", ` (hoy: ${u.nick})`));
  autor.appendChild(nombre);
  autor.appendChild(el("div", "cfa-autor-dato", u.email ? `Email: ${u.email}` : (u.existe === false ? "Email: la cuenta ya no existe" : "Email: sin dato")));
  autor.appendChild(el("div", "cfa-autor-dato cfa-uid", `UID: ${it.uid}`));
  card.appendChild(autor);

  // Texto original (no se modifica nunca)
  card.appendChild(el("div", "cfa-rotulo", "Texto original"));
  card.appendChild(el("p", "cfa-original", it.texto));

  // Texto que se muestra al público (editable)
  const idTxt = `cfa-txt-${it.id}`;
  const lab = el("label", "cfa-rotulo", it.estado === "publicada" ? "Texto publicado" : "Texto a publicar");
  lab.htmlFor = idTxt;
  card.appendChild(lab);
  const txt = el("textarea", "cfa-textarea");
  txt.id = idTxt;
  txt.rows = 6;
  txt.maxLength = MAX_CHARS;
  txt.value = it.textoPublico != null ? it.textoPublico : it.texto;
  card.appendChild(txt);

  const cuenta = el("div", "cfa-cuenta");
  const actualizar = () => { cuenta.textContent = `${txt.value.length} / ${MAX_CHARS}`; };
  txt.addEventListener("input", actualizar);
  actualizar();
  card.appendChild(cuenta);

  const msg = el("div", "cfa-item-msg");
  msg.setAttribute("role", "alert");
  card.appendChild(msg);

  // Botones según estado
  const acciones = el("div", "cfa-acciones");
  const botones = [];

  function boton(texto, clase, fn) {
    const b = el("button", `cfa-btn ${clase}`, texto);
    b.type = "button";
    b.addEventListener("click", async () => {
      msg.textContent = "";
      botones.forEach((x) => { x.disabled = true; });
      try {
        await fn();
      } catch (e) {
        console.error("Confesionario admin:", e);
        msg.textContent = errorLegible(e);
        botones.forEach((x) => { x.disabled = false; });
      }
    });
    botones.push(b);
    acciones.appendChild(b);
    return b;
  }

  const textoValido = () => {
    const t = normalizarTexto(txt.value);
    const err = errorDeTexto(t, 1);
    if (err) { msg.textContent = err; return null; }
    return t;
  };

  const terminar = async (mensaje) => {
    await cargar();
    render();
    aviso(mensaje, "ok");
  };

  if (it.estado === "pendiente" || it.estado === "rechazada" || it.estado === "retirada") {
    boton(it.estado === "retirada" ? "Publicar de nuevo" : "Publicar", "primario", async () => {
      const t = textoValido(); if (!t) { botones.forEach((x) => { x.disabled = false; }); return; }
      await accionPublicar(it, t);
      await terminar("Mensaje publicado.");
    });
  }
  if (it.estado === "pendiente") {
    boton("Rechazar", "peligro", async () => {
      if (!window.confirm("¿Rechazar este mensaje? No se publica y queda guardado en el archivo.")) { botones.forEach((x) => { x.disabled = false; }); return; }
      await accionRechazar(it);
      await terminar("Mensaje rechazado.");
    });
  }
  if (it.estado === "publicada") {
    boton("Guardar cambios", "primario", async () => {
      const t = textoValido(); if (!t) { botones.forEach((x) => { x.disabled = false; }); return; }
      await accionGuardarEdicion(it, t);
      await terminar("Cambios guardados.");
    });
    boton("Retirar", "peligro", async () => {
      if (!window.confirm("¿Retirar este mensaje de la sección pública? Queda guardado en el archivo con su autor.")) { botones.forEach((x) => { x.disabled = false; }); return; }
      await accionRetirar(it);
      await terminar("Mensaje retirado de la sección pública.");
    });
  }
  card.appendChild(acciones);

  // Historial
  if (it.historial.length) {
    const det = el("details", "cfa-historial");
    det.appendChild(el("summary", "", `Historial (${it.historial.length})`));
    const ul = el("ul", "");
    for (const h of it.historial) {
      ul.appendChild(el("li", "", `${ETIQUETA_HISTORIAL[h.accion] || h.accion}: ${fechaHora(h.ts)}`));
    }
    det.appendChild(ul);
    card.appendChild(det);
  }

  return card;
}

function render() {
  dibujarPestanas();
  const p = PESTANAS.find((x) => x.key === pestana);
  const lista = envios.filter((x) => p.estados.includes(x.estado));
  const cont = $("cfa-lista");
  cont.textContent = "";
  if (!lista.length) {
    const vacios = {
      pendientes: "No hay mensajes pendientes.",
      publicadas: "Todavía no publicaste ningún mensaje.",
      archivo: "No hay mensajes rechazados ni retirados.",
    };
    cont.appendChild(el("p", "cfa-vacio", vacios[p.key]));
    return;
  }
  for (const it of lista) cont.appendChild(dibujarItem(it));
}

async function iniciar() {
  $("cfa-actualizar").addEventListener("click", async () => {
    aviso("");
    try { await cargar(); render(); } catch (e) { aviso(errorLegible(e), "error"); }
  });
  try {
    await cargar();
    render();
  } catch (e) {
    console.error("Confesionario admin: error al cargar", e);
    aviso(errorLegible(e), "error");
  }
}

function arrancar() {
  let iniciado = false;
  onAuthStateChanged(auth, (user) => {
    if (!user || user.uid !== ADMIN_UID) { window.location.href = "/login.html"; return; }
    if (iniciado) return;
    iniciado = true;
    document.body.classList.remove("cfa-oculto"); // recién ahora se muestra la pantalla
    iniciar();
  });
}

if (typeof document !== "undefined" && document.getElementById("cfa-lista")) arrancar();
