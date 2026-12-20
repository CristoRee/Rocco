// El menu de Rocco (agachado + clic derecho), con las mismas secciones que RoccoMenuScreen de Java: con
// vos, tareas y planes, a quien puede atacar y, arriba, como esta. El diseño lo pone el paquete de
// recursos (tools/ui_gen.py) cuando el titulo trae una de estas marcas; cada boton va en un lugar fijo.
import { FOOD, GOLDEN, POTIONS, toggleUse, usesOf } from "./care.js";
import { ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { rt, data, setData, json, setJson, say, displayName, ownerId, play, calmFace, sound } from "./rocco.js";
import { line } from "./offline.js";
import { safe } from "./util.js";
import { hear, doVerb } from "./chat.js";
import { aiReady, obey } from "./brain.js";
import { appForm } from "./speech.js";
import { inventoryOf, listItems, giveToPlayer } from "./items.js";
import { equipFrom, takeOff, gearSlot, gear, applyTargets, targetsOf } from "./combat.js";
import { showOff } from "./activities.js";
import { bond } from "./mood.js";
import { trucoOf } from "./truco/session.js";
import { cooking } from "./cooking.js";
import { PAGE, carried, capacity, pages, settle, showPage } from "./bag.js";
import { savePlace } from "./work.js";
import { FACES } from "./gen/anims.js";

const MENU = "§1§r§1";
const GEAR = "§1§r§2";

function portrait(rocco) {
  const i = Number(rocco.getProperty("rocco:face")) || 0;
  return "textures/ui/rocco/cara_" + (FACES[i] ?? calmFace(rocco));
}

const TRIPS = { air: "flying", boat: "rowing", under: "diving", ride: "riding", surface: "floating" };

/** Que esta haciendo, en una frase (RoccoMenu.status de Java). */
export function status(rocco) {
  const r = rt(rocco);
  if (r.pose === "sleep") return "rocco.status.sleeping";
  if (r.trip) return "rocco.status." + TRIPS[r.trip.kind];
  if (r.task === "share") return "rocco.status.sharing";
  if (trucoOf(rocco)) return "rocco.status.truco";
  const scene = cooking(rocco);
  if (scene) return scene.kind === "asado" ? "rocco.status.asado" : "rocco.status.tortas";
  if (r.task === "mate") return "rocco.status.mate";
  if (r.task === "dance") return "rocco.status.dancing";
  if (r.errand) return "rocco.status." + r.errand.status;
  if (r.pose === "sit") return "rocco.status.sitting";
  return data(rocco, "follow", true) ? "rocco.status.following" : "rocco.status.waiting";
}

/** El nombre, la vida, el modo y que esta haciendo. La amistad y la IA van aparte (headerExtras). */
function headerText(rocco) {
  const health = rocco.getComponent("minecraft:health");
  const hp = health ? Math.ceil(health.currentValue) + "/" + Math.ceil(health.effectiveMax) : "?";
  return {
    rawtext: [
      { text: "§l" + displayName(rocco) + "§r  §a♥ " + hp + "§r   §b" }, { translate: "rocco.menu.mode." + data(rocco, "mode", "chill") },
      { text: "§r\n§a● §f" }, { translate: status(rocco) },
    ],
  };
}

/** Dos casilleros que el diseño dibuja arriba: la amistad con su barra y si tiene IA. */
function headerExtras(form, rocco, player) {
  const b = bond(rocco);
  form.button({ rawtext: [{ text: "§6" }, { translate: "rocco.bond." + b.stage }] }, "textures/ui/rocco/barra_" + Math.round(b.progress * 20));
  form.button({ rawtext: [{ text: aiReady(player) ? "§a" : "§7" }, { translate: aiReady(player) ? "rocco.menu.status.ai_on" : "rocco.menu.status.ai_off" }] });
}

export function notYours(rocco, player) {
  if (!ownerId(rocco) || ownerId(rocco) === player.id) return false;
  player.sendMessage("<" + displayName(rocco) + "> " + line("menu_not_yours"));
  return true;
}

export function openMenu(rocco, player) {
  if (notYours(rocco, player)) return;
  const r = rt(rocco);
  const follow = data(rocco, "follow", true);
  const tending = r.errand?.kind === "home";
  const quiet = Date.now() < data(rocco, "quiet_until", 0);
  const targets = targetsOf(rocco);
  const working = !tending && (!!r.errand || !!r.task || !!r.scene);
  const I = "textures/items/";
  const first = r.pose === "sleep" ? ["wake", "rocco.menu.wake", I + "bed_red"]
    : r.pose === "sit" ? ["wake", "rocco.menu.stand", "textures/blocks/planks_oak"]
      : follow ? ["stay", "rocco.menu.stay", I + "lead"] : ["follow", "rocco.menu.follow", I + "lead"];
  const entries = [
    first,
    ["come", "rocco.menu.come", I + "ender_pearl"],
    r.pose === "stand" ? ["sit", "rocco.menu.sit", I + "saddle"] : ["dance", "rocco.menu.dance", I + "record_cat"],
    ["places", "rocco.menu.places", I + "compass_item"],
    ["quiet", quiet ? "rocco.menu.chatty" : "rocco.menu.quiet", I + "villagebell"],
    ["inventory", "rocco.menu.inventory", "textures/blocks/chest_front"],
    ["gear", "rocco.menu.gear", I + "iron_chestplate"],
    ["store", "rocco.menu.store", "textures/blocks/barrel_side"],
    ["sort", "rocco.menu.sort", I + "hopper"],
    tending ? ["follow", "rocco.menu.home_off", I + "wheat"] : ["home", "rocco.menu.home", I + "wheat"],
    ["mate", "rocco.menu.mate", I + "rocco/mate"],
    ["truco", "rocco.menu.truco", "textures/entity/rocco/cartas/espada_1"],
    ["asado", "rocco.menu.asado", I + "rocco/asado_de_tira"],
    ["tortas", "rocco.menu.tortas", I + "rocco/torta_frita"],
    ["cola", "rocco.menu.cola", I + "rocco/roco_cola"],
    ["target1", "rocco.menu.hostiles", I + "iron_sword", targets & 1],
    ["target2", "rocco.menu.peacefuls", I + "beef_raw", targets & 2],
    ["target4", "rocco.menu.players", I + "name_tag", targets & 4],
    ["talk", "rocco.menu.talk", I + "book_writable"],
    ["personality", "rocco.menu.personality", I + "rocco/flor_amistad"],
    ["help", "rocco.menu.help", I + "book_normal"],
    ["close", "rocco.menu.close", "textures/ui/rocco/cerrar"],
    ["cancel", working ? "rocco.menu.cancel" : "", "textures/ui/rocco/cerrar"],
  ];
  const form = new ActionFormData().title(MENU + displayName(rocco)).body(headerText(rocco));
  for (const [, key, icon, on] of entries) {
    const label = key === "" ? "" : on === undefined ? { translate: key }
      : { rawtext: [{ text: on ? "§a✔ " : "§7✘ " }, { translate: key }] };
    form.button(label, icon);
  }
  form.button("", portrait(rocco));
  headerExtras(form, rocco, player);
  form.button({ translate: "rocco.menu.app" }, "textures/ui/rocco/voz");
  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined || !rocco.isValid) return;
    if (res.selection === entries.length + 3) appForm(rocco, player, () => openMenu(rocco, player));
    if (entries[res.selection]) choose(rocco, player, entries[res.selection][0]);
  }).catch((e) => console.warn("[Rocco] menu: " + e));
}

