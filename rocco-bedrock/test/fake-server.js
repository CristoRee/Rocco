// Una imitacion chica de @minecraft/server para correr los scripts de Rocco en Node.
export const log = { messages: [], warns: [], events: [], sounds: [], particles: [], spawned: [] };

let tick = 0;
let nextRunId = 1;
const timeouts = new Map();
const intervals = new Map();

function signal() {
  const subs = [];
  return {
    subs,
    subscribe(fn, opts) { subs.push({ fn, opts }); return fn; },
    unsubscribe(fn) { const i = subs.findIndex((s) => s.fn === fn); if (i >= 0) subs.splice(i, 1); },
    fire(ev) { for (const s of [...subs]) s.fn(ev); },
  };
}

export const CommandPermissionLevel = { Any: 0, GameDirectors: 1, Admin: 2 };
export const CustomCommandParamType = { String: "String", Integer: "Integer" };
export const CustomCommandStatus = { Success: 0, Failure: 1 };
export const GameMode = { Creative: "Creative", Survival: "Survival" };
export const HudVisibility = { Hide: 0, Reset: 1 };
export const HudElement = { HorseHealth: 10 };

export const EnchantmentTypes = {};
const LEVELS = { sharpness: 5, unbreaking: 3, mending: 1, protection: 4, efficiency: 5, smite: 5 };
export class EnchantmentType {
  constructor(id) { this.id = id.includes(":") ? id : "minecraft:" + id; this.maxLevel = LEVELS[this.id.slice(10)] ?? 1; }
}

const NOT_ITEMS = /^minecraft:(reeds|carrots|potatoes|\w+ \w+)$/;
const ITEMS = new Set(("iron_ingot gold_ingot copper_ingot diamond coal charcoal stick torch oak_planks birch_planks oak_log birch_log wheat wheat_seeds carrot potato bread beef cooked_beef " +
  "bone dirt cobblestone chest furnace crafting_table door arrow bow iron_helmet iron_pickaxe wooden_pickaxe stone_pickaxe diamond_pickaxe iron_axe stone_hoe shears white_wool red_wool egg feather leather cod fishing_rod string oak_sapling").split(" "));
export const ItemTypes = { get: (id) => (!NOT_ITEMS.test(id) && ITEMS.has(id.replace("minecraft:", "")) ? { id } : undefined) };
export const BlockTypes = { get: (id) => ({ id }) };

const DURABLE = /_(pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots)$|:(shears|fishing_rod|bow|crossbow|trident|shield|botella_rota)$/;
export class ItemStack {
  get localizationKey() { return "item." + this.typeId.replace("minecraft:", "") + ".name"; }
  get maxAmount() { return DURABLE.test(this.typeId) || /mate|bucket$|mochila|bed$/.test(this.typeId) ? 1 : /egg$|roco_cola/.test(this.typeId) ? 16 : 64; }
  isStackableWith(o) { return o.typeId === this.typeId && this.maxAmount > 1 && JSON.stringify(o.props) === JSON.stringify(this.props); }
  constructor(typeId, amount = 1) {
    this.typeId = typeId.includes(":") ? typeId : "minecraft:" + typeId;
    this.amount = amount;
    this.nameTag = undefined;
    this.props = {};
  }
  setDynamicProperty(id, value) { this.props[id] = value; }
  getDynamicProperty(id) { return this.props[id]; }
  getComponent(id) {
    const foods = ["beef", "bread", "apple", "cooked_beef", "porkchop", "torta_frita", "asado_de_tira", "mate", "roco_cola"];
    if (id === "minecraft:food" && foods.some((f) => this.typeId.endsWith(f))) return { nutrition: 4 };
    if (id === "minecraft:durability" && DURABLE.test(this.typeId)) {
      const stack = this;
      return { maxDurability: this.typeId === "rocco:botella_rota" ? 40 : 250, get damage() { return stack.wear ?? 0; }, set damage(v) { stack.wear = v; } };
    }
    if (id === "minecraft:enchantable" && DURABLE.test(this.typeId)) {
      this.magic ??= [];
      const list = this.magic;
      return {
        getEnchantments: () => [...list], getEnchantment: (t) => list.find((e) => e.type.id === t.id),
        canAddEnchantment: (e) => !list.some((x) => x.type.id === e.type.id) && !!LEVELS[e.type.id.slice(10)] && e.level <= e.type.maxLevel,
        addEnchantment: (e) => { list.push(e); }, addEnchantments: (all) => { list.push(...all); },
      };
    }
    return undefined;
  }
  clone() { const s = new ItemStack(this.typeId, this.amount); s.props = { ...this.props }; s.wear = this.wear; s.nameTag = this.nameTag; if (this.magic) s.magic = [...this.magic]; return s; }
}

