// ============================================================
//  BURDEL AWARDS 2026 — administración (etapa 2: configuración)
//  Archivo: games/awards-admin.js   (lo usa admin-awards.html)
// ============================================================
//  - Personas nominadas: nombre, fotografía subida a mano y vínculo opcional con un usuario.
//    Se guardan en awards/personas/{id}. Pueden NO tener cuenta en El Burdel.
//  - Categorías (normales y la especial «Burdel de Oro») en awards/admin/categorias/{id},
//    con sus nominados ordenados. Una persona puede estar en varias categorías.
//  - Solo se edita mientras la etapa es «Configuración». Las etapas (abrir/cerrar votaciones)
//    se controlan en las etapas siguientes.
//  - Del perfil de usuario solo se usan uid y nick; nunca el email.
// ============================================================

import { auth, db } from "../js/firebase-init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { ref, get, set, update, remove, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import {
  ADMIN_UID, FASES_ETIQUETA, leerFase, estructuraEditable, nuevoId, validarPersona, validarCategoria,
  leerPersonas, leerCategorias, proximoOrden, moverNominado, avisosConfiguracion, fotoDesdeArchivo,
  leerPlantel, yaCargada, fotoDesdePlantel,
  categoriasPublicables, validarApertura, armarApertura, contarVotos, armarRanking, sugerirFinalistas,
  hayEmpateEnCorte, armarFinalistas,
  armarNominados, categoriaEditable, puedeCrearCategoria, categoriasVotadas, categoriasPendientes,
  validarPublicacionNuevas, armarPublicacionNuevas,
  categoriaAmpliable, ordenarAlfabeticamente,
  personasRonda2, armarFotoDefinitiva,
  TEXTO_REINICIO_TODO, reiniciableTodo, armarReinicioTotal, armarRespaldoCompleto,
  TEXTO_PUBLICAR, contarVotos2, rankingRonda2, lideresPorVotos, aceptarGanadoresPorVotos, validarPublicacionFinal, armarPublicacionFinal, votosPorUsuario,
  TEXTO_REINICIO, reiniciable, armarReinicio, armarRespaldo, leerEdicion,
  oroEditable, personasEditable, leerFinalistas, categoriasRonda2, validarApertura2, armarApertura2, ordenarRonda2, contarParticipacion, leerRonda2, armarOroEnRonda2,
} from "./awards-datos.js";

const $ = (id) => document.getElementById(id);
function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const iniciales = (n) => { const p = String(n).trim().split(/\s+/).filter(Boolean); return ((p[0] || "?")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };

let fase = "configuracion";
let personas = [];
let categorias = [];
let usuarios = []; // [{uid, nick}]
let publicadas = new Set(); // ids de categorías ya publicadas en la primera votación (awards/ronda1)
let edicion = 1;            // número de edición de la primera votación (awards/edicion)
const formP = { editando: null, foto: null, fotoCambiada: false };
const formC = { editando: null };

const editable = () => estructuraEditable(fase);          // categorías y nominados de la 1ª votación
const personasOk = () => personasEditable(fase);           // alta/edición de personas
const oroOk = () => oroEditable(fase);                     // nominados de Burdel de Oro
const catEditable = (c) => categoriaEditable(fase, c, publicadas);   // ¿esta categoría se puede editar ahora?
const ampliable = (c) => categoriaAmpliable(fase, c, publicadas);     // publicada y con la votación abierta: se puede ampliar
const puedeNominar = (c) => (c.tipo === "oro" ? oroOk() : (catEditable(c) || ampliable(c)));   // agregar y ordenar nominados
const puedeQuitar = (c) => (c.tipo === "oro" ? oroOk() : catEditable(c));                      // quitar nominados (no si hay votos en juego)
const enVotacion = (c) => fase === "ronda1_abierta" && publicadas.has(c.id);                    // los cambios se reflejan en la votación pública
const votadas = () => categoriasVotadas(categorias, publicadas);      // categorías que están en la votación pública
const personaPorId = (id) => personas.find((p) => p.id === id) || null;
const nickDe = (uid) => (usuarios.find((u) => u.uid === uid) || {}).nick || null;

function mensaje(donde, texto, tipo) {
  const m = $(donde);
  m.textContent = texto || "";
  m.className = "aw-msg" + (tipo ? " " + tipo : "");
}

function avatar(nombre, foto, clase) {
  const a = el("span", "aw-avatar" + (clase ? " " + clase : ""));
  a.appendChild(el("span", "aw-avatar-ini", iniciales(nombre)));
  if (foto) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = foto;
    a.appendChild(img);
  }
  return a;
}

// ────────────────────────────────────────────────────────────
//  Carga de datos
// ────────────────────────────────────────────────────────────
async function cargarTodo() {
  const [fSnap, pSnap, cSnap, rSnap] = await Promise.all([
    get(ref(db, "awards/estado")),
    get(ref(db, "awards/personas")),
    get(ref(db, "awards/admin/categorias")),
    get(ref(db, "awards/ronda1")),
  ]);
  publicadas = new Set(Object.keys(rSnap.val() && typeof rSnap.val() === "object" ? rSnap.val() : {}));
  try { edicion = leerEdicion((await get(ref(db, "awards/edicion"))).val()); } catch (e) { edicion = 1; } // opcional: depende de la regla nueva
  fase = leerFase(fSnap.val());
  personas = leerPersonas(pSnap.val());
  categorias = leerCategorias(cSnap.val());
}

async function cargarUsuarios() {
  try {
    const snap = await get(ref(db, "users"));
    const raw = snap.val() || {};
    usuarios = Object.entries(raw)
      .filter(([, u]) => u && typeof u.nick === "string")
      .map(([uid, u]) => ({ uid, nick: u.nick }))
      .sort((a, b) => a.nick.localeCompare(b.nick, "es"));
  } catch (e) {
    usuarios = []; // el vínculo con usuarios es opcional: si falla, se sigue sin él
  }
  const sel = $("aw-p-uid");
  sel.textContent = "";
  const o0 = el("option", "", "— Sin cuenta / sin vincular —");
  o0.value = "";
  sel.appendChild(o0);
  for (const u of usuarios) {
    const o = el("option", "", u.nick);
    o.value = u.uid;
    sel.appendChild(o);
  }
}

// ────────────────────────────────────────────────────────────
//  Encabezado: etapa y avisos
// ────────────────────────────────────────────────────────────
function renderEstado() {
  $("aw-fase").textContent = FASES_ETIQUETA[fase];
  renderEtapa();
  const abierta1 = fase === "ronda1_abierta";
  const bloqueado = !editable();
  const bloqueoTotal = bloqueado && !oroOk() && !abierta1;
  const bq = $("aw-bloqueo");
  bq.classList.toggle("hidden", !bloqueado);
  bq.textContent = abierta1
    ? "Las categorías ya publicadas se pueden ampliar: sumar nominados, reordenarlos y cambiar su nombre u orden (se ve enseguida en la votación). No se pueden quitar nominados ni borrar la categoría, para no perder votos. También podés crear categorías nuevas y sumarlas con «Publicar categorías nuevas»."
    : bloqueoTotal
      ? "La configuración está bloqueada porque la etapa ya no es «Configuración»."
      : "Las categorías y los nominados de la primera votación están bloqueados. Todavía podés cargar personas y armar los nominados de Burdel de Oro.";
  const avisos = avisosConfiguracion(categorias, personas);
  const cont = $("aw-avisos");
  cont.textContent = "";
  cont.classList.toggle("hidden", !avisos.length || (bloqueado && !abierta1));
  for (const a of avisos) cont.appendChild(el("li", "", a));
  $("aw-resumen").textContent = `${categorias.length} categoría(s) · ${personas.length} persona(s) cargadas.`;
  $("aw-c-form").classList.toggle("aw-bloqueada", !puedeCrearCategoria(fase));
  $("aw-p-form").classList.toggle("aw-bloqueada", !personasOk());
  for (const id of ["aw-c-nombre", "aw-c-orden", "aw-c-tipo", "aw-c-guardar"]) $(id).disabled = !puedeCrearCategoria(fase);
  // Con la votación abierta solo se pueden crear categorías normales: Burdel de Oro se arma después.
  $("aw-c-tipo").querySelector('option[value="oro"]').disabled = abierta1;
  for (const id of ["aw-i-abrir", "aw-i-importar", "aw-i-marcar", "aw-p-nombre", "aw-p-uid", "aw-p-archivo", "aw-p-guardar", "aw-p-quitar-foto"]) $(id).disabled = !personasOk();
}

// ────────────────────────────────────────────────────────────
//  Personas
// ────────────────────────────────────────────────────────────
function categoriasDe(pid) {
  return categorias.filter((c) => c.nominados.some((n) => n.pid === pid));
}

function renderFormPersona() {
  const prev = $("aw-p-previa");
  prev.textContent = "";
  prev.appendChild(avatar($("aw-p-nombre").value || "?", formP.foto, "grande"));
  $("aw-p-form-titulo").textContent = formP.editando ? "Editar persona" : "Agregar persona";
  $("aw-p-guardar").textContent = formP.editando ? "Guardar cambios" : "Agregar";
  $("aw-p-cancelar").classList.toggle("hidden", !formP.editando);
  $("aw-p-quitar-foto").classList.toggle("hidden", !formP.foto);
}

function limpiarFormPersona() {
  formP.editando = null;
  formP.foto = null;
  formP.fotoCambiada = false;
  $("aw-p-nombre").value = "";
  $("aw-p-uid").value = "";
  $("aw-p-archivo").value = "";
  renderFormPersona();
}

function renderPersonas() {
  const cont = $("aw-p-lista");
  cont.textContent = "";
  const q = $("aw-p-buscar").value.trim().toLowerCase();
  const lista = personas.filter((p) => !q || p.nombre.toLowerCase().includes(q));
  if (!lista.length) {
    cont.appendChild(el("p", "aw-vacio", personas.length ? "Ninguna persona coincide con la búsqueda." : "Todavía no hay personas. Agregá la primera con el formulario."));
    return;
  }
  for (const p of lista) {
    const fila = el("div", "aw-fila");
    fila.appendChild(avatar(p.nombre, p.foto));
    const datos = el("div", "aw-datos");
    datos.appendChild(el("div", "aw-nombre", p.nombre));
    const cats = categoriasDe(p.id).map((c) => c.nombre);
    const partes = [cats.length ? `En: ${cats.join(", ")}` : "Sin categorías"];
    if (p.uid) partes.push(`Usuario: ${nickDe(p.uid) || "(no encontrado)"}`);
    if (!p.foto) partes.push("Sin foto");
    datos.appendChild(el("div", "aw-sub", partes.join(" · ")));
    fila.appendChild(datos);
    const acc = el("div", "aw-acciones");
    const be = el("button", "aw-btn", "Editar");
    be.type = "button";
    be.disabled = !personasOk();
    be.addEventListener("click", () => editarPersona(p.id));
    const bd = el("button", "aw-btn aw-btn-peligro", "Eliminar");
    bd.type = "button";
    bd.disabled = !personasOk();
    bd.addEventListener("click", () => eliminarPersona(p.id));
    acc.append(be, bd);
    fila.appendChild(acc);
    cont.appendChild(fila);
  }
}

