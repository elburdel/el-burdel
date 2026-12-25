// El Burdel al Desnudo — panel de administración
import { auth } from "../js/firebase-init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import * as D from "./al-desnudo-disenos.js";
import * as BD from "./al-desnudo-datos.js";
import * as F from "./al-desnudo-fotos.js";

const ADMIN_UID = "rRE0YhtRhqNvGWGFDkcbhNIwvOz1";
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...hijos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...hijos.filter(Boolean));
  return e;
};
const boton = (texto, accion, cls = "secondary") =>
  h("button", { type: "button", className: `admin-btn ${cls} small`, textContent: texto, onclick: accion });

let id = null, ed = null;          // edición abierta
let base = 0;                       // actualizadoEn leído de la base (detecta cambios desde otra pestaña)
let sucio = false, ocupado = false, subiendo = 0;
let fotos = new Map();              // historia → dataURL grande
let pendientes = new Map();         // historia → dataURL que todavía no se pudo subir

const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function aviso(texto = "", error = false) {
  const a = $("aviso");
  a.textContent = texto;
  a.className = "ad-aviso" + (error ? " error" : "") + (texto ? "" : " hidden");
  if (texto) a.scrollIntoView({ block: "nearest" });
}

// Ejecuta una operación mostrando el error sin perder lo escrito.
async function hacer(mensaje, tarea) {
  if (ocupado) return;
  if (subiendo) return aviso("Esperá a que terminen de subir las fotos.", true);
  ocupado = true;
  document.body.style.cursor = "progress";
  aviso(mensaje);
  try { aviso((await tarea()) || ""); }
  catch (e) { aviso(`${e.message || e}\nTu trabajo sigue en pantalla: podés reintentar.`, true); }
  finally { ocupado = false; document.body.style.cursor = ""; if (ed) pintarEstado(); }
}

// ── Lista ──
const estadoDe = (b, p) => !p ? "Borrador" : b.actualizadoEn > p.publicadaEn ? "Publicado · con cambios sin publicar" : "Publicado";

async function mostrarLista() {
  id = null; ed = null; sucio = false;
  $("editor").classList.add("hidden");
  $("lista").classList.remove("hidden");
  const cont = $("items");
  cont.textContent = "Cargando…";
  try {
    const [borr, pubs] = await Promise.all([BD.leerBorradores(), BD.leerPublicadas()]);
    const todas = Object.entries(borr).sort((a, b) => b[1].numero - a[1].numero);
    cont.replaceChildren();
    if (!todas.length) cont.textContent = "Todavía no hay ejemplares.";
    for (const [k, b] of todas) {
      const mini = h("div");
      const item = h("button", { type: "button", className: "ad-item", onclick: () => abrir(k) }, mini,
        h("span", { textContent: `N.º ${b.numero} — ${estadoDe(b, pubs[k])}` }));
      cont.append(item);
      D.dibujarTapa(mini, b);
    }
  } catch (e) {
    cont.replaceChildren(boton("Reintentar", mostrarLista));
    aviso("No se pudo cargar la lista: " + e.message, true);
  }
}

async function nuevo() {
  await hacer("Creando borrador…", async () => {
    const [borr, pubs] = await Promise.all([BD.leerBorradores(), BD.leerPublicadas()]);
    const numero = 1 + Math.max(0, ...[...Object.values(borr), ...Object.values(pubs)].map((e) => e.numero || 0));
    const k = BD.nuevoEdId();
    const b = { v: 1, numero, fecha: hoy(), diseno: "d01", cintillo: "", historias: { s1: D.historiaNueva() }, actualizadoEn: Date.now() };
    await BD.guardarBorrador(k, b);
    montar(k, b);
  });
}

async function abrir(k) {
  await hacer("Abriendo…", async () => {
    const b = await BD.leerBorrador(k);
    if (!b) throw new Error("El borrador ya no existe.");
    const pub = await BD.leerPublicada(k);
    b.publicadaEn = pub?.publicadaEn || null;
    montar(k, b);
    try {
      const porSlot = await F.fotosDe(k, b.historias, "borrador");
      if (id !== k) return;
      Object.entries(porSlot).forEach(([s, src]) => fotos.set(ed.historias[s], src));
      vista();
    } catch (e) { return "Se ven miniaturas: no se pudieron cargar las fotos grandes. " + e.message; }
  });
}