export class Container {
  constructor(size) { this.size = size; this.slots = new Array(size).fill(undefined); }
  getItem(i) { const s = this.slots[i]; return s ? s.clone() : undefined; }
  setItem(i, s) {
    if (i < 0 || i >= this.size) throw new Error("lugar fuera del contenedor: " + i);
    if (s && s.amount > s.maxAmount) throw new Error("stack de mas: " + s.typeId + " x" + s.amount);
    this.slots[i] = s ? s.clone() : undefined;
  }
  get emptySlotsCount() { return this.slots.filter((s) => !s).length; }
  swapItems(a, b, other) { const x = this.slots[a]; this.slots[a] = other.slots[b]; other.slots[b] = x; }
  addItem(stack) {
    // Como el juego: el mate no se apila (de a 1) y lo guardado conserva sus propiedades.
    const max = stack.typeId === "rocco:mate" ? 1 : 64;
    const same = (s) => JSON.stringify(s.props || {}) === JSON.stringify(stack.props || {});
    let left = stack.amount;
    for (let i = 0; i < this.size && left > 0; i++) {
      const s = this.slots[i];
      if (s && s.typeId === stack.typeId && same(s) && s.amount < max) { const add = Math.min(max - s.amount, left); s.amount += add; left -= add; }
    }
    for (let i = 0; i < this.size && left > 0; i++) {
      if (!this.slots[i]) { const add = Math.min(max, left); const put = stack.clone(); put.amount = add; this.slots[i] = put; left -= add; }
    }
    return left > 0 ? new ItemStack(stack.typeId, left) : undefined;
  }
}