function choose(rocco, player, id) {
  if (id.startsWith("target")) {
    applyTargets(rocco, targetsOf(rocco) ^ Number(id.slice(6)));
    return openMenu(rocco, player);
  }
  const order = (verb, ack, face = "happy", arg = "") => {
    // Como en Java: primero se hace y despues se dice una sola cosa. Queda en la charla para la IA.
    obey(rocco, player, "(" + verb.replace(/_/g, " ") + ")", { verb, arg, face, text: ack ? line(ack) : "" });
  };
  switch (id) {
    case "talk": return talkForm(rocco, player);
    case "stay": return order("esperar", "wait", "bored");
    case "follow": return order("seguir", "follow");
    case "come": return order("teletransportarse", "teleport_ack", "smug");
    case "sit": return order("sentarse", "sit");
    case "wake": return order("levantarse", "wake");
    case "dance": return order("bailar", "dance_ack");
    case "inventory": return bagForm(rocco, player);
    case "gear": return gearForm(rocco, player);
    case "store": return order("guardar", "store_ack", "happy", "todo");
    case "sort": return order("ordenar", "sort_ack");
    case "home": return order("cuidar_casa", "home_ack", "smug");
    case "mate": return order("cebar_mate", "mate_share_ack");
    case "truco": return order("jugar_truco", "");
    case "asado": return order("asado", "");
    case "tortas": return order("tortas_fritas", "");
    case "cola": return order("dar_cola", "");
    case "cancel": return order("parar", "stop", "bored");
    case "quiet": {
      const quiet = Date.now() < data(rocco, "quiet_until", 0);
      setData(rocco, "quiet_until", quiet ? 0 : Date.now() + 20 * 60 * 1000);
      setData(rocco, "chatty_until", quiet ? Date.now() + 30 * 60 * 1000 : 0);
      say(rocco, line(quiet ? "chatty" : "shush"), quiet ? "happy" : "bored");
      return undefined;
    }
    case "places": return placesForm(rocco, player);
    case "personality": return personalityForm(rocco, player);
    case "help": return helpForm(rocco, player);
    default: return undefined;
  }
}