// ── Editor ──
function montar(k, b) {
  id = k; ed = b; base = b.actualizadoEn; sucio = false;
  fotos = new Map(); pendientes = new Map();
  ed.historias ||= {};
  ed.cintillo ||= "";
  document.querySelector('[data-tab-btn="editar"]').click();
  completarEspacios();
  $("lista").classList.add("hidden");
  $("editor").classList.remove("hidden");
  $("numero").value = ed.numero;
  $("fecha").value = ed.fecha;
  $("cintillo").value = ed.cintillo;
  selector(); historias(); vista(); pintarEstado();
}

function completarEspacios() {
  D.slotsDe(ed.diseno).forEach((s) => { ed.historias[s] ||= D.historiaNueva(); });
}

function cambio() { sucio = true; vista(); pintarEstado(); }

function pintarEstado() {
  const estado = !ed.publicadaEn ? "Borrador"
    : sucio || ed.actualizadoEn > ed.publicadaEn ? "Publicado · con cambios sin publicar" : "Publicado";
  $("estado").textContent = `N.º ${ed.numero || "?"} — ${estado}${sucio ? " · sin guardar" : ""}`;
  $("btn-publicar").textContent = ed.publicadaEn ? "Publicar cambios" : "Publicar";
  $("btn-retirar").classList.toggle("hidden", !ed.publicadaEn);
}

function selector() {
  const cont = $("disenos");
  cont.replaceChildren();
  for (const [k, d] of Object.entries(D.DISENOS)) {
    const mini = h("div");
    cont.append(h("button", { type: "button", className: "ad-item" + (ed.diseno === k ? " activo" : ""),
      onclick: () => { ed.diseno = k; completarEspacios(); selector(); historias(); cambio(); $("sel").open = false; } },
      mini, h("span", { textContent: `${d.nombre} · ${d.huecos.length} foto${d.huecos.length > 1 ? "s" : ""}` })));
    D.dibujarTapa(mini, D.edicionDemo(k), D.FOTOS_DEMO);
  }
  $("sel-nombre").textContent = D.DISENOS[ed.diseno].nombre;
}

function historias() {
  const usados = D.slotsDe(ed.diseno);
  $("historias").replaceChildren(...D.SLOTS.filter((s) => ed.historias[s]).map((s) => tarjeta(s, !usados.includes(s))));
}

function tarjeta(slot, fuera) {
  const hist = ed.historias[slot];
  const n = D.SLOTS.indexOf(slot) + 1;
  const campo = (rotulo, control) => h("label", { className: "ad-campo" }, rotulo, control);
  const texto = (clave, rotulo, max) => campo(`${rotulo} (máx. ${max})`, h("input", { type: "text", maxLength: max, value: hist[clave] || "",
    oninput: (e) => { hist[clave] = e.target.value; cambio(); } }));
  const rango = (clave, rotulo, min, max, paso) => {
    const input = h("input", { type: "range", min, max, step: paso, value: D.encuadre(hist.foto)[clave],
      oninput: (e) => { hist.foto = { ...hist.foto, [clave]: +e.target.value }; cambio(); } });
    input.dataset.enc = `${slot}-${clave}`;
    return campo(rotulo, input);
  };
  const archivo = h("input", { type: "file", accept: "image/jpeg,image/webp,image/png",
    onchange: (e) => e.target.files[0] && elegirFoto(hist, e.target.files[0]) });
  const mover = h("select", { onchange: (e) => intercambiar(slot, e.target.value) },
    ...D.SLOTS.filter((s) => s === slot || ed.historias[s] || D.slotsDe(ed.diseno).includes(s))
      .map((s) => h("option", { value: s, textContent: "Espacio " + (D.SLOTS.indexOf(s) + 1), selected: s === slot })));

  return h("div", { className: "ad-historia" + (fuera ? " fuera" : "") },
    h("strong", { textContent: fuera ? `Historia ${n} — QUEDA FUERA de esta tapa (se conserva)` : `Espacio ${n}` }),
    campo(hist.foto || pendientes.has(hist) ? "Cambiar foto" : "Foto", archivo),
    pendientes.has(hist) && boton("Reintentar subida", () => subir(hist), "primary"),
    texto("titular", "Titular", D.maxTitular(slot)),
    (hist.titular || "").length > D.maxTitular(slot) && h("div", { className: "ad-aviso error", textContent: "El titular es largo para este espacio: acortalo." }),
    texto("bajada", "Bajada", D.MAX_BAJADA),
    hist.foto && rango("x", "Encuadre horizontal", 0, 100, 1),
    hist.foto && rango("y", "Encuadre vertical", 0, 100, 1),
    hist.foto && rango("zoom", "Acercar", 1, 3, .05),
    campo("Ubicación (intercambia con)", mover),
    boton("Reemplazar por otra historia", () => {
      if (!confirm("¿Vaciar esta historia? Se quitan su foto y sus textos.")) return;
      ed.historias[slot] = D.historiaNueva();
      completarEspacios(); historias(); cambio();
    }));
}

