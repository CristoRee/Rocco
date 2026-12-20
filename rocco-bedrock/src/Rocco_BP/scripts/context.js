// Lo que esta pasando ahora, como lineas "- Clave: valor" para la IA (RoccoContextBuilder de Java). Va en
// ingles porque el prompt esta en ingles; Rocco igual contesta en castellano.
import { world } from "@minecraft/server";
import { data, json, ownerId, rt, calmFace } from "./rocco.js";
import { dist2, now, randInt, safe, tamed } from "./util.js";
import { carried, capacity, contents } from "./bag.js";
import { heldItem, inventoryOf, isFood } from "./items.js";
import { findBlocks, findStorage, openStorage, SEARCH_RADIUS, STORAGE } from "./storage.js";
import { gear, gearDetails, targetsOf } from "./combat.js";
import { usesOf } from "./care.js";
import { colaReady } from "./activities.js";
import { directions } from "./chores_misc.js";

const short = (id) => String(id).replace(/^minecraft:/, "");
const monster = (e) => !!safe("familia", () => e.getComponent("minecraft:type_family")?.hasTypeFamily("monster"));

let weather = "clear";
world.afterEvents.weatherChange.subscribe((e) => {
  if (short(e.dimension).includes("overworld")) weather = { Clear: "clear", Rain: "rain", Thunder: "thunderstorm" }[e.newWeather] ?? weather;
});

function timeOfDay() {
  const t = world.getTimeOfDay();
  return t < 5000 ? "morning" : t < 11000 ? "midday" : t < 13000 ? "sunset" : t < 22000 ? "night" : "dawn";
}

function tally(stacks, limit) {
  const totals = new Map();
  for (const s of stacks) totals.set(s.typeId, (totals.get(s.typeId) ?? 0) + s.amount);
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id, n]) => short(id) + " x" + n).join(", ");
}

function magicOf(stack) {
  const list = safe("encantamientos", () => stack.getComponent("minecraft:enchantable")?.getEnchantments()) ?? [];
  return list.map((e) => short(e.type.id) + " " + e.level).join(", ");
}

/** "minecraft:iron_pickaxe (durability 120 of 250, efficiency 3)". */
function toolText(stack) {
  const wear = safe("desgaste", () => stack.getComponent("minecraft:durability"));
  const parts = [];
  if (wear) parts.push("durability " + (wear.maxDurability - wear.damage) + " of " + wear.maxDurability);
  const magic = magicOf(stack);
  if (magic) parts.push(magic);
  return stack.typeId + (parts.length ? " (" + parts.join(", ") + ")" : stack.amount > 1 ? " x" + stack.amount : "");
}

const hasWear = (stack) => !!safe("desgaste", () => stack.getComponent("minecraft:durability"));

function ownInventory(rocco) {
  const stacks = carried(rocco).map((c) => c.stack);
  if (!stacks.length) return "empty";
  const tools = stacks.filter(hasWear).slice(0, 10).map(toolText);
  const rest = stacks.filter((s) => !hasWear(s));
  const totals = new Map();
  for (const s of rest) totals.set(s.typeId, (totals.get(s.typeId) ?? 0) + s.amount);
  return [...tools, ...[...totals].slice(0, 30).map(([id, n]) => id + " x" + n)].join(", ");
}

function highlights(player) {
  const stacks = contents(inventoryOf(player)).map((c) => c.stack);
  if (!stacks.length) return "empty";
  const sum = (test) => stacks.filter(test).reduce((n, s) => n + s.amount, 0);
  return tally(stacks, 8) + "; food items: " + sum(isFood) + "; torches: " + sum((s) => /torch$/.test(s.typeId)) + "; carries a bed: " + (sum((s) => /bed$/.test(s.typeId)) ? "yes" : "no");
}

/** Los cofres se miran como mucho cada 20 segundos: recorrerlos en cada frase se notaba. */
function chests(rocco, player) {
  const r = rt(rocco);
  if (r.chestsSeen && now() - r.chestsSeen.at < 400) return r.chestsSeen.text;
  const found = findStorage(rocco, player, SEARCH_RADIUS / 2);
  const stacks = [];
  for (const at of found.slice(0, 16)) for (const { stack } of contents(openStorage(rocco.dimension, at))) stacks.push(stack);
  const text = !found.length ? "none" : found.length + " (with: " + (tally(stacks, 15) || "nothing") + ")";
  r.chestsSeen = { at: now(), text };
  return text;
}