function editarPersona(id) {
  const p = personaPorId(id);
  if (!p) return;
  formP.editando = id;
  formP.foto = p.foto;
  formP.fotoCambiada = false;
  $("aw-p-nombre").value = p.nombre;
  $("aw-p-uid").value = p.uid && usuarios.some((u) => u.uid === p.uid) ? p.uid : "";
  $("aw-p-archivo").value = "";
  renderFormPersona();
  mensaje("aw-p-msg", "");
  $("aw-p-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function onArchivoPersona(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  mensaje("aw-p-msg", "Procesando la foto...");
  try {
    formP.foto = await fotoDesdeArchivo(file);
    formP.fotoCambiada = true;
    mensaje("aw-p-msg", "Foto lista. Falta guardar.", "ok");
  } catch (err) {
    ev.target.value = "";
    mensaje("aw-p-msg", err.message || "No se pudo procesar la foto.", "error");
  }
  renderFormPersona();
}

function quitarFoto() {
  formP.foto = null;
  formP.fotoCambiada = true;
  $("aw-p-archivo").value = "";
  renderFormPersona();
}

async function guardarPersona() {
  if (!personasOk()) return;
  const nombre = $("aw-p-nombre").value;
  const err = validarPersona({ nombre });
  if (err) { mensaje("aw-p-msg", err, "error"); return; }
  const id = formP.editando || nuevoId("p");
  const cambios = { nombre: nombre.trim(), uid: $("aw-p-uid").value || null };
  if (!formP.editando || formP.fotoCambiada) cambios.foto = formP.foto || null;
  $("aw-p-guardar").disabled = true;
  try {
    await update(ref(db, `awards/personas/${id}`), cambios);
    await cargarTodo();
    limpiarFormPersona();
    renderTodo();
    mensaje("aw-p-msg", "Guardado.", "ok");
  } catch (e) {
    mensaje("aw-p-msg", errorLegible(e), "error");
  } finally {
    $("aw-p-guardar").disabled = !personasOk();
  }
}

async function eliminarPersona(id) {
  if (!personasOk()) return;
  const p = personaPorId(id);
  if (!p) return;
  const cats = categoriasDe(id);
  // Después de abrir la primera votación, quien está nominado en una categoría normal no se puede borrar.
  if (!editable() && cats.some((c) => c.tipo === "normal" && (fase !== "ronda1_abierta" || publicadas.has(c.id)))) {
    mensaje("aw-p-msg", `«${p.nombre}» figura en la primera votación y no se puede eliminar en esta etapa.`, "error");
    return;
  }
  const aviso = cats.length ? `\n\nTambién se quitará de: ${cats.map((c) => c.nombre).join(", ")}.` : "";
  if (!window.confirm(`¿Eliminar a «${p.nombre}»?${aviso}`)) return;
  const cambios = { [`awards/personas/${id}`]: null };
  for (const c of cats) cambios[`awards/admin/categorias/${c.id}/nominados/${id}`] = null;
  try {
    await update(ref(db), cambios);
    await cargarTodo();
    if (formP.editando === id) limpiarFormPersona();
    renderTodo();
    mensaje("aw-p-msg", "Persona eliminada.", "ok");
  } catch (e) {
    mensaje("aw-p-msg", errorLegible(e), "error");
  }
}

// ────────────────────────────────────────────────────────────
//  Importar desde «Armá tu equipo»
// ────────────────────────────────────────────────────────────
let plantel = null;           // null = todavía no se cargó
const marcados = new Set();   // ids del plantel tildados

async function abrirPlantel() {
  mensaje("aw-i-msg", "Cargando el plantel...");
  try {
    const snap = await get(ref(db, "armaequipo/plantel"));
    plantel = leerPlantel(snap.val());
    marcados.clear();
    $("aw-i-panel").classList.remove("hidden");
    $("aw-i-abrir").textContent = "Actualizar plantel";
    mensaje("aw-i-msg", plantel.length ? "" : "El plantel de Armá tu equipo está vacío.");
    renderPlantel();
  } catch (e) {
    mensaje("aw-i-msg", /PERMISSION_DENIED/i.test(String((e && (e.code || e.message)) || "")) ? "Sin permiso para leer el plantel de Armá tu equipo." : "No se pudo cargar el plantel.", "error");
  }
}

function renderPlantel() {
  const cont = $("aw-i-grid");
  cont.textContent = "";
  if (!plantel) return;
  const q = $("aw-i-buscar").value.trim().toLowerCase();
  for (const j of plantel.filter((x) => !q || x.nombre.toLowerCase().includes(q))) {
    const ya = yaCargada(j.nombre, personas);
    const item = el("label", "aw-i-item" + (ya ? " ya" : ""));
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.disabled = ya || !personasOk();
    cb.checked = !ya && marcados.has(j.id);
    cb.addEventListener("change", () => { if (cb.checked) marcados.add(j.id); else marcados.delete(j.id); actualizarBotonImportar(); });
    item.appendChild(cb);
    item.appendChild(avatar(j.nombre, j.foto));
    const t = el("div", "aw-i-txt", j.nombre);
    const notas = [];
    if (ya) notas.push("Ya cargada");
    if (!j.foto) notas.push("Sin foto");
    if (!j.activo) notas.push("Desactivada");
    if (notas.length) t.appendChild(el("small", "", notas.join(" · ")));
    item.appendChild(t);
    cont.appendChild(item);
  }
  actualizarBotonImportar();
}

function actualizarBotonImportar() {
  const n = [...marcados].filter((id) => plantel && plantel.some((j) => j.id === id && !yaCargada(j.nombre, personas))).length;
  $("aw-i-importar").textContent = n ? `Importar seleccionados (${n})` : "Importar seleccionados";
  $("aw-i-importar").disabled = !personasOk() || !n;
}

function marcarFaltantes() {
  if (!plantel) return;
  for (const j of plantel) if (!yaCargada(j.nombre, personas)) marcados.add(j.id);
  renderPlantel();
}

async function importarSeleccionados() {
  if (!personasOk() || !plantel) return;
  const lista = plantel.filter((j) => marcados.has(j.id) && !yaCargada(j.nombre, personas));
  if (!lista.length) return;
  $("aw-i-importar").disabled = true;
  let sinFoto = 0, hechas = 0;
  try {
    for (let i = 0; i < lista.length; i += 10) {
      const lote = lista.slice(i, i + 10);
      const cambios = {};
      for (const j of lote) {
        mensaje("aw-i-msg", `Importando ${hechas + 1} de ${lista.length}...`);
        const obj = { nombre: j.nombre };
        if (j.foto) {
          try { obj.foto = await fotoDesdePlantel(j.foto); } catch (e) { sinFoto++; }
        } else sinFoto++;
        cambios[`awards/personas/${nuevoId("p")}`] = obj;
        hechas++;
      }
      await update(ref(db), cambios);
    }
    await cargarTodo();
    marcados.clear();
    renderTodo();
    renderPlantel();
    mensaje("aw-i-msg", `Se importaron ${hechas} persona(s).` + (sinFoto ? ` ${sinFoto} quedaron sin foto: podés subirla desde «Editar».` : ""), "ok");
  } catch (e) {
    await cargarTodo().catch(() => {});
    renderTodo();
    renderPlantel();
    mensaje("aw-i-msg", errorLegible(e), "error");
  }
}

// ────────────────────────────────────────────────────────────
//  Categorías y nominados
// ────────────────────────────────────────────────────────────
function renderFormCategoria() {
  $("aw-c-form-titulo").textContent = formC.editando ? "Editar categoría" : "Agregar categoría";
  $("aw-c-guardar").textContent = formC.editando ? "Guardar cambios" : "Agregar";
  $("aw-c-cancelar").classList.toggle("hidden", !formC.editando);
}

function limpiarFormCategoria() {
  formC.editando = null;
  $("aw-c-nombre").value = "";
  $("aw-c-tipo").value = "normal";
  $("aw-c-orden").value = String(proximoOrden(categorias));
  renderFormCategoria();
}

function editarCategoria(id) {
  const c = categorias.find((x) => x.id === id);
  if (!c) return;
  formC.editando = id;
  $("aw-c-nombre").value = c.nombre;
  $("aw-c-tipo").value = c.tipo;
  $("aw-c-orden").value = String(c.orden === 9999 ? "" : c.orden);
  renderFormCategoria();
  mensaje("aw-c-msg", "");
  $("aw-c-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function guardarCategoria() {
  if (!puedeCrearCategoria(fase)) return;
  const datos = { nombre: $("aw-c-nombre").value.trim(), orden: Number($("aw-c-orden").value), tipo: $("aw-c-tipo").value };
  if ($("aw-c-orden").value.trim() === "") datos.orden = NaN;
  if (formC.editando) {
    const actual = categorias.find((x) => x.id === formC.editando);
    if (!actual || !(catEditable(actual) || ampliable(actual))) { mensaje("aw-c-msg", "Esa categoría no se puede editar en esta etapa.", "error"); return; }
    if (ampliable(actual)) datos.tipo = "normal"; // una categoría publicada sigue siendo normal
  }
  if (fase === "ronda1_abierta" && datos.tipo !== "normal") { mensaje("aw-c-msg", "Con la votación abierta solo se pueden crear categorías normales. Burdel de Oro se arma después de cerrarla.", "error"); return; }
  const err = validarCategoria(datos, categorias, formC.editando);
  if (err) { mensaje("aw-c-msg", err, "error"); return; }
  const id = formC.editando || nuevoId("c");
  $("aw-c-guardar").disabled = true;
  try {
    const actualC = formC.editando ? categorias.find((x) => x.id === formC.editando) : null;
    if (actualC && enVotacion(actualC)) {
      // Categoría ya publicada: nombre y orden se cambian en la configuración y en la votación pública a la vez.
      await update(ref(db), {
        [`awards/admin/categorias/${id}/nombre`]: datos.nombre, [`awards/admin/categorias/${id}/orden`]: datos.orden,
        [`awards/ronda1/${id}/nombre`]: datos.nombre, [`awards/ronda1/${id}/orden`]: datos.orden,
      });
    } else if (formC.editando) await update(ref(db, `awards/admin/categorias/${id}`), datos); // no toca los nominados
    else await set(ref(db, `awards/admin/categorias/${id}`), datos);
    await cargarTodo();
    limpiarFormCategoria();
    renderTodo();
    mensaje("aw-c-msg", "Guardado.", "ok");
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  } finally {
    $("aw-c-guardar").disabled = !puedeCrearCategoria(fase);
  }
}

async function eliminarCategoria(id) {
  const c = categorias.find((x) => x.id === id);
  if (!c || !catEditable(c)) return;
  if (!window.confirm(`¿Eliminar la categoría «${c.nombre}» y su lista de nominados? Las personas no se borran.`)) return;
  try {
    await remove(ref(db, `awards/admin/categorias/${id}`));
    await cargarTodo();
    if (formC.editando === id) limpiarFormCategoria();
    renderTodo();
    mensaje("aw-c-msg", "Categoría eliminada.", "ok");
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

async function agregarNominado(cid, pid) {
  const c = categorias.find((x) => x.id === cid);
  if (!c || !puedeNominar(c) || !pid || c.nominados.some((n) => n.pid === pid)) return;
  try {
    const o = proximoOrden(c.nominados);
    const cambios = { [`awards/admin/categorias/${cid}/nominados/${pid}`]: { orden: o } };
    if (enVotacion(c)) { cambios[`awards/ronda1/${cid}/nominados/${pid}`] = { orden: o }; cambios[`awards/personas/${pid}/r1`] = true; }
    await update(ref(db), cambios); // una sola escritura: configuración y votación pública a la vez
    await cargarTodo();
    renderTodo();
    mensaje("aw-c-msg", `Nominado agregado a «${c.nombre}».` + (enVotacion(c) ? " Ya se ve en la votación." : ""), "ok");
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

async function quitarNominado(cid, pid) {
  const c0 = categorias.find((x) => x.id === cid);
  if (!c0 || !puedeQuitar(c0)) return;
  try {
    await remove(ref(db, `awards/admin/categorias/${cid}/nominados/${pid}`));
    await cargarTodo();
    renderTodo();
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

async function mover(cid, pid, delta) {
  const c = categorias.find((x) => x.id === cid);
  if (!c || !puedeNominar(c)) return;
  const cambios = moverNominado(c.nominados, pid, delta);
  const ids = Object.keys(cambios);
  if (!ids.length) return;
  const mapa = {};
  for (const id of ids) {
    mapa[`awards/admin/categorias/${cid}/nominados/${id}/orden`] = cambios[id];
    if (enVotacion(c)) mapa[`awards/ronda1/${cid}/nominados/${id}/orden`] = cambios[id];
  }
  try {
    await update(ref(db), mapa);
    await cargarTodo();
    renderTodo();
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

// Ordena alfabéticamente los nominados de una o de todas las categorías (una sola escritura).
function mapaOrdenAlfabetico(c) {
  const cambios = ordenarAlfabeticamente(c.nominados, personas);
  const mapa = {};
  for (const [pid, orden] of Object.entries(cambios)) {
    mapa[`awards/admin/categorias/${c.id}/nominados/${pid}/orden`] = orden;
    if (enVotacion(c)) mapa[`awards/ronda1/${c.id}/nominados/${pid}/orden`] = orden; // se ve enseguida en la votación
  }
  return { mapa, cantidad: Object.keys(cambios).length };
}

async function ordenarAZ(ids) {
  const mapa = {};
  let categoriasCambiadas = 0;
  for (const id of ids) {
    const c = categorias.find((x) => x.id === id);
    if (!c || !puedeNominar(c)) continue;
    const r = mapaOrdenAlfabetico(c);
    if (r.cantidad) { Object.assign(mapa, r.mapa); categoriasCambiadas++; }
  }
  if (!categoriasCambiadas) { mensaje("aw-c-msg", "Ya estaban en orden alfabético.", "ok"); return; }
  try {
    await update(ref(db), mapa); // una sola escritura: se ordenan todas o ninguna
    await cargarTodo();
    renderTodo();
    mensaje("aw-c-msg", `Ordenado alfabéticamente (${categoriasCambiadas} categoría${categoriasCambiadas === 1 ? "" : "s"}).`, "ok");
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

const ordenarCategoria = (cid) => ordenarAZ([cid]);
const ordenarTodas = () => ordenarAZ(categorias.map((c) => c.id));

// Panel para tildar varias personas y agregarlas juntas a una categoría.
function panelVarios(c, libres) {
  const box = el("div", "aw-varios");
  const buscar = document.createElement("input");
  buscar.type = "search";
  buscar.className = "aw-input";
  buscar.placeholder = "Buscar persona...";
  buscar.autocomplete = "off";
  const grid = el("div", "aw-i-grid");
  const marcados = new Set();
  const btn = el("button", "aw-btn aw-btn-primario", "Agregar seleccionados");
  btn.type = "button";
  const actualizar = () => {
    btn.textContent = marcados.size ? `Agregar seleccionados (${marcados.size})` : "Agregar seleccionados";
    btn.disabled = !marcados.size || !puedeNominar(c);
  };
  const items = [];
  for (const p of libres) {
    const item = el("label", "aw-i-item");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.addEventListener("change", () => { if (cb.checked) marcados.add(p.id); else marcados.delete(p.id); actualizar(); });
    item.appendChild(cb);
    item.appendChild(avatar(p.nombre, p.foto));
    item.appendChild(el("div", "aw-i-txt", p.nombre));
    items.push({ p, item, cb });
    grid.appendChild(item);
  }
  const visible = ({ p }) => { const q = buscar.value.trim().toLowerCase(); return !q || p.nombre.toLowerCase().includes(q); };
  buscar.addEventListener("input", () => { for (const it of items) it.item.style.display = visible(it) ? "" : "none"; });
  const bt = el("button", "aw-btn", "Marcar todos");
  bt.type = "button";
  bt.addEventListener("click", () => { for (const it of items) if (visible(it)) { it.cb.checked = true; marcados.add(it.p.id); } actualizar(); });
  const bn = el("button", "aw-btn", "Desmarcar todo");
  bn.type = "button";
  bn.addEventListener("click", () => { for (const it of items) it.cb.checked = false; marcados.clear(); actualizar(); });
  btn.addEventListener("click", () => agregarVarios(c.id, [...marcados]));
  const fila = el("div", "aw-botones");
  fila.append(bt, bn, btn);
  box.append(buscar, grid, fila);
  actualizar();
  return box;
}

async function agregarVarios(cid, pids) {
  const c = categorias.find((x) => x.id === cid);
  if (!c || !puedeNominar(c) || !pids.length) return;
  const { cambios, cantidad } = armarNominados(c, pids, personas, enVotacion(c));
  if (!cantidad) return;
  try {
    await update(ref(db), cambios); // una sola escritura: se agregan todos o ninguno
    await cargarTodo();
    renderTodo();
    mensaje("aw-c-msg", `Se agregaron ${cantidad} nominado(s) a «${c.nombre}».`, "ok");
  } catch (e) {
    mensaje("aw-c-msg", errorLegible(e), "error");
  }
}

// Categorías con la lista de nominados desplegada (por defecto todas ocultas, para que la página no se haga larguísima).
const expandidas = new Set();

function renderCategorias() {
  const cont = $("aw-c-lista");
  cont.textContent = "";
  if (!categorias.length) {
    cont.appendChild(el("p", "aw-vacio", "Todavía no hay categorías. Agregá la primera con el formulario."));
    return;
  }
  for (const c of categorias) {
    const caja = el("section", "aw-cat" + (c.tipo === "oro" ? " oro" : ""));
    const cab = el("div", "aw-cat-cab");
    const tit = el("div", "aw-cat-tit");
    tit.appendChild(el("span", "aw-cat-nombre", c.nombre));
    if (c.tipo === "oro") tit.appendChild(el("span", "aw-badge", "Solo 2ª votación"));
    else if (fase === "ronda1_abierta") tit.appendChild(el("span", "aw-badge" + (publicadas.has(c.id) ? "" : " gris"), publicadas.has(c.id) ? "Publicada" : "Sin publicar"));
    tit.appendChild(el("span", "aw-sub", `Orden ${c.orden === 9999 ? "—" : c.orden} · ${c.nominados.length} nominado(s)`));
    cab.appendChild(tit);
    const acc = el("div", "aw-acciones");
    const be = el("button", "aw-btn", "Editar");
    be.type = "button";
    be.disabled = !(catEditable(c) || ampliable(c));
    be.addEventListener("click", () => editarCategoria(c.id));
    const bd = el("button", "aw-btn aw-btn-peligro", "Eliminar");
    bd.type = "button";
    bd.disabled = !catEditable(c);
    bd.addEventListener("click", () => eliminarCategoria(c.id));
    acc.append(be, bd);
    cab.appendChild(acc);
    caja.appendChild(cab);

    const abierta = expandidas.has(c.id);
    if (c.nominados.length) {
      const barra = el("div", "aw-nom-barra");
      const bt = el("button", "aw-btn", abierta ? "Ocultar nominados" : `Ver nominados (${c.nominados.length})`);
      bt.type = "button";
      bt.addEventListener("click", () => { if (abierta) expandidas.delete(c.id); else expandidas.add(c.id); renderCategorias(); });
      barra.appendChild(bt);
      if (c.nominados.length >= 2) {
        const ba = el("button", "aw-btn", "Ordenar A-Z");
        ba.type = "button";
        ba.title = "Ordenar los nominados por orden alfabético";
        ba.disabled = !puedeNominar(c);
        ba.addEventListener("click", () => ordenarCategoria(c.id));
        barra.appendChild(ba);
      }
      if (!abierta) {
        // Con la lista oculta se ve una tira de fotos para reconocer de un vistazo quiénes están.
        const tira = el("div", "aw-tira");
        for (const n of c.nominados.slice(0, 12)) { const p = personaPorId(n.pid); tira.appendChild(avatar(p ? p.nombre : "?", p ? p.foto : null, "mini")); }
        if (c.nominados.length > 12) tira.appendChild(el("span", "aw-sub", `+${c.nominados.length - 12}`));
        barra.appendChild(tira);
      }
      caja.appendChild(barra);
    }
    const lista = el("div", "aw-lista");
    if (!c.nominados.length) lista.appendChild(el("p", "aw-vacio", "Sin nominados todavía."));
    c.nominados.forEach((n, i) => {
      const p = personaPorId(n.pid);
      const fila = el("div", "aw-fila chica");
      fila.appendChild(avatar(p ? p.nombre : "?", p ? p.foto : null));
      const datos = el("div", "aw-datos");
      datos.appendChild(el("div", "aw-nombre", p ? p.nombre : "(persona eliminada)"));
      fila.appendChild(datos);
      const a2 = el("div", "aw-acciones");
      const bs = el("button", "aw-btn aw-btn-mini", "↑");
      bs.type = "button";
      bs.title = "Subir";
      bs.disabled = !puedeNominar(c) || i === 0;
      bs.addEventListener("click", () => mover(c.id, n.pid, -1));
      const bb = el("button", "aw-btn aw-btn-mini", "↓");
      bb.type = "button";
      bb.title = "Bajar";
      bb.disabled = !puedeNominar(c) || i === c.nominados.length - 1;
      bb.addEventListener("click", () => mover(c.id, n.pid, 1));
      const bq = el("button", "aw-btn aw-btn-mini aw-btn-peligro", "✕");
      bq.type = "button";
      bq.title = "Quitar de la categoría";
      bq.disabled = !puedeQuitar(c);
      bq.addEventListener("click", () => quitarNominado(c.id, n.pid));
      a2.append(bs, bb, bq);
      fila.appendChild(a2);
      lista.appendChild(fila);
    });
    if (abierta || !c.nominados.length) caja.appendChild(lista);

    // Agregar nominado: solo personas que todavía no están en esta categoría.
    const libres = personas.filter((p) => !c.nominados.some((n) => n.pid === p.id));
    const add = el("div", "aw-agregar");
    const sel = el("select", "aw-input");
    sel.disabled = !puedeNominar(c) || !libres.length;
    const o0 = el("option", "", libres.length ? "Agregar nominado..." : "No quedan personas para agregar");
    o0.value = "";
    sel.appendChild(o0);
    for (const p of libres) {
      const o = el("option", "", p.nombre);
      o.value = p.id;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => { if (sel.value) agregarNominado(c.id, sel.value); });
    add.appendChild(sel);
    if (libres.length) {
      const bv = el("button", "aw-btn", "Agregar varios...");
      bv.type = "button";
      bv.disabled = !puedeNominar(c);
      const panel = panelVarios(c, libres);
      panel.classList.add("hidden");
      bv.addEventListener("click", () => panel.classList.toggle("hidden"));
      add.appendChild(bv);
      caja.appendChild(add);
      caja.appendChild(panel);
    } else {
      caja.appendChild(add);
    }
    cont.appendChild(caja);
  }
}

// ────────────────────────────────────────────────────────────
//  Control de etapas (todo manual; nada avanza solo)
// ────────────────────────────────────────────────────────────
const AYUDA_ETAPA = {
  configuracion: "Cargá categorías, personas y nominados. Cuando estés listo, abrí la primera votación pública.",
  ronda1_abierta: "La votación pública está abierta: cualquiera con el enlace puede votar. Si creás categorías nuevas, publicalas cuando estén listas: quienes ya votaron conservan sus votos. Cerrala cuando quieras.",
  ronda1_cerrada: "La votación pública está cerrada. Revisá los votos en la pestaña «1ª votación», elegí los finalistas de cada categoría y confirmalos.",
  finalistas_definidos: "Finalistas definidos. Armá los nominados de Burdel de Oro en la pestaña «Categorías» y revisá la pestaña «2ª votación». Cuando estés listo, abrí la segunda votación (solo usuarios registrados).",
  ronda2_abierta: "Segunda votación abierta: solo la ven y la votan los usuarios registrados, desde su panel. Cerrala cuando quieras.",
  ronda2_cerrada: "Segunda votación cerrada. Los resultados siguen secretos: solo vos podés verlos. Elegí el ganador oficial de cada categoría en la pestaña «Resultados» y, después del vivo, publicalos desde ahí.",
  publicado: "Resultados publicados: los usuarios registrados ya ven a los ganadores en su panel. Si fue un error, podés retirar la publicación en la pestaña «Resultados».",
};

function botonEtapa(texto, fn, clase) {
  const b = el("button", "aw-btn " + (clase || ""), texto);
  b.type = "button";
  b.addEventListener("click", async () => {
    for (const x of document.querySelectorAll("#aw-etapa-acciones button")) x.disabled = true;
    try { await fn(); } finally { renderEtapa(); }
  });
  return b;
}

function renderEtapa() {
  const cont = $("aw-etapa-acciones");
  cont.textContent = "";
  $("aw-etapa-ayuda").textContent = AYUDA_ETAPA[fase] || "";
  if (fase === "configuracion") cont.appendChild(botonEtapa("Abrir primera votación", abrirPrimera, "aw-btn-primario"));
  else if (fase === "ronda1_abierta") {
    const pend = categoriasPendientes(categorias, publicadas).length;
    if (pend) cont.appendChild(botonEtapa(`Publicar categorías nuevas (${pend})`, publicarNuevas, "aw-btn-primario"));
    cont.appendChild(botonEtapa("Cerrar primera votación", cerrarPrimera, pend ? "" : "aw-btn-primario"));
  }
  else if (fase === "ronda1_cerrada") {
    cont.appendChild(botonEtapa("Reabrir primera votación", reabrirPrimera));
    cont.appendChild(botonEtapa("Confirmar finalistas", confirmarFinalistas, "aw-btn-primario"));
  } else if (fase === "finalistas_definidos") {
    cont.appendChild(botonEtapa("Volver a editar finalistas", volverAEditar));
    cont.appendChild(botonEtapa("Abrir segunda votación", abrirSegunda, "aw-btn-primario"));
  } else if (fase === "ronda2_abierta") cont.appendChild(botonEtapa("Cerrar segunda votación", cerrarSegunda, "aw-btn-primario"));
  else if (fase === "ronda2_cerrada") cont.appendChild(botonEtapa("Reabrir segunda votación", reabrirSegunda));
}

async function abrirPrimera() {
  if (fase !== "configuracion") return;
  const v = validarApertura(categorias, personas);
  if (v.error) { mensaje("aw-etapa-msg", v.error, "error"); return; }
  const n = categoriasPublicables(categorias).length; // al abrir se publican todas las que tengan nominados
  const texto = `Vas a ABRIR la primera votación pública con ${n} categoría(s).\n\n` + (v.avisos.length ? v.avisos.map((a) => "• " + a).join("\n") + "\n\n" : "") +
    "Las categorías publicadas quedarán bloqueadas, pero después vas a poder sumar categorías nuevas. ¿Abrir ahora?";
  if (!window.confirm(texto)) return;
  try {
    await update(ref(db), armarApertura(categorias).cambios); // una sola escritura: todo o nada
    fase = "ronda1_abierta";
    await cargarTodo();
    mensaje("aw-etapa-msg", "Primera votación abierta. Compartí el enlace de la pestaña «1ª votación».", "ok");
    renderTodo();
  } catch (e) {
    mensaje("aw-etapa-msg", errorLegible(e), "error");
  }
}

async function publicarNuevas() {
  if (fase !== "ronda1_abierta") return;
  const v = validarPublicacionNuevas(categorias, personas, publicadas);
  if (v.error) { mensaje("aw-etapa-msg", v.error, "error"); return; }
  const pub = armarPublicacionNuevas(categorias, publicadas);
  const nombres = categoriasPendientes(categorias, publicadas).map((c) => `• ${c.nombre} (${c.nominados.length} nominados)`);
  const texto = "Vas a sumar a la votación pública:\n" + nombres.join("\n") + "\n\n" + (v.avisos.length ? v.avisos.map((a) => "• " + a).join("\n") + "\n\n" : "") +
    "Quienes ya votaron conservan sus votos. Una vez publicadas, estas categorías quedan bloqueadas. ¿Publicar?";
  if (!window.confirm(texto)) return;
  try {
    await update(ref(db), pub.cambios); // una sola escritura: se publican todas o ninguna; no cambia la etapa
    await cargarTodo();
    mensaje("aw-etapa-msg", `Se publicaron ${pub.ids.length} categoría(s). Aparecen solas en la página de votación.`, "ok");
    renderTodo();
  } catch (e) {
    mensaje("aw-etapa-msg", errorLegible(e), "error");
  }
}

async function cerrarPrimera() {
  if (fase !== "ronda1_abierta") return;
  const sinPublicar = categoriasPendientes(categorias, publicadas);
  const aviso = sinPublicar.length ? `\n\nATENCIÓN: hay categorías sin publicar que NO se votarán: ${sinPublicar.map((c) => c.nombre).join(", ")}.` : "";
  if (!window.confirm("¿Cerrar la primera votación? Nadie podrá votar más (podés reabrirla después si hace falta)." + aviso)) return;
  try {
    await set(ref(db, "awards/estado"), "ronda1_cerrada"); // primero se cierra, después se cuenta
    fase = "ronda1_cerrada";
    renderTodo();
  } catch (e) {
    mensaje("aw-etapa-msg", errorLegible(e), "error");
    return;
  }
  try {
    votacion.cargado = false; // la selección de finalistas se vuelve a leer al abrir la pestaña
    await cargarVotos();
    await guardarSnapshot();
    mensaje("aw-etapa-msg", "Votación cerrada y votos contabilizados. Elegí los finalistas en la pestaña «1ª votación».", "ok");
  } catch (e) {
    mensaje("aw-etapa-msg", "La votación quedó cerrada, pero falló el conteo. Usá «Actualizar conteo» en la pestaña «1ª votación».", "error");
  }
  renderTodo();
  mostrarTab("votacion");
}

async function reabrirPrimera() {
  if (fase !== "ronda1_cerrada") return;
  if (!window.confirm("¿Reabrir la primera votación? Volverá a aceptar votos del público.")) return;
  try {
    await set(ref(db, "awards/estado"), "ronda1_abierta");
    fase = "ronda1_abierta";
    mensaje("aw-etapa-msg", "Primera votación reabierta.", "ok");
    renderTodo();
  } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); }
}

async function volverAEditar() {
  if (fase !== "finalistas_definidos") return;
  if (!window.confirm("¿Volver a editar los finalistas? Los ya elegidos se conservan.")) return;
  try {
    await set(ref(db, "awards/estado"), "ronda1_cerrada");
    fase = "ronda1_cerrada";
    mensaje("aw-etapa-msg", "Podés editar los finalistas de nuevo.", "ok");
    renderTodo();
    cargarVotacion(true);
  } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); }
}

// ────────────────────────────────────────────────────────────
//  Primera votación: conteo, ranking y elección de finalistas
// ────────────────────────────────────────────────────────────
let votacion = { conteo: null, seleccion: {}, cargado: false };

async function cargarVotos() {
  const snap = await get(ref(db, "awards/votos1")); // lectura de la colección completa (solo admin)
  votacion.conteo = contarVotos(snap.val(), votadas());
}

async function guardarSnapshot() {
  const cats = {};
  let total = 0;
  for (const [cid, d] of Object.entries(votacion.conteo || {})) { cats[cid] = { total: d.total, conteo: d.conteo }; total += d.total; }
  await set(ref(db, "awards/resultados/ronda1"), { total, categorias: cats, cerradoEn: serverTimestamp() });
}

async function cargarVotacion(forzar) {
  if (fase === "configuracion") { renderVotacion(); return; }
  if (votacion.cargado && !forzar && fase !== "ronda1_abierta") { renderVotacion(); return; }
  mensaje("aw-v-msg", "Leyendo los votos...");
  try {
    await cargarVotos();
    const sel = await get(ref(db, "awards/admin/seleccion"));
    votacion.seleccion = {};
    const raw = sel.val() || {};
    for (const [cid, v] of Object.entries(raw)) if (v && typeof v === "object") votacion.seleccion[cid] = new Set(Object.keys(v));
    votacion.cargado = true;
    mensaje("aw-v-msg", "");
  } catch (e) {
    mensaje("aw-v-msg", errorLegible(e), "error");
  }
  renderVotacion();
}

function seleccionEfectiva(cat, ranking) {
  const guardada = votacion.seleccion[cat.id];
  return guardada && guardada.size ? guardada : new Set(sugerirFinalistas(ranking, 3));
}

async function alternarFinalista(cat, ranking, pid, marcado) {
  if (fase !== "ronda1_cerrada") return;
  const nueva = new Set(seleccionEfectiva(cat, ranking));
  if (marcado) nueva.add(pid); else nueva.delete(pid);
  const obj = {};
  for (const id of nueva) obj[id] = true;
  try {
    if (nueva.size) await set(ref(db, `awards/admin/seleccion/${cat.id}`), obj);
    else await remove(ref(db, `awards/admin/seleccion/${cat.id}`));
    votacion.seleccion[cat.id] = nueva;
    mensaje("aw-v-msg", "");
  } catch (e) {
    mensaje("aw-v-msg", errorLegible(e), "error");
  }
  renderVotacion();
}

async function usarSugerencia() {
  if (fase !== "ronda1_cerrada") return;
  if (!window.confirm("¿Descartar tu selección y usar la sugerencia del sistema (3 más votados y empates) en todas las categorías?")) return;
  try {
    await remove(ref(db, "awards/admin/seleccion"));
    votacion.seleccion = {};
    renderVotacion();
  } catch (e) { mensaje("aw-v-msg", errorLegible(e), "error"); }
}

function copiarEnlace() {
  const inp = $("aw-v-enlace");
  inp.select();
  try { navigator.clipboard.writeText(inp.value); mensaje("aw-v-msg", "Enlace copiado.", "ok"); } catch (e) { document.execCommand && document.execCommand("copy"); }
}

function renderVotacion() {
  renderReinicio();
  const lista = $("aw-v-lista");
  lista.textContent = "";
  const abierta = fase === "ronda1_abierta", cerrada = fase === "ronda1_cerrada", definidos = fase === "finalistas_definidos";
  $("aw-v-sugerir").classList.toggle("hidden", !cerrada);
  $("aw-v-actualizar").classList.toggle("hidden", fase === "configuracion");
  const estados = {
    configuracion: "Todavía no se abrió la primera votación. El enlace de abajo mostrará un aviso hasta que la abras.",
    ronda1_abierta: "Abierta. Estos números son solo para vos: los visitantes no ven ningún conteo.",
    ronda1_cerrada: "Cerrada. Tildá los finalistas de cada categoría (pueden ser 3, 4, 5 o más) y después confirmalos arriba.",
    finalistas_definidos: "Finalistas confirmados. Para cambiarlos, usá «Volver a editar finalistas».",
  };
  $("aw-v-estado").textContent = estados[fase] || "La primera votación ya terminó.";
  if (fase === "configuracion" || !votacion.conteo) return;
  const pubs = votadas();
  let totalVotos = 0;
  for (const c of pubs) totalVotos += (votacion.conteo[c.id] || { total: 0 }).total;
  lista.appendChild(el("p", "aw-resumen", `${totalVotos} voto(s) en total en ${pubs.length} categoría(s).`));
  for (const c of pubs) {
    const datos = votacion.conteo[c.id] || { total: 0, conteo: {} };
    const ranking = armarRanking(c, datos);
    const sel = seleccionEfectiva(c, ranking);
    const caja = el("section", "aw-rk-cat");
    const cab = el("div", "aw-rk-cab");
    cab.appendChild(el("span", "aw-cat-nombre", c.nombre));
    cab.appendChild(el("span", "aw-sub", `${datos.total} voto(s)` + ((cerrada || definidos) ? ` · ${sel.size} finalista(s)` : "")));
    caja.appendChild(cab);
    if ((cerrada || definidos) && hayEmpateEnCorte(ranking, 3)) {
      const corte = ranking[2].votos;
      const empatados = ranking.filter((r) => r.votos === corte).map((r) => (personaPorId(r.pid) || { nombre: "?" }).nombre);
      caja.appendChild(el("div", "aw-empate", `Empate en el puesto 3 con ${corte} voto(s): ${empatados.join(", ")}. Decidí vos quién pasa.`));
    }
    const maximo = ranking.length ? Math.max(1, ranking[0].votos) : 1;
    for (const r of ranking) {
      const p = personaPorId(r.pid);
      const fila = el("div", "aw-rk" + ((cerrada || definidos) && sel.has(r.pid) ? " sel" : ""));
      fila.appendChild(el("div", "aw-rk-pos", String(r.puesto)));
      fila.appendChild(avatar(p ? p.nombre : "?", p ? p.foto : null));
      const d = el("div", "aw-datos");
      d.appendChild(el("div", "aw-nombre", p ? p.nombre : "(persona eliminada)"));
      const barra = el("div", "aw-rk-barra");
      const i = document.createElement("i");
      i.style.width = Math.round((r.votos / maximo) * 100) + "%";
      barra.appendChild(i);
      d.appendChild(barra);
      fila.appendChild(d);
      fila.appendChild(el("div", "aw-rk-num", `${r.votos} · ${r.pct}%`));
      if (cerrada || definidos) {
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = sel.has(r.pid);
        cb.disabled = !cerrada;
        cb.title = "Finalista";
        cb.addEventListener("change", () => alternarFinalista(c, ranking, r.pid, cb.checked));
        fila.appendChild(cb);
      }
      caja.appendChild(fila);
    }
    lista.appendChild(caja);
  }
}

async function confirmarFinalistas() {
  if (fase !== "ronda1_cerrada") return;
  if (!votacion.cargado) await cargarVotacion(true);
  const pubs = votadas();
  const finalistas = {};
  const resumen = [];
  for (const c of pubs) {
    const ranking = armarRanking(c, votacion.conteo[c.id] || { total: 0, conteo: {} });
    const sel = seleccionEfectiva(c, ranking);
    if (sel.size < 2) { mensaje("aw-etapa-msg", `«${c.nombre}» necesita al menos 2 finalistas (tiene ${sel.size}).`, "error"); return; }
    finalistas[c.id] = armarFinalistas(ranking, sel);
    resumen.push(`• ${c.nombre}: ${sel.size}`);
  }
  if (!window.confirm("Finalistas por categoría:\n" + resumen.join("\n") + "\n\n¿Confirmar? Todavía no se abre ninguna votación nueva.")) return;
  try {
    await update(ref(db), { "awards/admin/finalistas": finalistas, "awards/estado": "finalistas_definidos" });
    fase = "finalistas_definidos";
    mensaje("aw-etapa-msg", "Finalistas confirmados.", "ok");
    renderTodo();
  } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); }
}

// ────────────────────────────────────────────────────────────
//  Reiniciar la primera votación (la segunda es la definitiva y no se reinicia)
// ────────────────────────────────────────────────────────────
function renderReinicio() {
  const visible = reiniciable(fase);
  $("aw-reinicio").classList.toggle("hidden", !visible);
  if (!visible) return;
  $("aw-r-boton").disabled = $("aw-r-texto").value.trim() !== TEXTO_REINICIO;
}

async function datosParaRespaldo() {
  const leer = async (ruta) => { try { return (await get(ref(db, ruta))).val(); } catch (e) { return null; } };
  const [votos1, resultados1, seleccion, finalistasRaw, ronda1] = await Promise.all([
    leer("awards/votos1"), leer("awards/resultados/ronda1"), leer("awards/admin/seleccion"), leer("awards/admin/finalistas"), leer("awards/ronda1"),
  ]);
  return armarRespaldo({ fase, edicion, votos1, resultados1, seleccion, finalistas: finalistasRaw, ronda1 });
}

function descargarJSON(objeto, nombre) {
  const blob = new Blob([JSON.stringify(objeto, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const nombreRespaldo = () => `respaldo-awards-primera-votacion-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;

async function descargarRespaldo() {
  mensaje("aw-r-msg", "Preparando el respaldo...");
  try {
    descargarJSON(await datosParaRespaldo(), nombreRespaldo());
    mensaje("aw-r-msg", "Respaldo descargado.", "ok");
  } catch (e) { mensaje("aw-r-msg", errorLegible(e), "error"); }
}

async function reiniciarPrimera() {
  if (!reiniciable(fase)) return;
  if ($("aw-r-texto").value.trim() !== TEXTO_REINICIO) return;
  if (!window.confirm("ÚLTIMA CONFIRMACIÓN\n\nSe borrarán los votos de la primera votación, el conteo y los finalistas elegidos, y el sistema volverá a «Configuración».\nSe conservan las categorías, los nominados, las personas y las fotos.\n\nAntes se descargará un respaldo de los votos. ¿Reiniciar?")) return;
  $("aw-r-boton").disabled = true;
  mensaje("aw-r-msg", "Descargando el respaldo...");
  try {
    descargarJSON(await datosParaRespaldo(), nombreRespaldo());
    mensaje("aw-r-msg", "Reiniciando...");
    const pids = personas.map((x) => x.id);
    await update(ref(db), armarReinicio(pids, edicion + 1)); // una sola escritura: se hace todo o no se hace nada
    fase = "configuracion";
    votacion = { conteo: null, seleccion: {}, cargado: false };
    finalistas = {};
    participacion = null;
    $("aw-r-texto").value = "";
    await cargarTodo();
    renderTodo();
    mensaje("aw-etapa-msg", "Primera votación reiniciada. Ya podés editar la configuración y volver a abrirla.", "ok");
    mensaje("aw-r-msg", "");
    mostrarTab("categorias");
  } catch (e) {
    const permiso = /PERMISSION_DENIED/i.test(String((e && (e.code || e.message)) || ""));
    mensaje("aw-r-msg", permiso ? "No se pudo reiniciar (no se borró nada). ¿Publicaste las reglas nuevas de Firebase (edición y borrado de votos)?" : errorLegible(e), "error");
    renderReinicio();
  }
}

// ────────────────────────────────────────────────────────────
//  Reiniciar TODO (primera y segunda votación)
// ────────────────────────────────────────────────────────────
function renderReinicioTodo() {
  const visible = reiniciableTodo(fase);
  $("aw-reinicio-todo").classList.toggle("hidden", !visible);
  if (!visible) return;
  $("aw-rt-boton").disabled = $("aw-rt-texto").value.trim() !== TEXTO_REINICIO_TODO;
}

async function datosParaRespaldoCompleto() {
  const leer = async (ruta) => { try { return (await get(ref(db, ruta))).val(); } catch (e) { return null; } };
  const [votos1, votos2, resultados, publicados, finalistasRaw, seleccion, ronda1, ronda2] = await Promise.all([
    leer("awards/votos1"), leer("awards/votos2"), leer("awards/resultados"), leer("awards/publicados"),
    leer("awards/admin/finalistas"), leer("awards/admin/seleccion"), leer("awards/ronda1"), leer("awards/ronda2"),
  ]);
  return { votos2, datos: armarRespaldoCompleto({ fase, edicion, votos1, votos2, resultados, publicados, finalistas: finalistasRaw, seleccion, ronda1, ronda2 }) };
}

const nombreRespaldoCompleto = () => `respaldo-completo-awards-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;

async function descargarRespaldoCompleto() {
  mensaje("aw-rt-msg", "Preparando el respaldo...");
  try {
    descargarJSON((await datosParaRespaldoCompleto()).datos, nombreRespaldoCompleto());
    mensaje("aw-rt-msg", "Respaldo descargado.", "ok");
  } catch (e) { mensaje("aw-rt-msg", errorLegible(e), "error"); }
}

async function reiniciarTodo() {
  if (!reiniciableTodo(fase)) return;
  if ($("aw-rt-texto").value.trim() !== TEXTO_REINICIO_TODO) return;
  if (!window.confirm("ÚLTIMA CONFIRMACIÓN\n\nSe borrarán los votos de la primera Y de la segunda votación, los resultados, los ganadores oficiales y lo publicado, y el sistema volverá a «Configuración».\nSe conservan las categorías, los nominados, las personas y las fotos.\n\nAntes se descargará un respaldo completo. ¿Reiniciar todo?")) return;
  $("aw-rt-boton").disabled = true;
  try {
    if (fase === "ronda2_abierta") {
      // Primero se cierra la votación: así no puede entrar ningún voto nuevo mientras se borra.
      mensaje("aw-rt-msg", "Cerrando la segunda votación...");
      await set(ref(db, "awards/estado"), "ronda2_cerrada");
      fase = "ronda2_cerrada";
    }
    mensaje("aw-rt-msg", "Descargando el respaldo...");
    const { votos2, datos } = await datosParaRespaldoCompleto();
    descargarJSON(datos, nombreRespaldoCompleto());
    mensaje("aw-rt-msg", "Reiniciando...");
    await update(ref(db), armarReinicioTotal(personas.map((x) => x.id), votos2, edicion + 1)); // una sola escritura: todo o nada
    fase = "configuracion";
    votacion = { conteo: null, seleccion: {}, cargado: false };
    res = { conteo: null, votosRaw: null, oficiales: {}, cargado: false };
    finalistas = {};
    fotosDef = new Set();
    participacion = null;
    $("aw-rt-texto").value = "";
    await cargarTodo();
    renderTodo();
    mensaje("aw-etapa-msg", "Todo reiniciado. El sistema volvió a «Configuración».", "ok");
    mensaje("aw-rt-msg", "");
    mostrarTab("categorias");
  } catch (e) {
    const permiso = /PERMISSION_DENIED/i.test(String((e && (e.code || e.message)) || ""));
    mensaje("aw-rt-msg", permiso ? "No se pudo reiniciar (no se borró nada). ¿Publicaste las reglas de Firebase más recientes?" : errorLegible(e), "error");
    renderTodo();
  }
}

// ────────────────────────────────────────────────────────────
//  Segunda votación (solo usuarios registrados)
// ────────────────────────────────────────────────────────────
let finalistas = {};   // awards/admin/finalistas ya leído
let fotosDef = new Set(); // personas a las que ya se les cargó la foto definitiva (awards/admin/fotosDefinitivas)
let participacion = null;

async function cargarFinalistas() {
  const snap = await get(ref(db, "awards/admin/finalistas"));
  finalistas = leerFinalistas(snap.val());
}

const nombrePersonaChico = (pid) => (personaPorId(pid) || { nombre: "?" }).nombre;

async function abrirSegunda() {
  if (fase !== "finalistas_definidos") return;
  try { await cargarFinalistas(); } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); return; }
  const v = validarApertura2(categorias, personas, finalistas);
  if (v.error) { mensaje("aw-etapa-msg", v.error, "error"); return; }
  const cats = ordenarRonda2(categoriasRonda2(categorias, finalistas));
  try { fotosDef = new Set(Object.keys((await get(ref(db, "awards/admin/fotosDefinitivas"))).val() || {})); } catch (e) { fotosDef = new Set(); }
  const sinFoto = personasRonda2(categorias, finalistas).filter((g) => !fotosDef.has(g.id)).map((g) => nombrePersonaChico(g.id));
  if (sinFoto.length) v.avisos.push(`Falta cargar la foto definitiva de ${sinFoto.length} persona(s): ${sinFoto.slice(0, 8).join(", ")}${sinFoto.length > 8 ? "…" : ""}.`);
  const texto = "Vas a ABRIR la segunda votación (solo usuarios registrados) con:\n" + cats.map((c) => `• ${c.nombre}: ${c.finalistas.length}`).join("\n") + "\n\n" +
    (v.avisos.length ? v.avisos.map((a) => "• " + a).join("\n") + "\n\n" : "") +
    "Cada usuario tendrá un voto por categoría que no podrá cambiar. Los resultados seguirán secretos. ¿Abrir ahora?";
  if (!window.confirm(texto)) return;
  try {
    await update(ref(db), armarApertura2(categorias, finalistas).cambios); // una sola escritura: todo o nada
    fase = "ronda2_abierta";
    await cargarTodo();
    mensaje("aw-etapa-msg", "Segunda votación abierta. Los usuarios registrados la ven en su panel.", "ok");
    renderTodo();
  } catch (e) {
    mensaje("aw-etapa-msg", errorLegible(e), "error");
  }
}

async function cerrarSegunda() {
  if (fase !== "ronda2_abierta") return;
  if (!window.confirm("¿Cerrar la segunda votación? Nadie podrá votar más. Los resultados siguen secretos (podés reabrirla después si hace falta).")) return;
  try {
    await set(ref(db, "awards/estado"), "ronda2_cerrada");
    fase = "ronda2_cerrada";
    mensaje("aw-etapa-msg", "Segunda votación cerrada.", "ok");
    renderTodo();
    cargarVotacion2(true);
  } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); }
}

async function reabrirSegunda() {
  if (fase !== "ronda2_cerrada") return;
  if (!window.confirm("¿Reabrir la segunda votación? Los usuarios volverán a poder votar en lo que les falte.")) return;
  try {
    await set(ref(db, "awards/estado"), "ronda2_abierta");
    fase = "ronda2_abierta";
    mensaje("aw-etapa-msg", "Segunda votación reabierta.", "ok");
    renderTodo();
  } catch (e) { mensaje("aw-etapa-msg", errorLegible(e), "error"); }
}

// Suma Burdel de Oro (todos los participantes) a la segunda votación que ya está abierta.
async function sumarOroEnVotacion(opciones = {}) {
  if (fase !== "ronda2_abierta") return;
  const btn = $("aw-v2-oro-btn");
  btn.disabled = true;
  mensaje("aw-v2-oro-msg", "Revisando...");
  try {
    await cargarTodo();
    if (fase !== "ronda2_abierta") { renderTodo(); return; }
    const r2 = leerRonda2((await get(ref(db, "awards/ronda2"))).val());
    const plan = armarOroEnRonda2(categorias, r2, personas, opciones);
    if (plan.error) { mensaje("aw-v2-oro-msg", plan.error, "error"); return; }
    if (!plan.agregados) { mensaje("aw-v2-oro-msg", `${plan.nombre} ya está en la votación con ${plan.total} nominados. No hay nada para agregar.`, "ok"); return; }
    const texto = plan.existia
      ? `«${plan.nombre}» ya está en la votación. Se van a agregar ${plan.agregados} nominado(s) que faltan (quedan ${plan.total}). Los votos ya emitidos no se tocan. ¿Agregar?`
      : `Vas a SUMAR «${plan.nombre}» a la segunda votación abierta, con ${plan.total} nominados (todos los participantes). Las demás categorías y los votos ya emitidos no se tocan. Los usuarios tienen que recargar la página para verla. ¿Sumar ahora?`;
    if (!window.confirm(texto)) { mensaje("aw-v2-oro-msg", ""); return; }
    await update(ref(db), plan.cambios); // una sola escritura: todo o nada
    await cargarTodo();
    mensaje("aw-v2-oro-msg", `Listo: ${plan.nombre} quedó en la votación con ${plan.total} nominados.`, "ok");
    renderTodo();
    cargarVotacion2(true);
  } catch (e) {
    mensaje("aw-v2-oro-msg", errorLegible(e), "error");
  } finally {
    btn.disabled = false;
  }
}

// Saca a una persona de Burdel de Oro con la segunda votación abierta.
// Si ya tenía votos, también se borran esos votos para que quienes los dieron puedan volver a votar.
async function quitarOroDeVotacion(cid, pid) {
  if (fase !== "ronda2_abierta") return;
  const nombre = nombrePersonaChico(pid);
  mensaje("aw-v2-msg", "Revisando...");
  try {
    const r2 = leerRonda2((await get(ref(db, "awards/ronda2"))).val());
    const cat = r2.find((c) => c.id === cid && c.tipo === "oro");
    if (!cat || !cat.finalistas.some((f) => f.pid === pid)) { mensaje("aw-v2-msg", "Esa persona ya no está en Burdel de Oro.", "ok"); cargarVotacion2(true); return; }
    if (cat.finalistas.length <= 2) { mensaje("aw-v2-msg", "Burdel de Oro necesita al menos 2 nominados.", "error"); return; }
    const votos = (await get(ref(db, `awards/votos2/${cid}`))).val() || {};
    const conVoto = Object.entries(votos).filter(([, v]) => v && v.p === pid).map(([uid]) => uid);
    const texto = `¿Sacar a «${nombre}» de Burdel de Oro?` + (conVoto.length ? `\n\nYa tiene ${conVoto.length} voto(s). Se borran y esas personas van a poder volver a votar en Burdel de Oro.` : "") + "\n\nLas demás categorías no se tocan.";
    if (!window.confirm(texto)) { mensaje("aw-v2-msg", ""); return; }
    const cambios = {
      [`awards/ronda2/${cid}/finalistas/${pid}`]: null,
      [`awards/admin/categorias/${cid}/nominados/${pid}`]: null,
    };
    for (const uid of conVoto) cambios[`awards/votos2/${cid}/${uid}`] = null;
    await update(ref(db), cambios); // una sola escritura: todo o nada
    await cargarTodo();
    mensaje("aw-v2-msg", `«${nombre}» salió de Burdel de Oro.`, "ok");
    renderTodo();
    cargarVotacion2(true);
  } catch (e) {
    mensaje("aw-v2-msg", errorLegible(e), "error");
  }
}

async function cargarVotacion2(forzar) {
  if (fase !== "finalistas_definidos" && fase !== "ronda2_abierta" && fase !== "ronda2_cerrada") { renderVotacion2(); return; }
  try {
    await cargarFinalistas();
    try { fotosDef = new Set(Object.keys((await get(ref(db, "awards/admin/fotosDefinitivas"))).val() || {})); } catch (e) { fotosDef = new Set(); }
    if (fase === "ronda2_abierta" || fase === "ronda2_cerrada") {
      mensaje("aw-v2-msg", forzar ? "Leyendo votos..." : "");
      const snap = await get(ref(db, "awards/votos2")); // colección completa: solo el admin puede leerla
      participacion = contarParticipacion(snap.val(), categoriasRonda2(categorias, finalistas));
    }
    mensaje("aw-v2-msg", "");
  } catch (e) {
    mensaje("aw-v2-msg", errorLegible(e), "error");
  }
  renderVotacion2();
}

function renderVotacion2() {
  renderFotosDefinitivas();
  const lista = $("aw-v2-lista");
  lista.textContent = "";
  const estados = {
    configuracion: "Todavía no se definieron finalistas.",
    ronda1_abierta: "Todavía no se definieron finalistas.",
    ronda1_cerrada: "Definí los finalistas en la pestaña «1ª votación».",
    finalistas_definidos: "Esto es lo que se va a publicar al abrir la segunda votación. Burdel de Oro se arma en la pestaña «Categorías».",
    ronda2_abierta: "Segunda votación abierta. Estos números son solo participación: los resultados completos llegan en la próxima etapa.",
    ronda2_cerrada: "Segunda votación cerrada. Los resultados siguen secretos.",
    publicado: "Resultados publicados.",
  };
  $("aw-v2-estado").textContent = estados[fase] || "";
  $("aw-v2-actualizar").classList.toggle("hidden", !(fase === "ronda2_abierta" || fase === "ronda2_cerrada" || fase === "finalistas_definidos"));
  $("aw-v2-oro").classList.toggle("hidden", fase !== "ronda2_abierta");
  if (fase === "ronda2_abierta") {
    const sel = $("aw-v2-oro-sel");
    sel.textContent = "";
    const o0 = el("option", "", "Agregar una persona...");
    o0.value = "";
    sel.appendChild(o0);
    for (const p of personas) { const o = el("option", "", p.nombre); o.value = p.id; sel.appendChild(o); }
  }
  if (!(fase === "finalistas_definidos" || fase === "ronda2_abierta" || fase === "ronda2_cerrada")) return;
  const cats = ordenarRonda2(categoriasRonda2(categorias, finalistas));
  if (!cats.length) { lista.appendChild(el("p", "aw-vacio", "Sin datos todavía. Apretá «Actualizar».")); return; }
  const votos = fase === "ronda2_abierta" || fase === "ronda2_cerrada";
  if (votos && participacion) lista.appendChild(el("p", "aw-resumen", `${participacion.votantes} usuario(s) votaron en al menos una categoría.`));
  for (const c of cats) {
    const caja = el("section", "aw-cat" + (c.tipo === "oro" ? " oro" : ""));
    const cab = el("div", "aw-cat-cab");
    const tit = el("div", "aw-cat-tit");
    tit.appendChild(el("span", "aw-cat-nombre", c.nombre));
    if (c.tipo === "oro") tit.appendChild(el("span", "aw-badge", "Categoría especial"));
    tit.appendChild(el("span", "aw-sub", `${c.finalistas.length} ${c.tipo === "oro" ? "nominado(s)" : "finalista(s)"}` + (votos && participacion ? ` · ${participacion.porCategoria[c.id] || 0} voto(s) recibidos` : "")));
    cab.appendChild(tit);
    caja.appendChild(cab);
    const fl = el("div", "aw-lista");
    // Orden alfabético por nombre (solo al mostrar; no cambia lo guardado).
    const nomF = (f) => nombrePersonaChico(f.pid);
    const ordenados = [...c.finalistas].sort((a, b) => nomF(a).localeCompare(nomF(b), "es", { sensitivity: "base" }) || a.pid.localeCompare(b.pid));
    for (const f of ordenados) {
      const p = personaPorId(f.pid);
      const fila = el("div", "aw-fila chica");
      fila.appendChild(avatar(p ? p.nombre : "?", p ? p.foto : null));
      const d = el("div", "aw-datos");
      d.appendChild(el("div", "aw-nombre", p ? p.nombre : "(persona eliminada)"));
      fila.appendChild(d);
      if (c.tipo === "oro" && fase === "ronda2_abierta") {
        const a2 = el("div", "aw-acciones");
        const bq = el("button", "aw-btn aw-btn-mini aw-btn-peligro", "✕");
        bq.type = "button";
        bq.title = "Sacar de Burdel de Oro";
        bq.addEventListener("click", () => quitarOroDeVotacion(c.id, f.pid));
        a2.appendChild(bq);
        fila.appendChild(a2);
      }
      fl.appendChild(fila);
    }
    caja.appendChild(fl);
    lista.appendChild(caja);
  }
}

// Fotos definitivas: las que se ven en la segunda votación y en los ganadores (con el trofeo chico).
// Reemplazan a la foto anterior de la persona.
function renderFotosDefinitivas() {
  const caja = $("aw-fd");
  const visible = fase === "finalistas_definidos";
  caja.classList.toggle("hidden", !visible);
  const grid = $("aw-fd-grid");
  grid.textContent = "";
  if (!visible) return;
  const gente = personasRonda2(categorias, finalistas);
  const hechas = gente.filter((g) => fotosDef.has(g.id)).length;
  $("aw-fd-ayuda").textContent = `Subí la foto definitiva de cada persona antes de abrir la segunda votación. Reemplaza a la anterior y es la que se verá en la votación y en los ganadores. Cargadas: ${hechas} de ${gente.length}.`;
  const q = $("aw-fd-buscar").value.trim().toLowerCase();
  const soloPend = $("aw-fd-pendientes").checked;
  for (const g of gente) {
    const p = personaPorId(g.id);
    if (!p) continue;
    if (q && !p.nombre.toLowerCase().includes(q)) continue;
    const lista = fotosDef.has(g.id);
    if (soloPend && lista) continue;
    const item = el("div", "aw-fd-item" + (lista ? " ok" : ""));
    item.appendChild(avatar(p.nombre, p.foto, "grande"));
    item.appendChild(el("div", "aw-fd-nombre", p.nombre));
    item.appendChild(el("div", "aw-fd-estado", lista ? "Definitiva cargada ✓" : "Pendiente"));
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", () => { if (input.files && input.files[0]) subirFotoDefinitiva(g.id, input.files[0]); });
    const b = el("button", "aw-btn" + (lista ? "" : " aw-btn-primario"), lista ? "Cambiar foto" : "Subir foto");
    b.type = "button";
    b.addEventListener("click", () => input.click());
    item.append(input, b);
    grid.appendChild(item);
  }
  if (!grid.children.length) grid.appendChild(el("p", "aw-vacio", soloPend && !q ? "No quedan fotos pendientes." : "Ninguna persona coincide."));
}

async function subirFotoDefinitiva(pid, file) {
  if (fase !== "finalistas_definidos") return;
  const p = personaPorId(pid);
  if (!p) return;
  mensaje("aw-fd-msg", `Procesando la foto de ${p.nombre}...`);
  try {
    const foto = await fotoDesdeArchivo(file);
    await update(ref(db), armarFotoDefinitiva(pid, foto)); // foto y marca, juntas
    p.foto = foto;
    fotosDef.add(pid);
    mensaje("aw-fd-msg", `Foto definitiva de ${p.nombre} guardada.`, "ok");
  } catch (e) {
    mensaje("aw-fd-msg", e && e.message && !/PERMISSION/i.test(e.message) ? e.message : errorLegible(e), "error");
  }
  renderFotosDefinitivas();
}

// ────────────────────────────────────────────────────────────
//  Resultados, ganador oficial y publicación (todo solo admin)
// ────────────────────────────────────────────────────────────
let res = { conteo: null, votosRaw: null, oficiales: {}, cargado: false };

const catsRonda2 = () => ordenarRonda2(categoriasRonda2(categorias, finalistas));
const nombrePersona = (pid) => (personaPorId(pid) || { nombre: "(persona eliminada)" }).nombre;
const nickPorUid = () => Object.fromEntries(usuarios.map((u) => [u.uid, u.nick]));
const enResultados = () => fase === "ronda2_abierta" || fase === "ronda2_cerrada" || fase === "publicado";

async function cargarResultados(forzar) {
  if (!enResultados()) { renderResultados(); return; }
  if (res.cargado && !forzar) { renderResultados(); return; }
  mensaje("aw-res-msg", "Leyendo los votos...");
  try {
    await cargarFinalistas();
    const [v, o] = await Promise.all([get(ref(db, "awards/votos2")), get(ref(db, "awards/resultados/oficiales"))]); // colecciones completas: solo el admin
    res.votosRaw = v.val();
    const ofRaw = o.val() && typeof o.val() === "object" ? o.val() : {};
    res.oficiales = {};
    for (const [cid, x] of Object.entries(ofRaw)) if (x && typeof x.pid === "string") res.oficiales[cid] = { pid: x.pid, porVotos: x.porVotos === true };
    res.conteo = contarVotos2(res.votosRaw, catsRonda2());
    res.cargado = true;
    mensaje("aw-res-msg", "");
  } catch (e) {
    mensaje("aw-res-msg", errorLegible(e), "error");
  }
  renderResultados();
}

function renderResultados() {
  renderReinicioTodo();
  const lista = $("aw-res-lista");
  lista.textContent = "";
  const estados = {
    ronda2_abierta: "La segunda votación sigue abierta: estos números son provisorios. El ganador oficial se elige cuando la cierres.",
    ronda2_cerrada: "Votación cerrada. Para cada categoría tildá el ganador oficial (podés elegir uno distinto al más votado). Los usuarios no ven nada de esto hasta que publiques.",
    publicado: "Resultados publicados. Esto es lo que se publicó; para cambiar algo hay que retirar la publicación.",
  };
  $("aw-res-estado").textContent = estados[fase] || "Los resultados aparecen cuando se abre la segunda votación.";
  $("aw-res-actualizar").classList.toggle("hidden", !enResultados());
  $("aw-res-aceptar").classList.toggle("hidden", fase !== "ronda2_cerrada");
  renderPublicar();
  renderUsuariosVotos();
  if (!enResultados() || !res.conteo) return;
  const cats = catsRonda2();
  const decide = fase === "ronda2_cerrada";
  for (const c of cats) {
    const datos = res.conteo[c.id] || { total: 0, conteo: {} };
    const ranking = rankingRonda2(c, datos);
    const lideres = lideresPorVotos(ranking);
    const oficial = res.oficiales[c.id] ? res.oficiales[c.id].pid : null;
    const caja = el("section", "aw-res-cat" + (c.tipo === "oro" ? " oro" : ""));
    const cab = el("div", "aw-rk-cab");
    cab.appendChild(el("span", "aw-cat-nombre", c.nombre));
    cab.appendChild(el("span", "aw-sub", `${datos.total} voto(s)`));
    caja.appendChild(cab);
    if (lideres.length > 1) caja.appendChild(el("div", "aw-empate", `Empate en el primer puesto (${lideres.map(nombrePersona).join(", ")}): elegí vos al ganador.`));
    else if (!lideres.length) caja.appendChild(el("div", "aw-empate", "Todavía no hay votos en esta categoría."));
    if (oficial && !lideres.includes(oficial)) caja.appendChild(el("p", "aw-nota", "Ganador oficial elegido por vos: no coincide con el más votado."));
    const maximo = ranking.length ? Math.max(1, ranking[0].votos) : 1;
    for (const r of ranking) {
      const p = personaPorId(r.pid);
      const fila = el("div", "aw-rk" + (oficial === r.pid ? " sel" : ""));
      fila.appendChild(el("div", "aw-rk-pos", String(r.puesto)));
      fila.appendChild(avatar(p ? p.nombre : "?", p ? p.foto : null));
      const d = el("div", "aw-datos");
      const nom = el("div", "aw-nombre", p ? p.nombre : "(persona eliminada)");
      if (lideres.includes(r.pid)) nom.appendChild(el("span", "aw-corona", lideres.length > 1 ? "Empate" : "Más votado"));
      if (oficial === r.pid) nom.appendChild(el("span", "aw-corona of", "Oficial"));
      d.appendChild(nom);
      const barra = el("div", "aw-rk-barra");
      const i = document.createElement("i");
      i.style.width = Math.round((r.votos / maximo) * 100) + "%";
      barra.appendChild(i);
      d.appendChild(barra);
      fila.appendChild(d);
      fila.appendChild(el("div", "aw-rk-num", `${r.votos} · ${r.pct}%`));
      const lab = el("label", "aw-oficial");
      const rd = document.createElement("input");
      rd.type = "radio";
      rd.name = "oficial-" + c.id;
      rd.checked = oficial === r.pid;
      rd.disabled = !decide;
      rd.title = "Ganador oficial";
      rd.addEventListener("change", () => { if (rd.checked) setOficial(c.id, r.pid); });
      lab.append(rd, document.createTextNode("Oficial"));
      fila.appendChild(lab);
      caja.appendChild(fila);
    }
    lista.appendChild(caja);
  }
}

async function setOficial(cid, pid) {
  if (fase !== "ronda2_cerrada") return;
  const c = catsRonda2().find((x) => x.id === cid);
  if (!c || !c.finalistas.some((f) => f.pid === pid)) return;
  const lideres = lideresPorVotos(rankingRonda2(c, res.conteo[cid] || { total: 0, conteo: {} }));
  try {
    await set(ref(db, `awards/resultados/oficiales/${cid}`), { pid, porVotos: lideres.includes(pid) });
    res.oficiales[cid] = { pid, porVotos: lideres.includes(pid) };
    mensaje("aw-res-msg", "");
  } catch (e) { mensaje("aw-res-msg", errorLegible(e), "error"); }
  renderResultados();
}

async function aceptarPorVotos() {
  if (fase !== "ronda2_cerrada" || !res.conteo) return;
  const r = aceptarGanadoresPorVotos(catsRonda2(), res.conteo, res.oficiales);
  if (!r.cantidad) {
    mensaje("aw-res-msg", "No hay nada para completar" + (r.empates.length ? `: hay empate en ${r.empates.join(", ")}` : "") + ".", r.empates.length ? "error" : "ok");
    return;
  }
  try {
    await update(ref(db), r.cambios);
    for (const [ruta, v] of Object.entries(r.cambios)) res.oficiales[ruta.split("/").pop()] = { pid: v.pid, porVotos: true };
    const extra = [];
    if (r.empates.length) extra.push(`Empate (decidís vos): ${r.empates.join(", ")}.`);
    if (r.sinVotos.length) extra.push(`Sin votos: ${r.sinVotos.join(", ")}.`);
    mensaje("aw-res-msg", `Se definieron ${r.cantidad} ganador(es) según los votos. ` + extra.join(" "), "ok");
  } catch (e) { mensaje("aw-res-msg", errorLegible(e), "error"); }
  renderResultados();
}

function renderPublicar() {
  const caja = $("aw-res-publicar");
  const visible = fase === "ronda2_cerrada" || fase === "publicado";
  caja.classList.toggle("hidden", !visible);
  if (!visible) return;
  const publicado = fase === "publicado";
  $("aw-pub-form").classList.toggle("hidden", publicado);
  $("aw-pub-retirar-caja").classList.toggle("hidden", !publicado);
  $("aw-pub-titulo").textContent = publicado ? "Resultados publicados" : "Publicar resultados oficiales";
  const cats = catsRonda2();
  const definidos = cats.filter((c) => res.oficiales[c.id]).length;
  $("aw-pub-texto-ayuda").textContent = publicado
    ? "Los usuarios registrados ya ven a los ganadores en su panel."
    : `Ganadores oficiales definidos: ${definidos} de ${cats.length}. Hasta que publiques, ningún usuario ve resultados ni ganadores. Hacelo después del vivo.`;
  $("aw-pub-boton").disabled = publicado || $("aw-pub-texto").value.trim() !== TEXTO_PUBLICAR;
}

async function publicarResultados() {
  if (fase !== "ronda2_cerrada") return;
  if ($("aw-pub-texto").value.trim() !== TEXTO_PUBLICAR) return;
  $("aw-pub-boton").disabled = true;
  mensaje("aw-pub-msg", "Revisando los votos...");
  try {
    await cargarResultados(true); // datos frescos antes de publicar
    const cats = catsRonda2();
    const v = validarPublicacionFinal(cats, res.oficiales, personas);
    if (v.error) { mensaje("aw-pub-msg", v.error, "error"); renderPublicar(); return; }
    const resumen = cats.map((c) => `• ${c.nombre}: ${nombrePersona(res.oficiales[c.id].pid)}`).join("\n");
    if (!window.confirm("Vas a PUBLICAR los resultados. Desde ese momento todos los usuarios registrados verán a estos ganadores:\n\n" + resumen + "\n\n¿Publicar ahora?")) { mensaje("aw-pub-msg", ""); renderPublicar(); return; }
    const pub = armarPublicacionFinal(cats, res.oficiales, res.conteo, personas, serverTimestamp());
    await update(ref(db), pub.cambios); // una sola escritura: se publica todo o nada
    fase = "publicado";
    $("aw-pub-texto").value = "";
    await cargarTodo();
    renderTodo();
    mensaje("aw-etapa-msg", "Resultados publicados.", "ok");
    mensaje("aw-pub-msg", "");
  } catch (e) {
    mensaje("aw-pub-msg", errorLegible(e), "error");
    renderPublicar();
  }
}

async function retirarPublicacion() {
  if (fase !== "publicado") return;
  if (!window.confirm("¿Retirar la publicación? Los usuarios dejan de ver a los ganadores y el sistema vuelve a «Segunda votación cerrada». Tus ganadores oficiales elegidos se conservan.")) return;
  try {
    await update(ref(db), { "awards/estado": "ronda2_cerrada", "awards/publicados": null });
    fase = "ronda2_cerrada";
    await cargarTodo();
    renderTodo();
    mensaje("aw-etapa-msg", "Publicación retirada.", "ok");
  } catch (e) { mensaje("aw-pub-msg", errorLegible(e), "error"); }
}

function renderUsuariosVotos() {
  const caja = $("aw-res-usuarios");
  caja.classList.toggle("hidden", !enResultados() || !res.cargado);
  const cont = $("aw-res-usuarios-lista");
  cont.textContent = "";
  if (!enResultados() || !res.cargado) return;
  const cats = catsRonda2();
  const todos = votosPorUsuario(res.votosRaw, cats, nickPorUid());
  const q = $("aw-res-buscar").value.trim().toLowerCase();
  const lista = todos.filter((u) => !q || (u.nick || u.uid).toLowerCase().includes(q));
  $("aw-res-usuarios-resumen").textContent = `${todos.length} usuario(s) votaron.` + (q ? ` Mostrando ${lista.length}.` : "");
  for (const u of lista) {
    const d = document.createElement("details");
    d.className = "aw-usr";
    const s = document.createElement("summary");
    s.appendChild(el("span", "", u.nick || `(sin nick) ${u.uid.slice(0, 8)}`));
    s.appendChild(el("span", "aw-sub", `${u.total} de ${cats.length} categorías`));
    d.appendChild(s);
    const det = el("div", "aw-usr-det");
    for (const c of cats) {
      const fila = document.createElement("div");
      fila.appendChild(el("span", "", c.nombre));
      fila.appendChild(el("span", "", u.votos[c.id] ? nombrePersona(u.votos[c.id]) : "— no votó —"));
      det.appendChild(fila);
    }
    d.appendChild(det);
    cont.appendChild(d);
  }
}

// ────────────────────────────────────────────────────────────
//  Pantalla
// ────────────────────────────────────────────────────────────
function errorLegible(e) {
  const txt = String((e && (e.code || e.message)) || "");
  if (/PERMISSION_DENIED/i.test(txt)) return "Sin permiso. ¿Ya están publicadas las reglas de «awards» en este proyecto de Firebase?";
  return "No se pudo completar la operación. Probá de nuevo.";
}

function renderTodo() {
  renderEstado();
  renderPersonas();
  renderCategorias();
  renderFormPersona();
  renderFormCategoria();
  if (plantel) renderPlantel();
  renderVotacion();
  renderVotacion2();
  renderResultados();
}

function mostrarTab(cual) {
  const panes = { categorias: "aw-pane-categorias", personas: "aw-pane-personas", votacion: "aw-pane-votacion", votacion2: "aw-pane-votacion2", resultados: "aw-pane-resultados" };
  for (const [k, id] of Object.entries(panes)) {
    $(id).classList.toggle("hidden", cual !== k);
    const tab = $("aw-tab-" + k);
    tab.classList.toggle("active", cual === k);
    tab.setAttribute("aria-selected", cual === k ? "true" : "false");
  }
  if (cual === "votacion") cargarVotacion();
  if (cual === "votacion2") cargarVotacion2();
  if (cual === "resultados") cargarResultados();
}

async function iniciar() {
  $("aw-tab-categorias").addEventListener("click", () => mostrarTab("categorias"));
  $("aw-tab-personas").addEventListener("click", () => mostrarTab("personas"));
  $("aw-tab-votacion").addEventListener("click", () => mostrarTab("votacion"));
  $("aw-tab-votacion2").addEventListener("click", () => mostrarTab("votacion2"));
  $("aw-tab-resultados").addEventListener("click", () => mostrarTab("resultados"));
  $("aw-res-actualizar").addEventListener("click", () => cargarResultados(true));
  $("aw-res-aceptar").addEventListener("click", aceptarPorVotos);
  $("aw-res-buscar").addEventListener("input", renderUsuariosVotos);
  $("aw-pub-texto").addEventListener("input", renderPublicar);
  $("aw-pub-boton").addEventListener("click", publicarResultados);
  $("aw-pub-retirar").addEventListener("click", retirarPublicacion);
  $("aw-rt-texto").addEventListener("input", renderReinicioTodo);
  $("aw-rt-respaldo").addEventListener("click", descargarRespaldoCompleto);
  $("aw-rt-boton").addEventListener("click", reiniciarTodo);
  $("aw-v2-actualizar").addEventListener("click", () => cargarVotacion2(true));
  $("aw-v2-oro-btn").addEventListener("click", () => sumarOroEnVotacion());
  $("aw-v2-oro-todas").addEventListener("click", () => sumarOroEnVotacion({ todas: true }));
  $("aw-v2-oro-sel").addEventListener("change", (ev) => { const pid = ev.target.value; ev.target.value = ""; if (pid) sumarOroEnVotacion({ pids: [pid] }); });
  $("aw-fd-buscar").addEventListener("input", renderFotosDefinitivas);
  $("aw-fd-pendientes").addEventListener("change", renderFotosDefinitivas);
  $("aw-c-expandir").addEventListener("click", () => { for (const c of categorias) expandidas.add(c.id); renderCategorias(); });
  $("aw-c-contraer").addEventListener("click", () => { expandidas.clear(); renderCategorias(); });
  $("aw-c-ordenar").addEventListener("click", () => { if (window.confirm("¿Ordenar alfabéticamente los nominados de TODAS las categorías que se puedan editar ahora?")) ordenarTodas(); });
  $("aw-v-actualizar").addEventListener("click", () => cargarVotacion(true));
  $("aw-v-sugerir").addEventListener("click", usarSugerencia);
  $("aw-v-copiar").addEventListener("click", copiarEnlace);
  $("aw-r-texto").addEventListener("input", renderReinicio);
  $("aw-r-respaldo").addEventListener("click", descargarRespaldo);
  $("aw-r-boton").addEventListener("click", reiniciarPrimera);
  $("aw-v-enlace").value = new URL("awards.html", window.location.href).href;
  $("aw-p-archivo").addEventListener("change", onArchivoPersona);
  $("aw-p-quitar-foto").addEventListener("click", quitarFoto);
  $("aw-p-guardar").addEventListener("click", guardarPersona);
  $("aw-p-cancelar").addEventListener("click", () => { limpiarFormPersona(); mensaje("aw-p-msg", ""); });
  $("aw-p-nombre").addEventListener("input", renderFormPersona);
  $("aw-p-buscar").addEventListener("input", renderPersonas);
  $("aw-i-abrir").addEventListener("click", abrirPlantel);
  $("aw-i-buscar").addEventListener("input", renderPlantel);
  $("aw-i-marcar").addEventListener("click", marcarFaltantes);
  $("aw-i-desmarcar").addEventListener("click", () => { marcados.clear(); renderPlantel(); });
  $("aw-i-importar").addEventListener("click", importarSeleccionados);
  $("aw-c-guardar").addEventListener("click", guardarCategoria);
  $("aw-c-cancelar").addEventListener("click", () => { limpiarFormCategoria(); mensaje("aw-c-msg", ""); });
  try {
    await Promise.all([cargarTodo(), cargarUsuarios()]);
    limpiarFormPersona();
    limpiarFormCategoria();
    renderTodo();
  } catch (e) {
    $("aw-resumen").textContent = errorLegible(e);
    $("aw-resumen").classList.add("aviso");
  }
}

function arrancar() {
  let iniciado = false;
  onAuthStateChanged(auth, (user) => {
    if (!user || user.uid !== ADMIN_UID) { window.location.href = "/login.html"; return; }
    if (iniciado) return;
    iniciado = true;
    document.body.classList.remove("aw-oculto"); // recién ahora se muestra la pantalla
    iniciar();
  });
}

if (typeof document !== "undefined" && document.getElementById("aw-c-lista")) arrancar();