function intercambiar(a, b) {
  if (a === b) return;
  const x = ed.historias[a], y = ed.historias[b] || D.historiaNueva();
  ed.historias[a] = y; ed.historias[b] = x;
  historias(); cambio();
}

// La foto queda atada a la historia (no al espacio), aunque se mueva mientras sube.
async function elegirFoto(hist, file) {
  try {
    const { full, mini } = await F.comprimir(file);
    pendientes.set(hist, { full, mini });
    await subir(hist);
  } catch (e) { aviso(e.message, true); }
}

async function subir(hist) {
  const p = pendientes.get(hist);
  if (!p) return;
  const edicion = id;
  subiendo++;
  aviso("Subiendo foto…");
  try {
    const fid = await F.subirFoto(edicion, p.full);
    if (edicion !== id || pendientes.get(hist) !== p) return; // se eligió otra o se cambió de edición
    hist.foto = { fid, mini: p.mini, x: 50, y: 50, zoom: 1 };
    fotos.set(hist, p.full);
    pendientes.delete(hist);
    sucio = true;
    aviso("Foto subida. Guardá el borrador para conservarla.");
  } catch (e) {
    aviso(`No se subió la foto: ${e.message}\nTocá «Reintentar subida».`, true);
  } finally {
    subiendo--;
    if (edicion === id) { historias(); vista(); pintarEstado(); }
  }
}

function vista() {
  const srcs = {};
  D.SLOTS.forEach((s) => {
    const hist = ed.historias[s];
    if (hist) srcs[s] = pendientes.get(hist)?.full || fotos.get(hist);
  });
  const mal = D.dibujarTapa($("vista"), ed, srcs);
  $("no-entra").textContent = mal.length ? `El texto no entra en: ${mal.map((s) => "espacio " + s[1]).join(", ")}. Acortalo.` : "";
}

// Arrastrar con mouse o dedo sobre la vista previa
function prepararArrastre() {
  let d = null;
  const v = $("vista");
  v.addEventListener("pointerdown", (e) => {
    const slot = e.target.closest?.(".tp-slot")?.dataset.slot;
    if (!$("arrastrar").checked || !slot || !ed.historias[slot]?.foto) return;
    const marco = v.querySelector(`.tp-slot.${slot} .tp-marco`).getBoundingClientRect();
    d = { slot, x: e.clientX, y: e.clientY, ini: D.encuadre(ed.historias[slot].foto), w: marco.width, h: marco.height };
    v.setPointerCapture(e.pointerId);
  });
  v.addEventListener("pointermove", (e) => {
    if (!d) return;
    const foto = ed.historias[d.slot].foto;
    const acotar = (n) => Math.round(Math.min(100, Math.max(0, n)));
    foto.x = acotar(d.ini.x - ((e.clientX - d.x) / d.w) * 100);
    foto.y = acotar(d.ini.y - ((e.clientY - d.y) / d.h) * 100);
    const img = v.querySelector(`.tp-slot.${d.slot} img`);
    if (img) D.aplicarEncuadre(img, foto);
    for (const c of ["x", "y"]) { const r = document.querySelector(`[data-enc="${d.slot}-${c}"]`); if (r) r.value = foto[c]; }
    sucio = true;
  });
  for (const ev of ["pointerup", "pointercancel"]) v.addEventListener(ev, () => { if (d) { d = null; pintarEstado(); } });
}

// ── Guardado y publicación ──
async function controlarOtraPestana() {
  const remoto = await BD.leerBorrador(id);
  if (!remoto) throw new Error("Este borrador fue eliminado en otra pestaña.");
  if (remoto.actualizadoEn !== base && !confirm("El borrador cambió desde otra pestaña o dispositivo. ¿Reemplazarlo con lo que ves acá?"))
    throw new Error("Guardado cancelado.");
}

// Copia limpia del borrador (sin undefined)
const serializar = () => JSON.parse(JSON.stringify(ed));

async function guardar() {
  await controlarOtraPestana();
  const antes = ed.actualizadoEn;
  ed.actualizadoEn = Date.now();
  try { await BD.guardarBorrador(id, serializar()); }
  catch (e) { ed.actualizadoEn = antes; throw e; }
  base = ed.actualizadoEn;
  sucio = false;
}