function lookingAt(player) {
  const entity = safe("mira", () => player.getEntitiesFromViewDirection({ maxDistance: 12 }))?.[0]?.entity;
  const block = safe("mira", () => player.getBlockFromViewDirection({ maxDistance: 7 }))?.block;
  if (entity && !entity.typeId.startsWith("rocco:")) return short(entity.typeId) + (entity.nameTag ? ' named "' + entity.nameTag + '"' : "");
  return block ? block.typeId + (STORAGE.includes(block.typeId) ? " (it is a chest)" : "") : undefined;
}

function countOf(entities) {
  const counts = new Map();
  for (const e of entities) counts.set(short(e.typeId), (counts.get(short(e.typeId)) ?? 0) + 1);
  return [...counts].slice(0, 8).map(([id, n]) => id + " x" + n).join(", ");
}

const POSES = { stand: "standing", sit: "sitting", sleep: "asleep" };
const TRIPS = { air: "flying next to the player", surface: "floating on the water with your rubber duck", under: "diving with your goggles", boat: "rowing your own little boat", ride: "riding" };

/** Que esta haciendo, en ingles. */
export function doing(rocco) {
  const r = rt(rocco);
  if (r.trip) return TRIPS[r.trip.kind] ?? "travelling";
  if (r.errand) return "working: " + r.errand.kind + (r.errand.status && r.errand.status !== r.errand.kind ? " (" + r.errand.status + ")" : "");
  if (r.scene) return "in the middle of " + (r.scene.kind ?? "something");
  if (r.task === "share") return "sharing mate with the player";
  if (r.task) return { mate: "drinking mate", dance: "dancing", cola: "drinking a Roco Cola", eat: "eating" }[r.task] ?? r.task;
  return "nothing in particular";
}

/** Todas las lineas. Puede tardar un par de milisegundos: una vez por pedido a la IA. */
export function rightNow(rocco, player, deeds) {
  const facts = [];
  const add = (key, value) => value !== undefined && value !== "" && facts.push("- " + key + ": " + value);
  const at = rocco.location;
  const health = (e) => {
    const h = e.getComponent("minecraft:health");
    return h ? Math.round(h.currentValue) + " of " + Math.round(h.effectiveMax) : undefined;
  };
  add("Time of day", timeOfDay());
  add("Weather", weather);
  add("Dimension", short(rocco.dimension.id));
  add("Biome", short(safe("bioma", () => rocco.dimension.getBiome(at).id) ?? "") || undefined);
  add("World day", world.getDay() + 1);
  add("Player health", health(player));
  const hunger = safe("hambre", () => player.getComponent("minecraft:player.hunger"));
  if (hunger) add("Player hunger", Math.round(hunger.currentValue) + " of 20");
  add("Player level", player.level);
  add("Player height (Y)", Math.floor(player.location.y));
  const held = heldItem(player);
  add("Player is holding", held ? toolText(held) : "nothing");
  add("Player inventory highlights", highlights(player));
  const around = (safe("cerca", () => rocco.dimension.getEntities({ location: at, maxDistance: 16 })) ?? []).filter((e) => e.id !== rocco.id && !e.typeId.startsWith("rocco:"));
  add("Hostile mobs nearby", countOf(around.filter(monster)));
  add("What you are doing", doing(rocco));
  add("What you did and said recently (oldest first; this is the real record, trust it)", deeds);
  add("Your inventory (carried in your lid/backpack, NOT worn: you can store or give any of it)", ownInventory(rocco));
  const pack = data(rocco, "pack", 0);
  add("Your backpack", pack ? "number " + pack + " of 6 (" + capacity(rocco) + " slots in total)" : "none (27 slots in your lid)");
  add("Chests nearby", chests(rocco, player));
  const near = (types, radius) => findBlocks(rocco.dimension, at, types.map((t) => "minecraft:" + t), radius, 4).length > 0;
  add("Crafting table nearby", near(["crafting_table"], 12) ? "yes" : "no");
  add("Furnace nearby", near(["furnace", "lit_furnace", "smoker", "lit_smoker", "blast_furnace", "lit_blast_furnace"], 14) ? "yes" : "no");
  add("The player is looking at", lookingAt(player));
  const rest = data(rocco, "enchant_ready", 0) - Date.now();
  add("Your enchanting power", rest > 0 ? "resting, ready again in " + Math.ceil(rest / 60000) + " minutes" : "ready to use");
  add("Your Roco Cola for the player", colaReady(rocco) ? "ready" : "cooling down");
  const places = Object.entries(json(rocco, "places", {}));
  add("Places you remember", places.length ? places.map(([name, p]) => name + " (" + (p.d === player.dimension.id ? directions(player.location, p) : "en " + short(p.d)) + ")").join(", ") : "none yet");
  add("Adult animals nearby", countOf(around.filter((e) => !monster(e) && e.getComponent("minecraft:breedable") && !e.getComponent("minecraft:is_baby"))));
  add("Villagers nearby", countOf(around.filter((e) => /villager/.test(e.typeId))));
  add("Pets nearby", countOf(around.filter(tamed)));
  add("You are following the player", rt(rocco).errand?.kind === "home" ? "no, you are looking after the place" : data(rocco, "follow", true) ? "yes" : "no, they asked you to wait");
  add("Your health", health(rocco) + (data(rocco, "saturation", 0) > 0 ? " (you ate recently: healing faster)" : " (you heal by yourself little by little)"));
  const uses = usesOf(rocco);
  add("You may use on your own", [uses & 1 && "food when hurt", uses & 2 && "potions", uses & 4 && "golden apples in trouble"].filter(Boolean).join(", ") || "nothing (only if the player asks)");
  const worn = Object.entries(gear(rocco)).map(([slot, id]) => id + (gearDetails(rocco, slot).e?.length ? " (enchanted)" : ""));
  add("What you are wearing (only these are equipped; anything else is just carried)", worn.join(", ") || "nothing");
  const targets = targetsOf(rocco);
  const who = [targets & 1 && "hostile mobs", targets & 2 && "peaceful mobs", targets & 4 && "other players"].filter(Boolean).join(", ");
  add("You may attack", who ? who + " (set in your menu; never your owner)" : "nobody (set in your menu)");
  add("Your ender chest power", data(rocco, "ender", false) ? "yes: you keep everything if you die" : "no (an ender chest would give it to you)");
  add("Your posture", POSES[rt(rocco).pose]);
  const death = safe("muerte", () => JSON.parse(String(world.getDynamicProperty("rocco:death:" + player.id) ?? "null")));
  if (death) add("Where the player last died", death.x + ", " + death.y + ", " + death.z + " (in " + short(death.d) + ", day " + death.day + ")");
  add("Your current mood", calmFace(rocco));
  return facts.join("\n");
}