function talkForm(rocco, player) {
  new ModalFormData()
    .title(displayName(rocco))
    .textField({ translate: "rocco.menu.talk.label" }, { translate: "rocco.menu.talk.placeholder" })
    .show(player)
    .then((res) => {
      if (res.canceled || !res.formValues) return;
      const text = String(res.formValues[0] ?? "").trim();
      if (text) hear(rocco, player, text);
    });
}

// ---------------------------------------------------------------- su equipo

const SLOT_ICON = { head: "helmet", chest: "chestplate", legs: "leggings", feet: "boots" };
/** Lo que puede comer o tomar por su cuenta cuando esta lastimado (care.js). */
const USES = [[FOOD, "rocco.use.food", "textures/items/beef_cooked"], [POTIONS, "rocco.use.potions", "textures/items/potion_bottle_heal"],
  [GOLDEN, "rocco.use.golden", "textures/items/apple_golden"]];
const GEAR_ORDER = ["head", "chest", "legs", "feet", "main", "off"];

/** El dibujo de un arma o armadura de Minecraft (los archivos no se llaman igual que el item). */
function gearIcon(id) {
  if (!id) return undefined;
  if (id.startsWith("rocco:")) return "textures/items/rocco/" + id.slice(6);
  const name = id.slice(10);
  // El escudo y el cuero del juego no sirven de icono (un modelo y unos grises para teñir): van los nuestros.
  if (name === "shield") return "textures/ui/rocco/escudo";
  if (name.startsWith("leather_")) return "textures/ui/rocco/cuero_" + gearSlot(id);
  const odd = { trident: "trident", bow: "bow_standby", crossbow: "crossbow_standby", turtle_helmet: "turtle_helmet" }[name];
  return "textures/items/" + (odd ?? name.replace("golden_", "gold_").replace("wooden_", "wood_"));
}

function itemName(stack) {
  if (stack.nameTag) return { text: stack.nameTag };
  const key = safe("nombre", () => stack.localizationKey);
  return key ? { translate: key } : { text: niceName(stack.typeId) };
}