async function limpiar(k) {
  try { await F.limpiarFotos(k); return ""; }
  catch (e) { return `\nAviso: no se pudieron borrar fotos sobrantes de Drive (${e.message}). Se reintenta en el próximo guardado o publicación.`; }
}

const btnGuardar = () => hacer("Guardando…", async () => {
  if (pendientes.size && !confirm("Hay fotos sin subir que no se van a guardar. ¿Guardar igual?")) return "";
  await guardar();
  return "Borrador guardado." + (await limpiar(id));
});

const btnPublicar = () => hacer("Publicando…", async () => {
  if (pendientes.size) throw new Error("Hay fotos sin subir. Reintentá la subida antes de publicar.");
  const problemas = D.problemasParaPublicar(ed);
  const mal = await D.textosQueNoEntran(ed);
  mal.forEach((s) => problemas.push(`Espacio ${s[1]}: el texto no entra en este diseño.`));
  if (problemas.length) throw new Error(problemas.join("\n"));

  const [borr, pubs] = await Promise.all([BD.leerBorradores(), BD.leerPublicadas()]);
  if ([...Object.entries(borr), ...Object.entries(pubs)].some(([k, e]) => k !== id && e.numero === ed.numero))
    throw new Error(`Ya existe otro ejemplar con el número ${ed.numero}.`);

  // Se comprueba que Drive tenga todas las fotos ANTES de tocar la versión visible.
  const faltan = await F.fotosFaltantes(id, D.slotsDe(ed.diseno).map((s) => ed.historias[s].foto.fid));
  if (faltan.length) throw new Error("Faltan fotos en Drive. Volvé a subir las fotos de la tapa.");

  await controlarOtraPestana();
  const ahora = Date.now();
  const borrador = { ...serializar(), actualizadoEn: ahora, publicadaEn: ahora };
  await BD.publicar(id, borrador, D.versionPublica(ed, ahora));
  ed.actualizadoEn = ed.publicadaEn = base = ahora;
  sucio = false;
  return "Publicado." + (await limpiar(id));
});

const btnRetirar = () => hacer("Retirando…", async () => {
  if (!confirm("¿Retirar la tapa? Los usuarios dejan de verla; el borrador se conserva.")) return "";
  await controlarOtraPestana();
  const b = serializar();
  delete b.publicadaEn;
  b.actualizadoEn = Date.now();
  await BD.retirar(id, b);
  ed.publicadaEn = null;
  ed.actualizadoEn = base = b.actualizadoEn;
  sucio = false;
  return "Retirada. El borrador sigue acá.";
});

const btnEliminar = () => hacer("Eliminando…", async () => {
  if (!confirm("¿Eliminar este ejemplar, su publicación y sus fotos? No se puede deshacer desde el panel.")) return "";
  const k = id;
  await BD.eliminar(k);
  const nota = await limpiar(k);
  await mostrarLista();
  return "Ejemplar eliminado." + (nota && "\nLas fotos quedaron en Drive, en la carpeta " + k + ". Podés borrarla a mano.");
});

function volver() {
  if (subiendo || ocupado) return aviso("Esperá a que termine la operación.", true);
  if ((sucio || pendientes.size) && !confirm("Hay cambios sin guardar. ¿Salir igual?")) return;
  aviso();
  mostrarLista();
}

$("btn-nuevo").onclick = nuevo;
$("btn-volver").onclick = volver;
$("btn-guardar").onclick = btnGuardar;
$("btn-publicar").onclick = btnPublicar;
$("btn-retirar").onclick = btnRetirar;
$("btn-eliminar").onclick = btnEliminar;
$("numero").oninput = (e) => { ed.numero = parseInt(e.target.value, 10) || 0; cambio(); };
$("fecha").oninput = (e) => { ed.fecha = e.target.value; cambio(); };
$("cintillo").oninput = (e) => { ed.cintillo = e.target.value; cambio(); };
$("arrastrar").onchange = (e) => $("vista").classList.toggle("arrastre", e.target.checked);
document.querySelectorAll("[data-tab-btn]").forEach((b) => (b.onclick = () => {
  $("editor").dataset.tab = b.dataset.tabBtn;
  document.querySelectorAll("[data-tab-btn]").forEach((x) => { x.classList.toggle("primary", x === b); x.classList.toggle("secondary", x !== b); });
  vista();
}));
window.addEventListener("beforeunload", (e) => { if (sucio || subiendo || pendientes.size) e.preventDefault(); });
prepararArrastre();

onAuthStateChanged(auth, (user) => {
  if (!user || user.uid !== ADMIN_UID) { window.location.href = "/login.html"; return; }
  $("panel").classList.remove("hidden");
  mostrarLista();
});