const FARM = { "minecraft:sheep": 1, "minecraft:cow": 1, "minecraft:chicken": 1, "minecraft:pig": 1 };
export class MolangVariableMap { setFloat(k, v) { if (!Number.isFinite(v)) throw new Error("molang " + k + ": " + v); } }
let nextEntityId = 1;
export class Entity {
  isInWater = false;
  isOnGround = true;
  constructor(typeId, dimension, location) {
    this.id = String(nextEntityId++);
    this.typeId = typeId;
    this.dimension = dimension;
    this.location = { ...location };
    this.isValid = true;
    this.nameTag = "";
    this.props = {};
    this.dyn = {};
    this.events = [];
    this.rotation = { x: 0, y: 0 };
    this.components = {};
    if (typeId === "rocco:rocco") {
      Object.assign(this.props, { "rocco:anim": 0, "rocco:seq": 0, "rocco:face": 0, "rocco:talk": false, "rocco:eating": false, "rocco:plant": true, "rocco:safe": true,
        "rocco:pack": 0, "rocco:garden": false, "rocco:gone": false, "rocco:tilt": 0, "rocco:mount": 0, "rocco:mate": false, "rocco:bits": 0, "rocco:armor_head": 0, "rocco:armor_chest": 0,
        "rocco:armor_legs": 0, "rocco:armor_feet": 0, "rocco:weapon": 0, "rocco:weapon_mat": 0, "rocco:shield": false, "rocco:blocking": false });
      this.components["minecraft:inventory"] = { container: new Container(216) };
      this.components["minecraft:health"] = health(20);
      this.components["minecraft:tameable"] = { tame: (p) => { this.owner = p; return true; } };
    }
    if (FARM[typeId]) {
      this.baby = false;
      this.sheared = false;
      this.components["minecraft:health"] = health(10);
    }
    if (/zombie/.test(typeId)) this.components["minecraft:health"] = health(20);
    if (typeId === "minecraft:arrow" || typeId === "rocco:botella_lanzada") this.components["minecraft:projectile"] = { shoot: (v) => { if (!Number.isFinite(v.x + v.y + v.z)) throw new Error("tiro roto"); log.events.push(typeId === "minecraft:arrow" ? "flecha" : "botella"); } };
    if (typeId === "rocco:truco_silla") {
      this.props["rocco:for_rocco"] = false;
      const riders = [];
      this.components["minecraft:rideable"] = { addRider: (e) => { riders.push(e); return true; }, ejectRiders: () => { riders.length = 0; }, riders };
    }
    if (typeId === "rocco:truco_mesa") this.props["rocco:size"] = 0;
    if (typeId === "rocco:boya") Object.assign(this.props, { "rocco:tip_x": 0, "rocco:tip_y": 0, "rocco:tip_z": 0, "rocco:bite": false, "rocco:reel": false });
    if (typeId === "rocco:truco_carta") this.props["rocco:card"] = 40;
  }
  runCommand(cmd) {
    const m = /^replaceitem entity @s slot\.weapon\.mainhand 0 (\S+)$/.exec(cmd);
    const loot = /^loot replace entity @s slot\.weapon\.mainhand 0 loot "rocco\/(\w+)"$/.exec(cmd);
    if (loot) {
      this.mainhand = "rocco:" + loot[1];
      return { successCount: 1 };
    }
    if (!m && /^tickingarea /.test(cmd)) return { successCount: 1 };
    if (!m) throw new Error("comando no simulado: " + cmd);
    this.mainhand = m[1] === "air" ? undefined : m[1];
    return { successCount: 1 };
  }
  getProperty(k) { if (!(k in this.props)) throw new Error("propiedad desconocida " + k + " en " + this.typeId); return this.props[k]; }
  setProperty(k, v) {
    if (!this.isValid) throw new Error("entidad invalida");
    if (!(k in this.props)) throw new Error("propiedad desconocida " + k + " en " + this.typeId);
    if (typeof this.props[k] !== typeof v) throw new Error("tipo incorrecto para " + k + ": " + typeof v);
    this.props[k] = v;
  }
  getDynamicProperty(k) { return this.dyn[k]; }
  setDynamicProperty(k, v) { if (!this.isValid) throw new Error("entidad invalida"); this.dyn[k] = v; }
  getComponent(id) {
    if (id === "minecraft:riding") return this.ridingOn ? { entityRidingOn: this.ridingOn } : undefined;
    if (id === "minecraft:rideable" && (this.typeId === "minecraft:player" || this.typeId === "minecraft:wolf")) {
      const seat = this;
      return { addRider: (e) => { e.ridingOn = seat; return true; }, ejectRider: (e) => { e.ridingOn = undefined; }, getRiders: () => seat.dimension.entities.filter((e) => e.ridingOn === seat) };
    }
    if (id === "minecraft:is_saddled") return this.saddled ? {} : undefined;
    if (id === "minecraft:is_baby") return this.baby ? {} : undefined;
    if (id === "minecraft:type_family") return { hasTypeFamily: (f) => f === "monster" && /zombie|skeleton|creeper/.test(this.typeId) };
    if (id === "minecraft:is_sheared") return this.sheared ? {} : undefined;
    return this.components[id.includes(":") ? id : "minecraft:" + id];
  }
  getRotation() { return { ...this.rotation }; }
  lookAt() {}
  applyKnockback() {}
  clearVelocity() { this.velocity = { x: 0, y: 0, z: 0 }; }
  applyImpulse(v) {
    if (!Number.isFinite(v.x + v.y + v.z)) throw new Error("envion roto");
    this.velocity = { ...v };
  }
  getVelocity() { return this.velocity ?? { x: 0, y: 0, z: 0 }; }
  tryTeleport(loc, opts) { this.teleport(loc, opts); return true; }
  triggerEvent(e) {
    if (!this.isValid) throw new Error("entidad invalida");
    if (e === "minecraft:on_sheared") this.sheared = true;
    if (e === "minecraft:entity_born") this.baby = true;
    const walk = /^rocco:walk_(\w+)$/.exec(e);
    if (walk) this.chasing = walk[1] === "end" ? undefined : "rocco:meta_" + walk[1];
    this.events.push(e); log.events.push(this.typeId + " " + e); }
  teleport(loc, opts) { this.location = { ...loc }; if (opts?.dimension && opts.dimension !== this.dimension) { this.dimension.entities = this.dimension.entities.filter((e) => e !== this); this.dimension = opts.dimension; this.dimension.entities.push(this); } if (opts?.rotation) this.rotation = opts.rotation; }
  setRotation(r) { this.rotation = r; }
  getViewDirection() { return { x: 0, y: 0, z: 1 }; }
  remove() { this.isValid = false; this.dimension.entities = this.dimension.entities.filter((e) => e !== this); world.afterEvents.entityRemove.fire({ removedEntityId: this.id, typeId: this.typeId }); }
  applyDamage(n) {
    const h = this.components["minecraft:health"];
    (log.damage ??= []).push(this.typeId + " " + n);
    if (h) h.currentValue -= n;
    if (h && h.currentValue <= 0 && (FARM[this.typeId] || /zombie/.test(this.typeId))) this.remove();
    return true;
  }
  addEffect() {}
  removeEffect() {}
  getHeadLocation() { return { x: this.location.x, y: this.location.y + 1, z: this.location.z }; }
}

