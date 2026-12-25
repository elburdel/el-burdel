// El Burdel al Desnudo — vista de usuarios activos
import { onSession, getUserData, logoutUser } from "../js/auth.js";
import { initNavbar } from "../js/navbar.js";
import { dibujarTapa } from "./al-desnudo-disenos.js";
import { ultimasPublicadas, leerPublicada } from "./al-desnudo-datos.js";
import { fotosDe } from "./al-desnudo-fotos.js";

const $ = (id) => document.getElementById(id);
let cantidad = 13, turno = 0;
window.handleLogout = () => logoutUser();

function estado(texto, reintento) {
  const e = $("estado");
  e.textContent = texto || "";
  e.classList.toggle("hidden", !texto);
  if (reintento) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "ad-item", textContent: "Reintentar", onclick: reintento });
    e.append(" ", b);
  }
}

async function cargar() {
  const t = ++turno;
  const pedido = new URLSearchParams(location.hash.slice(1)).get("ed");
  estado("Cargando…");
  try {
    const lista = await ultimasPublicadas(cantidad);
    let actual = pedido ? lista.find(([k]) => k === pedido) : lista[0];
    if (pedido && !actual) {
      const e = await leerPublicada(pedido);
      if (e) actual = [pedido, e];
    }
    if (t !== turno) return;
    archivo(lista, actual?.[0]);
    $("portada").classList.toggle("hidden", !actual);
    if (!actual) return estado(pedido ? "Esa edición ya no está disponible." : "Todavía no salió ningún ejemplar.");
    const [k, ed] = actual;
    estado("");
    dibujarTapa($("tapa"), ed); // miniaturas mientras llegan las fotos grandes
    estado("Cargando fotos en alta…");
    try {
      const fotos = await fotosDe(k, ed.historias, "publicada");
      if (t !== turno) return;
      dibujarTapa($("tapa"), ed, fotos);
      estado("");
    } catch (e) {
      if (t === turno) estado("No se pudieron cargar las fotos en alta: " + e.message, cargar);
    }
  } catch (e) {
    if (t === turno) estado("No se pudo cargar la revista. " + e.message, cargar);
  }
}

function archivo(lista, actualId) {
  const visibles = lista.slice(0, cantidad - 1);
  $("archivo").classList.toggle("hidden", visibles.length < 2);
  $("mas").classList.toggle("hidden", lista.length < cantidad);
  $("items").replaceChildren();
  for (const [k, ed] of visibles) {
    const mini = document.createElement("div");
    const nombre = Object.assign(document.createElement("span"), { textContent: `N.º ${ed.numero}` });
    const b = Object.assign(document.createElement("button"), { type: "button", className: "ad-item" + (k === actualId ? " activo" : ""),
      onclick: () => { location.hash = "ed=" + k; window.scrollTo({ top: 0, behavior: "smooth" }); } });
    b.append(mini, nombre);
    $("items").append(b);
    dibujarTapa(mini, ed);
  }
}

$("mas").onclick = () => { cantidad += 12; cargar(); };
$("ampliar").onclick = () => {
  const grande = $("zoom").classList.toggle("grande");
  $("ampliar").textContent = grande ? "Ver tapa completa" : "Ampliar";
};
window.addEventListener("hashchange", cargar);

let listo = false;
onSession(async (user) => {
  if (!user) { window.location.href = "/login.html"; return; }
  const data = await getUserData(user.uid);
  if (!data) { window.location.href = "/login.html"; return; }
  if (data.status === "pending") { window.location.href = "/pending.html"; return; }
  if (data.status === "paused") { window.location.href = "/paused.html"; return; }
  if (data.status !== "active") { window.location.href = "/dashboard.html"; return; }
  if (listo) return;
  listo = true;
  initNavbar();
  cargar();
});