/** "walked 120 blocks, mined nothing": lo que hizo el jugador desde la ultima vez (para lo que dice por su cuenta). */
const tracks = new Map();
export function trackPlayer(player) {
  const t = tracks.get(player.id) ?? { walked: 0, mined: 0, kills: 0, since: now(), stillSince: now(), at: { ...player.location } };
  const step = Math.hypot(player.location.x - t.at.x, player.location.z - t.at.z);
  if (step < 40) t.walked += step;
  if (step > 0.5) t.stillSince = now();
  t.at = { ...player.location };
  tracks.set(player.id, t);
}
world.afterEvents.playerBreakBlock.subscribe((e) => { const t = tracks.get(e.player.id); if (t) t.mined++; });
world.afterEvents.entityDie.subscribe((e) => { const t = tracks.get(e.damageSource?.damagingEntity?.id); if (t) t.kills++; });
world.afterEvents.entityDie.subscribe((e) => {
  const p = e.deadEntity;
  safe("muerte", () => world.setDynamicProperty("rocco:death:" + p.id, JSON.stringify({ x: Math.floor(p.location.x), y: Math.floor(p.location.y), z: Math.floor(p.location.z), d: p.dimension.id, day: world.getDay() + 1 })));
}, { entityTypes: ["minecraft:player"] });

export function activityOf(player) {
  const t = tracks.get(player.id);
  if (!t) return "nothing special to report";
  const minutes = Math.max(1, Math.floor((now() - t.since) / 1200));
  const parts = ["in the last " + minutes + " minutes: walked " + Math.round(t.walked) + " blocks, " + (t.mined ? "mined " + t.mined + " blocks" : "mined nothing")
    + ", " + (t.kills ? "killed " + t.kills + " mobs" : "killed nothing")];
  const still = Math.floor((now() - t.stillSince) / 1200);
  if (still >= 3) parts.push("has barely moved from the same spot for " + still + " minutes");
  if (player.location.y < 40 && player.dimension.id === "minecraft:overworld") parts.push("is underground (Y " + Math.floor(player.location.y) + ")");
  if (player.isInWater) parts.push("is in the water");
  Object.assign(t, { walked: 0, mined: 0, kills: 0, since: now() });
  return parts.join("; ");
}

export const inDanger = (player) => {
  const h = player.getComponent("minecraft:health");
  if (h && h.currentValue <= h.effectiveMax * 0.4) return true;
  return (safe("cerca", () => player.dimension.getEntities({ location: player.location, maxDistance: 8, families: ["monster"] })) ?? []).length > 0;
};

export { ownerId, dist2, randInt };