function health(max) {
  return { currentValue: max, effectiveMax: max, setCurrentValue(v) { this.currentValue = v; return true; }, resetToMaxValue() { this.currentValue = max; } };
}

export class Player extends Entity {
  constructor(name, dimension, location) {
    super("minecraft:player", dimension, location);
    this.name = name;
    this.isSneaking = false;
    this.isSleeping = false;
    this.isGliding = false;
    this.isFlying = false;
    this.inbox = [];
    this.components["minecraft:inventory"] = { container: new Container(36) };
    this.components["minecraft:health"] = health(20);
    const self = this;
    this.components["minecraft:equippable"] = {
      getEquipment(slot) { return slot === "Mainhand" ? self.getComponent("inventory").container.getItem(0) : undefined; },
      setEquipment(slot, s) { if (slot === "Mainhand") self.getComponent("inventory").container.setItem(0, s); return true; },
    };
    this.looking = undefined;
    this.inputInfo = { getMovementVector: () => ({ x: 0, y: 0 }) };
    this.onScreenDisplay = { setActionBar: (t) => { this.actionbar = t; }, setHudVisibility: (v, e) => { this.hud = v; } };
  }
  getEntitiesFromViewDirection() { return []; }
  getGameMode() { return "Survival"; }
  getSpawnPoint() { return this.spawnPoint; }
  getHeadLocation() { return { x: this.location.x, y: this.location.y + 1.6, z: this.location.z }; }
  getBlockFromViewDirection() { return this.looking ? { block: this.dimension.getBlock(this.looking), face: "Up", faceLocation: { x: 0.5, y: 1, z: 0.5 } } : undefined; }
  sendMessage(m) { const t = typeof m === "string" ? m : JSON.stringify(m); this.inbox.push(t); log.messages.push(this.name + " <- " + t); }
}

// Un mundo de bloques: piso de piedra en y < 0, aire arriba y lo que ponga cada prueba.
export class BlockPermutation {
  constructor(id, states = {}) { this.type = { id }; this.states = states; }
  static resolve(id, states) {
    if (/^minecraft:(bone|stick|coal|wheat_seeds|iron_\w*axe|bread)$/.test(id)) throw new Error("no es un bloque: " + id);
    return new BlockPermutation(id, states);
  }
  getState(k) { return this.states[k]; }
  withState(k, v) { return new BlockPermutation(this.type.id, { ...this.states, [k]: v }); }
}
const AIR = new BlockPermutation("minecraft:air");
const STONE = new BlockPermutation("minecraft:stone");
const THIN = /air|torch|crop|wheat|carrots|potatoes|sapling|reeds|water|_bush|stem$|nether_wart/;
export class BlockVolume { constructor(from, to) { this.from = from; this.to = to; } }
const keyOf = (l) => Math.floor(l.x) + "," + Math.floor(l.y) + "," + Math.floor(l.z);

