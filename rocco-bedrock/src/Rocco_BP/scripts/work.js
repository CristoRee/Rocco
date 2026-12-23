// Los pedidos de trabajo: que frase es que tarea (OfflineRocco.work de Java) y como arranca cada una
// (RoccoActions de Java).
import { json, setData, setJson, state } from "./rocco.js";
import { normalize, safe } from "./util.js";
import { line } from "./offline.js";
import { P } from "./gen/offline.js";
import { startErrand, tell } from "./errand.js";
import { named, parse, listText } from "./names.js";
import { STORAGE } from "./storage.js";
import { bring, deposit, giveAway, pickUp, sortChests, workTools } from "./chores_items.js";
import { chop, farm, plant, till } from "./chores_land.js";
import { breakBlock, gather, light, place } from "./dig.js";
import { craftForPlayer, recipeText, smelt } from "./craft.js";
import { attack, drinkPotion, eat, equipBest, openDoor } from "./chores_fight.js";
import { breedChore, caretaker, shearChore } from "./chores_home.js";
import { directions, enchant, fish, guide } from "./chores_misc.js";

const act = (category, face, verb, arg = "") => ({ text: category ? line(category) : "", face, verb, arg });

/** Los lugares guardados, con el nombre como lo escribio y como se compara. */
export function placeNamed(rocco, text) {
  const wanted = normalize(text ?? "").replace(/^(a |al |a la |la |el |mi |los |las )+/, "").replace(/[.,;!?¿¡]/g, "").trim();
  const places = json(rocco, "places", {});
  const name = Object.keys(places).find((n) => normalize(n) === wanted);
  return { name: name ?? wanted, place: name ? places[name] : undefined };
}