function niceName(id) {
  const raw = id.replace(/^[a-z_]+:/, "").replace(/_/g, " ");
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function gearForm(rocco, player) {
  const g = gear(rocco);
  const pack = data(rocco, "pack", 0);
  const inv = inventoryOf(player);
  const yours = listItems(inv).filter(({ stack }) => gearSlot(stack.typeId) || stack.typeId.startsWith("rocco:mochila_")).slice(0, 14);
  const form = new ActionFormData().title(GEAR + displayName(rocco)).body(headerText(rocco));
  const wornButton = (slot, id) => form.button(
    // Con algo puesto alcanza con el nombre: el dibujo ya dice que lugar es, y las dos cosas no entran.
    { rawtext: id ? [itemName(new ItemStack(id, 1))] : [{ translate: "rocco.gear." + slot }, { text: ": -" }] },
    gearIcon(id) ?? (SLOT_ICON[slot] ? "textures/ui/empty_armor_slot_" + SLOT_ICON[slot] : undefined));
  for (const slot of GEAR_ORDER) wornButton(slot, g[slot]);
  wornButton("pack", pack ? "rocco:mochila_" + pack : undefined);
  for (let i = 0; i < 14; i++) {
    if (yours[i]) form.button({ rawtext: [itemName(yours[i].stack)] }, gearIcon(yours[i].stack.typeId));
    else form.button("");
  }
  form.button({ translate: "rocco.gear.all_off" });
  form.button({ translate: "rocco.gear.back" });
  form.button("", portrait(rocco));
  for (const [use, key, icon] of USES) {
    form.button({ rawtext: [{ text: usesOf(rocco) & use ? "§2✔ " : "§8✘ " }, { translate: key }] }, icon);
  }
  headerExtras(form, rocco, player);
  form.show(player).then((res) => {
    const pick = res.selection;
    if (res.canceled || pick === undefined || !rocco.isValid) return;
    if (USES[pick - 24]) toggleUse(rocco, USES[pick - 24][0]);
    if (pick === 22) return openMenu(rocco, player);
    if (pick === 21) {
      const worn = GEAR_ORDER.filter((s) => gear(rocco)[s]);
      for (const slot of worn) giveToPlayer(player, takeOff(rocco, slot));
      say(rocco, line(worn.length ? "unequip_done" : "unequip_nothing"), worn.length ? "happy" : "bored");
    } else if (pick < 6) {
      const stack = takeOff(rocco, GEAR_ORDER[pick]);
      if (stack) {
        giveToPlayer(player, stack);
        sound(rocco, "rocco.backpack_equip", 0.5);
      }
    } else if (pick === 6) removeBackpack(rocco, player);
    else if (yours[pick - 7]) {
      const { slot } = yours[pick - 7];
      const stack = inv.getItem(slot);
      if (stack && stack.typeId === yours[pick - 7].stack.typeId) {
        inv.setItem(slot, undefined);
        if (stack.typeId.startsWith("rocco:mochila_")) equipBackpack(rocco, player, stack);
        else equipFrom(rocco, player, stack);
      }
    }
    return gearForm(rocco, player);
  }).catch((e) => console.warn("[Rocco] equipo: " + e));
}

// ---------------------------------------------------------------- mochila

/** Con mochila no entra todo en una pantalla de cofre (27): se elige que pagina ver y despues se lo toca. */
function bagForm(rocco, player) {
  settle(rocco);
  const n = pages(rocco);
  if (n <= 1) return doVerb(rocco, player, "cofre", "");
  const perPage = Array.from({ length: n }, () => 0);
  for (const { slot } of carried(rocco)) if (perPage[Math.floor(slot / PAGE)] !== undefined) perPage[Math.floor(slot / PAGE)]++;
  const form = new ActionFormData().title({ translate: "rocco.menu.inventory" }).body({ translate: "rocco.bag.body" });
  perPage.forEach((used, i) => {
    const size = Math.min(PAGE, capacity(rocco) - i * PAGE);
    form.button({ rawtext: [{ translate: i ? "rocco.bag.page" : "rocco.bag.head", with: [String(i + 1)] }, { text: "\n" + used + "/" + size }] },
      i ? "textures/items/rocco/mochila_" + data(rocco, "pack", 0) : "textures/blocks/chest_front");
  });
  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined || !rocco.isValid) return;
    showPage(rocco, res.selection);
    doVerb(rocco, player, "cofre", "");
  });
  return undefined;
}