class Block {
  constructor(dimension, loc) { this.dimension = dimension; this.x = Math.floor(loc.x); this.y = Math.floor(loc.y); this.z = Math.floor(loc.z); this.key = keyOf(loc); }
  get permutation() { return this.dimension.blocks.get(this.key) ?? (this.y < 0 ? STONE : AIR); }
  get typeId() { return this.permutation.type.id; }
  get location() { return { x: this.x, y: this.y, z: this.z }; }
  get isAir() { return this.typeId === "minecraft:air"; }
  get isLiquid() { return this.typeId === "minecraft:water"; }
  get isWaterlogged() { return false; }
  isLiquidBlocking() { return !THIN.test(this.typeId); }
  setPermutation(p) { this.dimension.blocks.set(this.key, p); }
  setType(id) { this.setPermutation(new BlockPermutation(id)); }
  getComponent(id) {
    if (id !== "minecraft:inventory" || !/chest|barrel|furnace/.test(this.typeId)) return undefined;
    const boxes = this.dimension.boxes;
    if (!boxes.has(this.key)) boxes.set(this.key, new Container(/furnace/.test(this.typeId) ? 3 : 27));
    return { container: boxes.get(this.key) };
  }
}

const LOOT = {
  "minecraft:wheat": () => [new ItemStack("minecraft:wheat", 1), new ItemStack("minecraft:wheat_seeds", 2)], "minecraft:stone": () => [new ItemStack("minecraft:cobblestone", 1)],
  "minecraft:iron_ore": () => [new ItemStack("minecraft:raw_iron", 1)],
};

class Dimension {
  constructor(id) { this.id = id; this.entities = []; this.blocks = new Map(); this.boxes = new Map(); this.heightRange = { min: -64, max: 320 }; }
  getBlocks(volume, filter) {
    const out = [];
    const { from, to } = volume;
    if ((to.x - from.x + 1) * (to.y - from.y + 1) * (to.z - from.z + 1) > 32768) throw new Error("volumen demasiado grande");
    if (filter.includeTypes.includes("minecraft:stone")) for (let x = from.x; x <= to.x; x++) for (let z = from.z; z <= to.z; z++) for (let y = from.y; y <= to.y; y++) { if (this.getBlock({ x, y, z }).typeId === "minecraft:stone") out.push({ x, y, z }); }
    for (const [key, p] of this.blocks) {
      const [x, y, z] = key.split(",").map(Number);
      if (p.type.id !== "minecraft:stone" && filter.includeTypes.includes(p.type.id) && x >= from.x && x <= to.x && y >= from.y && y <= to.y && z >= from.z && z <= to.z) out.push({ x, y, z });
    }
    return { getBlockLocationIterator: () => out[Symbol.iterator]() };
  }
  getBlockFromRay() { return undefined; }
  getTopmostBlock({ x, z }) { return this.getBlock({ x, y: -1, z }); }
  getLightLevel() { return 15; }
  getBiome() { return { id: "minecraft:plains" }; }
  isChunkLoaded() { return true; }
  runCommand(cmd) {
    const m = /^tickingarea (?:add circle (-?\d+) (-?\d+) (-?\d+) [124] (?:rocco\d+[ab]|busca\d+[a-e])|remove (?:rocco\d+[ab]|busca\d+[a-e]))$/.exec(cmd);
    if (!m) throw new Error("comando no simulado: " + cmd);
    // Cargar una zona trae lo que habia ahi.
    if (m[1]) for (const e of this.entities) if (e.unloaded && Math.hypot(e.location.x - m[1], e.location.z - m[3]) < 40) e.unloaded = false;
    return { successCount: 1 };
  }
  getEntities(q) {
    return this.entities.filter((e) => e.isValid && !e.unloaded && (!q?.type || e.typeId === q.type) && (!q?.families || (q.families.includes("monster") && /zombie|skeleton|creeper/.test(e.typeId)))
      && (!q?.maxDistance || Math.hypot(e.location.x - q.location.x, e.location.y - q.location.y, e.location.z - q.location.z) <= q.maxDistance));
  }
  spawnEntity(type, loc) {
    const e = new Entity(type, this, loc);
    this.entities.push(e);
    log.spawned.push(type);
    return e;
  }
  spawnItem(stack, loc) {
    log.events.push("item " + stack.typeId + " x" + stack.amount);
    const e = new Entity("minecraft:item", this, loc);
    e.components["minecraft:item"] = { itemStack: stack.clone() };
    this.entities.push(e);
    return e;
  }
  spawnParticle(id) { log.particles.push(id); }
  playSound(id) { log.sounds.push(id); }
  getBlock(loc) { return new Block(this, loc); }
  put(x, y, z, id, states) { this.blocks.set(x + "," + y + "," + z, new BlockPermutation(id, states)); return this.getBlock({ x, y, z }); }
}