/** Que trabajo le piden en esa frase (ya normalizada), o null. Mismo orden que en Java: lo especifico primero. */
export function workOrder(rocco, text) {
  let m;
  if (P.WOLF_UP.test(text)) return act("", "cheer", "montar_lobo");
  if (P.RIDE_DOWN.test(text)) return act("", "happy", "bajar");
  if (P.TEND_HOME.test(text)) return act("home_ack", "smug", "cuidar_casa");
  if (P.TEND_ANIMALS.test(text)) return act("ranch_ack", "happy", "cuidar_animales");
  if (P.SHEAR.test(text)) return act("shear_ack", "happy", "esquilar");
  if ((m = P.FEED.exec(text))) return act("breed_ack", "happy", "criar", (m[2] ?? m[5] ?? "").trim());
  if (P.BACKPACK_OFF.test(text)) return act("", "happy", "quitar_mochila");
  if (P.UNEQUIP.test(text)) return act("", "happy", "desequipar");
  if (P.COLA.test(text) && P.DRINK.test(text)) return act("", "happy", "tomar_roco_cola", text.includes("coca") && !text.includes("roco") ? "coca" : "pedido");
  if (P.ENDER_CHEST.test(text)) return act("", "wow", "comer_cofre_ender");
  if ((m = P.ENCHANT.exec(text))) return act("enchant_ack", "smug", "encantar", (m[2] ?? "").trim());
  if ((m = P.POTION.exec(text))) return act("potion_ack", "happy", "tomar_pocion", (m[2] ?? "").trim());
  if (P.ATTACK.test(text)) return act("attack_ack", "angry", "atacar", text);
  if (P.EQUIP.test(text)) return act("", "smug", "equipar");
  const chestTalk = /\b(cofres?|baul|barril)\b/.test(text);
  if (!chestTalk && (m = P.PLACE_SAVE.exec(text)) && (m[4] ?? m[7])?.trim()) return act("", "smug", "recordar_lugar", (m[4] ?? m[7]).trim());
  if ((m = P.PLACE_FORGET.exec(text))) return act("", "serious", "olvidar_lugar", (m[3] ?? "").trim());
  if ((m = P.GUIDE.exec(text)) && (m[1] !== "vamos" || placeNamed(rocco, m[4]).place)) return act("", "smug", "ir_a", m[4].trim());
  if (P.SORT.test(text)) return act("sort_ack", "serious", "ordenar", /\b(este|ese)\b/.test(text) ? "este" : "");
  if ((m = P.BREED.exec(text))) return act("breed_ack", "happy", "criar", (m[2] ?? m[4] ?? "").trim());
  if (P.FISH.test(text)) return act("fish_ack", "happy", "pescar", text);
  if ((m = P.BUY.exec(text)) && named(m[2])) return act("", "bored", "comprar");
  if ((m = P.SELL.exec(text)) && named(m[2])) return act("", "bored", "vender");
  if (P.TEND.test(text)) return act("tend_ack", "smug", "cuidar_huerta");
  if (P.HARVEST_CHEST.test(text)) return act("", "smug", "cofre_cosecha");
  if ((m = P.RECIPE.exec(text)) && named(m[2] ?? m[5] ?? m[8])) return act("", "smug", "receta", m[2] ?? m[5] ?? m[8]);
  if ((m = P.SEARCH.exec(text))) {
    const subject = m[2].replace(/\b(en|el|los|la|las|del)\b/g, " ").trim();
    if (named(subject)) return act("fetch_ack", "happy", "agarrar", subject);
  }
  if (P.TILL.test(text)) return act("till_ack", "happy", "arar", text);
  if (P.CHOP.test(text)) return act("chop_ack", "smug", "talar");
  if (P.LIGHT.test(text)) return act("light_ack", "happy", "iluminar", text);
  if (P.PICKUP.test(text)) return act("pickup_ack", "smug", "juntar");
  // La parrilla, las tortas y el truco van antes que el horno y que fabricar ("hace un asado").
  if (P.TORTAS.test(text)) return act("", "happy", "tortas_fritas");
  // Si nombra el horno, va al horno ("cocina la carne en el horno").
  if (P.ASADO.test(text) && !P.OVEN.test(text)) return act("", "happy", "asado");
  // "Dejemos el truco" termina la partida; no arranca otra.
  if (P.LEAVE_TRUCO.test(text)) return act("", "sad", "dejar_truco");
  if (P.TRUCO.test(text)) return act("", "cheer", "jugar_truco");
  if ((m = P.COOK.exec(text))) return act("cook_ack", "happy", "cocinar", m[2].replace(P.OVEN, " ").trim());
  if ((m = P.TAKE.exec(text)) && named(m[2])) return act("fetch_ack", "happy", "agarrar", m[2].trim());
  if ((m = P.STORE.exec(text))) {
    const rest = m[3];
    const what = rest.includes("cosecha") ? "cosecha" : named(rest.replace(/\b(en|el|este|ese|cofre|baul|aca|ahi)\b/g, " ")) ? rest : "todo";
    return act("store_ack", "happy", "guardar", what);
  }
  if ((m = P.CRAFT.exec(text)) && named(m[2])) return act("craft_ack", "smug", "craftear", m[2].trim());
  if ((m = P.BREAK.exec(text))) {
    const rest = m[2].trim();
    if (/^(eso|esto|este|ese|esa|esta|lo|la)?\s*(bloque)?\s*(que (estoy )?mirando)?$/.test(rest)) return act("break_ack", "happy", "romper", "mirando");
    if (named(rest)) return act("break_ack", "happy", "romper", rest);
  }
  if ((m = P.PLACE.exec(text)) && named(m[2])) return act("place_ack", "happy", "poner", m[2].trim());
  if ((m = P.FETCH.exec(text)) && named(m[2])) return act("fetch_ack", "happy", "traer", m[2].trim());
  if ((m = P.GIVE.exec(text))) {
    const rest = m[2].trim();
    if (/\b(todo|todas? las cosas|lo que tengas)\b/.test(rest)) return act("give_ack", "happy", "dar", "todo");
    if (named(rest)) return act("give_ack", "happy", "dar", rest);
  }
  if ((m = P.DROP.exec(text))) {
    const rest = m[2].trim();
    if (/\btodo\b/.test(rest)) return act("drop_ack", "bored", "tirar", "todo");
    if (named(rest)) return act("drop_ack", "bored", "tirar", rest);
  }
  if ((m = P.GATHER.exec(text)) && named(m[2])) return act("gather_ack", "smug", "conseguir", m[2].trim());
  if ((m = P.PLANT.exec(text))) return act("plant", "smug", "plantar", text.slice(m.index + m[0].length).trim());
  if (P.HARVEST.test(text)) return act("harvest", "smug", "cosechar");
  return null;
}

// ---------------------------------------------------------------- arrancar cada uno

function lookedAt(player) {
  return safe("mira", () => player.getBlockFromViewDirection({ maxDistance: 7 }));
}