export function equipBackpack(rocco, player, held) {
  const tier = Number(held.typeId.replace("rocco:mochila_", "")) || 0;
  const before = data(rocco, "pack", 0);
  settle(rocco);
  if (before > 0) giveToPlayer(player, new ItemStack("rocco:mochila_" + before, 1));
  setData(rocco, "pack", tier);
  settle(rocco);
  safe("mochila", () => rocco.setProperty("rocco:pack", tier));
  const seen = json(rocco, "packs_seen", []);
  if (!seen.includes(tier)) {
    seen.push(tier);
    setJson(rocco, "packs_seen", seen);
  }
  showOff(rocco, "backpack_show");
  sound(rocco, "rocco.backpack_equip", 0.8);
}

export function removeBackpack(rocco, player) {
  const tier = data(rocco, "pack", 0);
  if (!tier) {
    say(rocco, line("backpack_none"), "bored");
    return;
  }
  setData(rocco, "pack", 0);
  safe("mochila", () => rocco.setProperty("rocco:pack", 0));
  giveToPlayer(player, new ItemStack("rocco:mochila_" + tier, 1));
  // Lo que ya no le entra, te lo da.
  settle(rocco);
  say(rocco, line("backpack_removed"), "happy");
}

// ---------------------------------------------------------------- lugares

function placesForm(rocco, player) {
  const places = json(rocco, "places", {});
  const names = Object.keys(places);
  const form = new ActionFormData()
    .title({ translate: "rocco.menu.places" })
    .body({ translate: "rocco.menu.places.body" })
    .button({ translate: "rocco.menu.places.save" }, "textures/ui/color_plus");
  for (const n of names) form.button(n);
  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined || !rocco.isValid) return;
    if (res.selection === 0) {
      new ModalFormData()
        .title({ translate: "rocco.menu.places.save" })
        .textField({ translate: "rocco.menu.places.name" }, "casa")
        .show(player)
        .then((r2) => {
          if (r2.canceled || !r2.formValues) return;
          savePlace(rocco, player, r2.formValues[0]);
        });
      return;
    }
    const name = names[res.selection - 1];
    const p = places[name];
    if (!p) return;
    placeOptions(rocco, player, name, p);
  });
}

function placeOptions(rocco, player, name, p) {
  new ActionFormData()
    .title(name)
    .body("X " + p.x + "  Y " + p.y + "  Z " + p.z + "\n" + p.d.replace("minecraft:", ""))
    .button({ translate: "rocco.menu.places.go" }, "textures/items/compass_item")
    .button({ translate: "rocco.menu.places.forget" }, "textures/ui/trash")
    .show(player)
    .then((res) => {
      if (res.canceled || res.selection === undefined || !rocco.isValid) return;
      if (res.selection === 0) {
        doVerb(rocco, player, "ir_a", name);
        return;
      }
      const all = json(rocco, "places", {});
      delete all[name];
      setJson(rocco, "places", all);
      say(rocco, line("place_forgotten", { place: name, name }), "happy");
    });
}

// ---------------------------------------------------------------- personalidad y ayuda

function personalityForm(rocco, player) {
  const mode = data(rocco, "mode", "chill");
  new ActionFormData()
    .title({ translate: "rocco.menu.personality" })
    .body({ translate: "rocco.menu.personality.body" })
    .button({ rawtext: [{ text: mode === "chill" ? "§2✓ " : "" }, { translate: "rocco.menu.mode.chill" }] })
    .button({ rawtext: [{ text: mode === "sin_filtro" ? "§2✓ " : "" }, { translate: "rocco.menu.mode.sin_filtro" }] })
    .show(player)
    .then((res) => {
      if (res.canceled || res.selection === undefined || !rocco.isValid) return;
      const next = res.selection === 0 ? "chill" : "sin_filtro";
      setData(rocco, "mode", next);
      safe("jardin", () => rocco.setProperty("rocco:garden", next === "chill"));
      play(rocco, "wave");
    });
}

function helpForm(rocco, player) {
  new ActionFormData()
    .title({ translate: "rocco.menu.help" })
    .body({ translate: aiReady(player) ? "rocco.help.body_ai" : "rocco.help.body" })
    .button({ translate: "gui.rocco.truco.yes" })
    .show(player);
}