const dims = { "minecraft:overworld": new Dimension("minecraft:overworld"), "minecraft:nether": new Dimension("minecraft:nether"), "minecraft:the_end": new Dimension("minecraft:the_end") };
const worldDyn = {};

export const StructureSaveMode = { Memory: "Memory", World: "World" };
const structures = new Map();
// Guarda y pone criaturas enteras (es como Rocco cambia de dimension).
const structureManager = {
  delete: (id) => structures.delete(id),
  createFromWorld(id, dimension, from, to, { includeBlocks, includeEntities }) {
    if (includeBlocks || !includeEntities) throw new Error("estructura: se esperaban solo criaturas");
    structures.set(id, dimension.entities.filter((e) => e.isValid && !e.unloaded && e.typeId !== "minecraft:player"
      && ["x", "y", "z"].every((k) => e.location[k] >= from[k] && e.location[k] < to[k] + 1))
      .map((e) => ({ e, offset: { x: e.location.x - from.x, y: e.location.y - from.y, z: e.location.z - from.z } })));
  },
  place(id, dimension, at) {
    for (const { e, offset } of structures.get(id)) {
      const copy = dimension.spawnEntity(e.typeId, { x: at.x + offset.x, y: at.y + offset.y, z: at.z + offset.z });
      Object.assign(copy, { dyn: { ...e.dyn }, props: { ...e.props }, nameTag: e.nameTag, owner: e.owner, rotation: e.rotation });
      const bag = e.components["minecraft:inventory"]?.container;
      if (bag) copy.components["minecraft:inventory"].container.slots = bag.slots.map((s) => s?.clone());
    }
  },
};

export const world = {
  structureManager,
  players: [],
  getDimension: (id) => dims[id],
  getPlayers() { return this.players.filter((p) => p.isValid); },
  getDynamicProperty: (k) => worldDyn[k],
  setDynamicProperty: (k, v) => { worldDyn[k] = v; },
  getTimeOfDay: () => 6000,
  getDay: () => 3,
  getAbsoluteTime: () => tick,
  getEntity: (id) => Object.values(dims).flatMap((d) => d.entities).find((e) => e.id === id && e.isValid),
  getDefaultSpawnLocation: () => ({ x: 40, y: 32767, z: 40 }),
  getLootTableManager: () => ({
    generateLootFromBlock: (b) => (LOOT[b.typeId] ?? (() => [new ItemStack(b.typeId, 1)]))(),
    getLootTable: (path) => ({ path }), generateLootFromTable: () => [new ItemStack("minecraft:cod", 1)],
  }),
  afterEvents: {
    playerSpawn: signal(), playerInteractWithEntity: signal(), entityHitEntity: signal(), entityHurt: signal(),
    dataDrivenEntityTrigger: signal(), entityRemove: signal(), entityHealthChanged: signal(), itemCompleteUse: signal(), playerLeave: signal(),
    entityDie: signal(), playerDimensionChange: signal(), playerPlaceBlock: signal(), itemUse: signal(), projectileHitBlock: signal(), projectileHitEntity: signal(),
    weatherChange: signal(), playerBreakBlock: signal(),
  },
  beforeEvents: { playerLeave: signal(), chatSend: signal(), playerInteractWithEntity: signal() },
};