const FACES = { Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] };
const at3 = (b) => ({ x: b.x, y: b.y, z: b.z });

function lookedChest(player) {
  const hit = lookedAt(player);
  return hit && STORAGE.includes(hit.block.typeId) ? at3(hit.block) : undefined;
}

/** Cuidar la casa dura hasta que le pidas otra cosa y sobrevive a cerrar el mundo. */
export function startHome(rocco, player, duty, center = rocco.location) {
  const at = { x: Math.floor(center.x), y: Math.floor(center.y), z: Math.floor(center.z) };
  const ok = startErrand(rocco, player, "home", "home", (e) => caretaker(rocco, e, at, duty));
  if (ok) {
    setData(rocco, "follow", false);
    setJson(rocco, "home", { ...at, d: rocco.dimension.id, duty });
  }
  return ok;
}

/** Al volver a abrir el mundo, sigue cuidando lo que cuidaba. */
export function resumeHome(rocco, player) {
  const home = json(rocco, "home", undefined);
  if (home && home.d === rocco.dimension.id && state(rocco) === "active") startHome(rocco, player, home.duty, home);
}

const HARVESTED = /^minecraft:(wheat|.*_seeds|carrot|potato|poisonous_potato|beetroot|melon_slice|melon_block|pumpkin|sugar_cane|nether_wart|cocoa_beans|sweet_berries)$/;

