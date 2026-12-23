// Hablar con Rocco: lo que le escribis o le decis por microfono, y lo que hace con eso.
//
// Las ordenes claras las hace siempre solo y al toque. Lo demas lo contesta la IA (brain.js) si esta la app de
// voz e IA o el paquete Rocco IA; si no, sus frases propias, como en Java.
import { system, world } from "@minecraft/server";
import { rt, say, owner, play, setData, state, roccoOf, ownerId, magicPuff } from "./rocco.js";
import { addTrust } from "./mood.js";
import { localOrder, reply, line } from "./offline.js";
import { aiReady, ask, obey, onPack, remember, useVerbs } from "./brain.js";
import { now, normalize, safe, dist2 } from "./util.js";
import {
  stopAll, drinkMate, giveCola, dance, clap, celebrate, wave, sit, sleep, standUp, busy, makeRoom, interrupt,
  drinkCola, colaTooSoon,
} from "./activities.js";
import { closeLid } from "./lid.js";
import { shareMate } from "./share.js";
import { startAsado, startTortas, stopCooking } from "./cooking.js";
import { inviteTruco, leaveTruco } from "./truco/session.js";
import { doWork } from "./work.js";
import { askDown, askForWolf, hopOff } from "./travel.js";
import { callGrave, tellWhere } from "./grave.js";
import { findRocco, lastSeen } from "./finder.js";
import { moveTo } from "./cross.js";
import { eatEnderChest } from "./ender.js";
import { removeBackpack } from "./menu.js";
import { unequipAll, gear } from "./combat.js";
import { P } from "./gen/offline.js";

// ---------------------------------------------------------------- lo que le dijeron

const HEARING = 24;

/** Lo que llega del paquete Rocco IA (servidores): respuestas y lo que se escribio en el chat. */
export function onScriptEvent(id, message) {
  if (id !== "rocco:ia_chat") {
    onPack(id, message);
    return;
  }
  const { jugador, texto } = safe("chat", () => JSON.parse(message)) ?? {};
  const player = world.getPlayers().find((p) => p.id === jugador);
  if (player) heardInChat(player, String(texto ?? ""));
}

/** Lo que el jugador escribio en el chat del juego. */
export function heardInChat(player, text) {
  if (!text.trim() || text.startsWith("/")) return;
  const rocco = roccoOf(player);
  const named = /^\W*rocco\b/i.test(text);
  if (!rocco) {
    if (named) callFromAfar(player, text, false);
    return;
  }
  const near = rocco.dimension.id === player.dimension.id && dist2(rocco.location, player.location) < HEARING * HEARING;
  if (near || named) hear(rocco, player, text, false);
}

/** Lo que dijo por el microfono: no hace falta nombrarlo. */
export function heardByVoice(player, text) {
  safe("eco", () => player.sendMessage("§7<" + player.name + "> " + text));
  const rocco = roccoOf(player);
  if (rocco) hear(rocco, player, text, false);
  else callFromAfar(player, text, false);
}

const CALLS = /\b(come|here|teleport|follow|vem|venha|volta)\b/;

/** Esta en una zona descargada: si lo llamaste se lo busca y viene; si no, te avisa que esta lejos. */
export function callFromAfar(player, text, echo = true) {
  const asked = normalize(text);
  if (!lastSeen(player)) player.sendMessage({ translate: "rocco.command.no_rocco" });
  else if (!P.CALL.test(asked) && !P.FAR_CALL.test(asked) && !CALLS.test(asked)) player.sendMessage({ translate: "rocco.command.far" });
  else {
    player.onScreenDisplay.setActionBar({ translate: "rocco.call.searching" });
    findRocco(player, (rocco) => {
      if (state(rocco) !== "active") return hear(rocco, player, text, echo);
      doVerb(rocco, player, "seguir", "");
      return teleportToOwner(rocco);
    });
  }
}