export const system = {
  get currentTick() { return tick; },
  run(fn) { return this.runTimeout(fn, 0); },
  runTimeout(fn, delay = 0) { const id = nextRunId++; timeouts.set(id, { at: tick + Math.max(0, delay), fn }); return id; },
  runInterval(fn, every = 1) { const id = nextRunId++; intervals.set(id, { every: Math.max(1, every), fn, next: tick + every }); return id; },
  clearRun(id) { timeouts.delete(id); intervals.delete(id); },
  sendScriptEvent(id, message) { if (message.length > 2048) throw new Error("evento de mas de 2048 letras: " + id); log.events.push("scriptevent " + id); system.afterEvents.scriptEventReceive.fire({ id, message }); },
  beforeEvents: { startup: signal() },
  afterEvents: { scriptEventReceive: signal() },
};

export const commands = {};

export function startup() {
  system.beforeEvents.startup.fire({ customCommandRegistry: { registerCommand(def, fn) {
    if ((def.mandatoryParameters?.length ?? 0) + (def.optionalParameters?.length ?? 0) > 8) throw new Error("mas de 8 parametros: " + def.name);
    commands[def.name] = fn;
  } } });
}

export function advance(n = 1, onError = (e) => { throw e; }) {
  for (let i = 0; i < n; i++) {
    tick++;
    physics();
    for (const [id, t] of [...timeouts]) {
      if (t.at <= tick) { timeouts.delete(id); try { t.fn(); } catch (e) { onError(e); } }
    }
    for (const iv of intervals.values()) {
      if (iv.next <= tick) { iv.next = tick + iv.every; try { iv.fn(); } catch (e) { onError(e); } }
    }
  }
}

/** Rocco camina hacia su marcador, como con el buscador de caminos del juego. Los hornos cocinan. */
export const options = { stuck: false };
function physics() {
  for (const d of Object.values(dims)) {
    for (const e of d.entities) {
      // El envion del viaje: con eso se mueve.
      if (e.velocity && e.isValid) {
        e.location = { x: e.location.x + e.velocity.x, y: e.location.y + e.velocity.y, z: e.location.z + e.velocity.z };
        e.isOnGround = e.velocity.y <= 0 && d.getBlock({ ...e.location, y: e.location.y - 0.01 }).isLiquidBlocking();
        if (e.isOnGround) e.location.y = Math.max(e.location.y, Math.ceil(e.location.y - 0.01));
        e.isInWater = d.getBlock(e.location).typeId === "minecraft:water";
        // Sin viaje tiene gravedad: en el agua se hunde.
        if (e.isInWater && e.events.lastIndexOf("rocco:travel_end") > Math.max(...["air", "water", "horse", "wolf"].map((n) => e.events.lastIndexOf("rocco:travel_" + n)))) e.location.y -= 0.04;
      }
      if (e.typeId !== "rocco:rocco" || !e.chasing || options.stuck) continue;
      const to = d.entities.find((x) => x.typeId === e.chasing)?.location;
      if (!to) continue;
      const dx = to.x - e.location.x, dy = to.y - e.location.y, dz = to.z - e.location.z;
      const len = Math.hypot(dx, dy, dz);
      const k = len < 0.25 ? 1 : 0.25 / len;
      e.location = { x: e.location.x + dx * k, y: e.location.y + dy * k, z: e.location.z + dz * k };
    }
    for (const [key, p] of d.blocks) {
      if (p.type.id !== "minecraft:furnace" || tick % 200) continue;
      const c = d.boxes.get(key);
      if (!c || !c.slots[0] || !c.slots[1]) continue;
      c.slots[0].amount--;
      if (!c.slots[0].amount) c.slots[0] = undefined;
      if (c.slots[2]) c.slots[2].amount++;
      else c.slots[2] = new ItemStack("minecraft:cooked_beef", 1);
    }
  }
}

export function addPlayer(name) {
  const p = new Player(name, dims["minecraft:overworld"], { x: 0.5, y: 0, z: 0.5 });
  world.players.push(p);
  return p;
}