/** Hace ese trabajo. Devuelve false si no es uno de estos. */
export function doWork(rocco, player, verb, arg = "") {
  const start = (kind, status, make) => {
    startErrand(rocco, player, kind, status, make);
    return true;
  };
  const ask = parse(arg);
  // Los que necesitan saber de que le hablan.
  const understood = (kind, status, make) => {
    if (!ask.found) tell(rocco, "item_unknown", {}, "think");
    else start(kind, status, make);
    return true;
  };
  switch (verb) {
    case "guardar": {
      const chest = /\b(este|ese|aca|ahi)\b/.test(arg) ? lookedChest(player) : undefined;
      return start("store", "store", (e) => {
        const tools = workTools(rocco);
        const select = /cosecha/.test(arg) ? (s) => HARVESTED.test(s.typeId) : ask.found ? (s) => ask.test(s.typeId) : (_, slot) => !tools.has(slot);
        return deposit(rocco, e, select, { fixed: chest ?? (/cosecha/.test(arg) ? json(rocco, "harvest_chest", undefined) : undefined) });
      });
    }
    case "ordenar": {
      const only = arg === "este" ? lookedChest(player) : undefined;
      return start("sort", "sort", (e) => sortChests(rocco, e, only));
    }
    case "cuidar_casa":
    case "cuidar_todo":
      startHome(rocco, player, "home");
      return true;
    case "cuidar_animales":
      startHome(rocco, player, "animals");
      return true;
    case "cuidar_huerta":
    case "cuidar":
      startHome(rocco, player, "crops");
      return true;
    case "cosechar": {
      const center = { ...rocco.location };
      return start("farm", "farm", (e) => farm(rocco, e, center));
    }
    case "plantar":
    case "sembrar":
      return start("farm", "farm", (e) => plant(rocco, e, ask));
    case "arar":
      return start("farm", "farm", (e) => till(rocco, e, ask.amount));
    case "talar":
      return start("chop", "chop", (e) => chop(rocco, e));
    case "juntar":
      return start("pickup", "pickup", (e) => pickUp(rocco, e));
    case "agarrar":
    case "sacar":
    case "buscar":
      return understood("fetch", "fetch", (e) => bring(rocco, e, ask, false));
    case "traer":
      return understood("fetch", "fetch", (e) => bring(rocco, e, ask, true));
    case "dar":
      if (!ask.found && !ask.all) return understood("give", "fetch", () => undefined);
      return start("give", "fetch", (e) => giveAway(rocco, e, ask, false));
    case "tirar":
    case "soltar":
      if (!ask.found && !ask.all) return understood("give", "fetch", () => undefined);
      return start("give", "fetch", (e) => giveAway(rocco, e, ask, true));
    case "iluminar":
      return start("light", "light", (e) => light(rocco, e, ask.amount));
    case "conseguir":
      return understood("gather", "gather", (e) => gather(rocco, e, ask));
    case "romper": {
      const hit = /mirando/.test(arg) || !ask.found ? lookedAt(player) : undefined;
      const at = hit ? at3(hit.block) : undefined;
      return start("gather", "gather", (e) => breakBlock(rocco, e, ask, at));
    }
    case "poner":
    case "colocar": {
      const hit = lookedAt(player);
      const d = hit ? FACES[hit.face] ?? [0, 1, 0] : undefined;
      const at = hit && d ? { x: hit.block.x + d[0], y: hit.block.y + d[1], z: hit.block.z + d[2] } : undefined;
      return understood("place", "gather", (e) => place(rocco, e, ask, at));
    }
    case "cocinar":
      return start("cook", "cook", (e) => smelt(rocco, e, ask));
    case "craftear":
    case "fabricar":
      return understood("craft", "craft", (e) => craftForPlayer(rocco, e, ask));
    case "receta": {
      const recipe = recipeText(ask);
      if (recipe) tell(rocco, "recipe", { item: recipe.item, recipe: recipe.parts }, "smug");
      else tell(rocco, "craft_unknown", { item: ask.name }, "serious");
      return true;
    }
    case "atacar":
    case "pelear":
    case "disparar":
      return start("attack", "fight", (e) => attack(rocco, e, normalize(arg)));
    case "comer":
    case "tragar":
      return start("eat", "eat", (e) => eat(rocco, e, normalize(arg), ask));
    case "tomar_pocion":
    case "beber":
      return start("eat", "eat", (e) => drinkPotion(rocco, e, normalize(arg)));
    case "equipar":
      equipBest(rocco);
      return true;
    case "abrir":
      return start("open", "open", (e) => openDoor(rocco, e));
    case "esquilar":
      return start("shear", "shear", (e) => shearChore(rocco, e));
    case "criar":
    case "alimentar":
    case "alimentar_animales":
      return start("breed", "breed", (e) => breedChore(rocco, e, normalize(arg)));
    case "pescar":
      return start("fish", "fish", (e) => fish(rocco, e, ask.amount));
    case "encantar":
      return start("enchant", "enchant", (e) => enchant(rocco, e, arg));
    case "cofre_cosecha": {
      const chest = lookedChest(player);
      if (chest) setJson(rocco, "harvest_chest", chest);
      tell(rocco, chest ? "harvest_chest_set" : "harvest_chest_none", {}, chest ? "smug" : "think");
      return true;
    }
    case "donde_guardo": {
      const stored = json(rocco, "stored", undefined);
      if (!stored?.at?.length) tell(rocco, "stored_where_none", {}, "happy");
      else {
        tell(rocco, "stored_where", {
          where: "en un cofre " + directions(player.location, stored.at[0]),
          items: listText(stored.items.map(([typeId, amount]) => ({ typeId, amount }))),
        }, "smug");
      }
      return true;
    }
    case "recordar_lugar":
      savePlace(rocco, player, arg);
      return true;
    case "olvidar_lugar": {
      const { name, place: known } = placeNamed(rocco, arg);
      if (known) {
        const all = json(rocco, "places", {});
        delete all[name];
        setJson(rocco, "places", all);
      }
      tell(rocco, known ? "place_forgotten" : "place_unknown", { place: name }, known ? "happy" : "think");
      return true;
    }
    case "ir_a":
    case "llevar": {
      const { name, place: known } = placeNamed(rocco, arg);
      if (!known) {
        tell(rocco, name ? "place_unknown" : "place_need_name", { place: name }, "think");
        return true;
      }
      tell(rocco, "guide_ack", {}, "smug");
      return start("guide", "guide", (e) => guide(rocco, e, name, known));
    }
    default:
      return false;
  }
}

const MAX_PLACES = 20;

/** Anota donde esta parado el jugador con ese nombre. */
export function savePlace(rocco, player, raw) {
  const name = String(raw ?? "").trim().replace(/[.,;!?¿¡"]/g, "").slice(0, 32);
  if (!name) {
    tell(rocco, "place_need_name", {}, "bored");
    return;
  }
  const all = json(rocco, "places", {});
  const old = Object.keys(all).find((n) => normalize(n) === normalize(name));
  if (!old && Object.keys(all).length >= MAX_PLACES) {
    tell(rocco, "place_full", {}, "bored");
    return;
  }
  const l = player.location;
  all[old ?? name] = { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), d: player.dimension.id };
  setJson(rocco, "places", all);
  tell(rocco, "place_saved", { place: old ?? name }, "smug");
}