export function hear(rocco, player, message, echo = true) {
  const text = String(message || "").trim();
  // Se pudo haber ido entre que escribio y ahora (el comando corre un tick despues).
  if (!text || !player.isValid || !rocco.isValid) return;
  if (echo) safe("eco", () => player.sendMessage("§7<" + player.name + "> " + text));
  if (state(rocco) !== "active") {
    if (state(rocco) === "plant") player.sendMessage({ translate: "rocco.chat.asleep" });
    // Llamarlo trae su tumba al lado tuyo.
    else if (ownerId(rocco) === player.id && (P.CALL.test(normalize(text)) || P.FAR_CALL.test(normalize(text)))) callGrave(rocco, player);
    // Enterradito no contesta: que no parezca que no te hace caso.
    else if (state(rocco) === "grave" && ownerId(rocco) === player.id) tellWhere(rocco, player);
    return;
  }
  // Del otro lado de un portal: no te escucha, pero si lo llamaste viene.
  if (rocco.dimension.id !== player.dimension.id) {
    callFromAfar(player, text, false);
    return;
  }
  const normalized = normalize(text);
  // Callarlo o pedirle que hable mas.
  if (P.SHUSH.test(normalized)) {
    setData(rocco, "quiet_until", Date.now() + 20 * 60 * 1000);
    setData(rocco, "chatty_until", 0);
  } else if (P.CHATTY.test(normalized)) {
    setData(rocco, "chatty_until", Date.now() + 30 * 60 * 1000);
    setData(rocco, "quiet_until", 0);
  }
  if (ownerId(rocco) === player.id) addTrust(rocco, 2);
  // Con IA se filtra mas fino: lo que no es una orden clara lo entiende ella.
  const offline = aiReady(player) ? localOrder(rocco, text) : reply(rocco, text);
  if (offline?.verb) {
    obey(rocco, player, text, offline);
    return;
  }
  if (ask(rocco, player, text)) return;
  const own = offline ?? reply(rocco, text);
  say(rocco, own.text, own.face);
  remember(rocco, text, own.text);
}

// ---------------------------------------------------------------- las ordenes

/** Estas no cortan lo que esta haciendo: cocinando, "para" termina tranquilo y pedir lo mismo no lo reinicia. */
function keepsGoing(rocco, verb) {
  const r = rt(rocco);
  if (verb === "cofre") return true;
  if (verb === "mate") return r.task === "mate";
  if (verb === "cebar_mate") return r.task === "share";
  return !!r.scene && ["parar", "parar_cocina", "asado", "tortas_fritas"].includes(verb);
}

/** Montado solo sigue con lo que no necesita el piso; para lo demas se baja primero (como en Java). */
const KEEPS_RIDING = new Set(["seguir", "esperar", "quedarse", "parar", "bajar", "montar_lobo", "recordar_lugar", "olvidar_lugar", "receta",
  "teletransportarse", "venir", "aparecer", "cofre", "donde_guardo", "cofre_cosecha", "comprar", "vender"]);
/** Estas no se pueden volando, buceando ni en el barquito. */
const ON_FOOT = new Set(["dar_cola", "mate", "cebar_mate", "bailar", "aplaudir", "saludar", "festejar", "asado", "tortas_fritas", "jugar_truco",
  "truco", "sentarse", "dormir"]);

/** Bedrock no le deja ver a un complemento lo que ofrecen los aldeanos. */
const NO_TRADING = "Con los aldeanos de aca no me entiendo: no me muestran los precios. Comercia vos, que yo te miro las esmeraldas.";

export function doVerb(rocco, player, verb, arg) {
  if (rt(rocco).trip?.kind === "ride" && !KEEPS_RIDING.has(verb)) hopOff(rocco);
  // Con la tapa abierta (o recien cerrada) tambien obedece: la cierra y va.
  if (rt(rocco).lid && verb !== "cofre") closeLid(rocco, true);
  if (ON_FOOT.has(verb) && !keepsGoing(rocco, verb)) {
    if (!makeRoom(rocco)) return;
    if (rt(rocco).pose !== "stand" && verb !== "sentarse" && verb !== "dormir") standUp(rocco);
  } else if (!keepsGoing(rocco, verb)) interrupt(rocco);
  switch (verb) {
    case "seguir":
      if (rt(rocco).pose !== "stand") standUp(rocco);
      setData(rocco, "follow", true);
      rt(rocco).errand?.cancel("order");
      // De viaje no hace falta: cuando vuelve a caminar toma las metas que correspondan.
      if (!rt(rocco).trip) safe("seguir", () => rocco.triggerEvent("rocco:follow"));
      return;
    case "esperar":
    case "quedarse":
      setData(rocco, "follow", false);
      rt(rocco).errand?.cancel("order");
      if (!rt(rocco).trip) safe("quedarse", () => rocco.triggerEvent("rocco:stay"));
      return;
    case "cofre":
      // Un complemento no puede abrir un cofre por su cuenta: se abre al tocarlo.
      safe("aviso", () => player.onScreenDisplay.setActionBar({ translate: "rocco.menu.chest_hint" }));
      return;
    case "parar":
      if (stopCooking(rocco)) return;
      stopAll(rocco, { keepTrip: true });
      return;
    case "parar_cocina":
      if (!stopCooking(rocco)) say(rocco, line("cook_not_cooking"), "bored");
      return;
    case "teletransportarse":
    case "venir":
    case "aparecer":
      teleportToOwner(rocco);
      return;
    case "montar_lobo":
      if (rt(rocco).trip) say(rocco, line("travel_busy"), "bored");
      else if (!askForWolf(rocco)) say(rocco, line("wolf_none"), "bored");
      else {
        rt(rocco).errand?.cancel("order");
        say(rocco, line("wolf_ack"), "cheer");
      }
      return;
    case "bajar":
      if (!askDown(rocco)) say(rocco, line("ride_down_none"), "bored");
      return;
    case "comer_cofre_ender":
      eatEnderChest(rocco, player);
      return;
    case "comprar":
    case "vender":
      say(rocco, NO_TRADING, "bored");
      return;
    case "tomar_roco_cola":
      if (rt(rocco).trip || rocco.isInWater) say(rocco, line("celebrate_cant"), "bored");
      else if (colaTooSoon(rocco)) say(rocco, line("cola_cooldown"), "smug");
      else if (makeRoom(rocco)) {
        say(rocco, line(arg === "coca" ? "cola_coca" : "cola_request"), "happy");
        drinkCola(rocco);
      }
      return;
    case "dar_cola":
      giveCola(rocco, player);
      return;
    case "mate":
      if (!drinkMate(rocco)) say(rocco, line("cook_already"), "smug");
      return;
    case "cebar_mate":
      shareMate(rocco, player);
      return;
    case "bailar":
    case "aplaudir":
    case "saludar":
      if (verb === "bailar") dance(rocco);
      else if (verb === "aplaudir") clap(rocco);
      else wave(rocco);
      return;
    case "festejar":
      if (!celebrate(rocco)) say(rocco, line("celebrate_cant"), "bored");
      return;
    case "asado":
      startAsado(rocco, player);
      return;
    case "tortas_fritas":
      startTortas(rocco, player);
      return;
    case "jugar_truco":
    case "truco":
      inviteTruco(rocco, player);
      return;
    case "dejar_truco":
      if (!leaveTruco(player)) say(rocco, line("truco_not_playing"), "smug");
      return;
    case "sentarse":
      if (rt(rocco).pose === "sleep") standUp(rocco);
      sit(rocco);
      return;
    case "dormir":
      sleep(rocco);
      return;
    case "levantarse":
      standUp(rocco);
      return;
    case "quitar_mochila":
      removeBackpack(rocco, player);
      return;
    case "desequipar": {
      const worn = Object.keys(gear(rocco)).length > 0;
      unequipAll(rocco, player);
      say(rocco, line(worn ? "unequip_done" : "unequip_nothing"), worn ? "happy" : "bored");
      return;
    }
    default:
      doWork(rocco, player, verb, arg);
  }
}

useVerbs(doVerb);

export function teleportToOwner(rocco) {
  const o = owner(rocco);
  if (!o) return;
  if (rt(rocco).trip?.kind === "ride") return;
  if (busy(rocco)) stopAll(rocco);
  magicPuff(rocco.dimension, rocco.location);
  const dir = o.getViewDirection();
  const at = { x: o.location.x - dir.x * 1.5, y: o.location.y, z: o.location.z - dir.z * 1.5 };
  moveTo(rocco, o.dimension, at, (there) => system.runTimeout(() => {
    if (!there.isValid) return;
    magicPuff(there.dimension, there.location);
    say(there, line("teleport_arrived"), "smug");
    play(there, "wave");
  }, 2));
}
