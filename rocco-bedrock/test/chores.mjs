// Los trabajos de Rocco, uno por uno, en un mundito de mentira: piso de piedra, cofres, huerta, arboles,
// animales y un horno. Camina persiguiendo su marcador como en el juego (ver physics en fake-server.js).
import { ItemStack } from "@minecraft/server";

export default async function chores({ p, rocco, overworld, run, say, inv, count, check, log, options, touch }) {
  const { rt, state, setData } = await import("./rocco.js");
  const { stopAll } = await import("./activities.js");
  const bag = inv(rocco);
  const clear = (c) => { for (let i = 0; i < c.size; i++) c.slots[i] = undefined; };
  const home = { x: 0.5, y: 0, z: 0.5 };
  const reset = async () => {
    say(p, "para");
    await run(5);
    stopAll(rocco);
    clear(bag);
    clear(inv(p));
    overworld.blocks.clear();
    overworld.boxes.clear();
    for (const e of [...overworld.entities]) if (e.typeId !== "rocco:rocco" && e.typeId !== "minecraft:player") e.remove();
    p.teleport(home);
    rocco.teleport({ x: 1.5, y: 0, z: 1.5 });
    p.looking = undefined;
    setData(rocco, "follow", true);
    await run(5);
  };
  let told = [];
  /** Se lo pide y espera a que termine. */
  const job = async (text, max = 6000) => {
    const from = log.messages.length;
    say(p, text);
    let t = 0;
    for (; t < max; t++) {
      await run(1);
      if (t > 5 && !rt(rocco).errand) break;
    }
    told = log.messages.slice(from).filter((m) => m.includes("<Rocco>"));
    return t < max;
  };
  const ok = (what, good) => check(what + (good ? "" : "  [" + told.join(" | ").slice(0, 400) + "]"), good);
  const give = (id, n = 1) => bag.addItem(new ItemStack(id, n));
  const chest = (x, z, ...items) => {
    const box = overworld.put(x, 0, z, "minecraft:chest").getComponent("minecraft:inventory").container;
    for (const [id, n] of items) box.addItem(new ItemStack(id, n));
    return box;
  };
  const tree = (x, z) => {
    overworld.put(x, -1, z, "minecraft:dirt");
    for (let y = 0; y < 4; y++) overworld.put(x, y, z, "minecraft:oak_log");
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) overworld.put(x + dx, 3, z + dz, "minecraft:oak_leaves", { persistent_bit: false });
  };
  const has = (c, id) => c.slots.reduce((n, s) => n + (s && s.typeId === id ? s.amount : 0), 0);

  if (state(rocco) !== "active") check("Rocco despierto para trabajar", false);

  // ---------- guardar y ordenar
  await reset();
  const a = chest(6, 2, ["minecraft:iron_ingot", 3]);
  const b = chest(8, 5);
  give("minecraft:iron_ingot", 10);
  give("minecraft:dirt", 20);
  ok("guardar: termina", await job("guarda todo en los cofres"));
  ok("guardar: el hierro con el hierro", has(a, "minecraft:iron_ingot") === 13);
  ok("guardar: no pierde nada", has(a, "minecraft:dirt") + has(b, "minecraft:dirt") === 20 && count(rocco, "minecraft:dirt") === 0);
  ok("guardar: camino hasta ahi", Math.hypot(rocco.location.x - 1.5, rocco.location.z - 1.5) > 2);
  a.addItem(new ItemStack("minecraft:bread", 2));
  b.addItem(new ItemStack("minecraft:bread", 5));
  ok("ordenar: termina", await job("ordena los cofres"));
  ok("ordenar: no pierde nada", has(a, "minecraft:bread") + has(b, "minecraft:bread") === 7 && has(a, "minecraft:iron_ingot") + has(b, "minecraft:iron_ingot") === 13);
  ok("ordenar: junta lo igual", has(a, "minecraft:bread") * has(b, "minecraft:bread") === 0);

  // ---------- traer, dar, tirar, juntar
  ok("traer: termina", await job("traeme 4 lingotes de hierro"));
  ok("traer: te da los 4", count(p, "minecraft:iron_ingot") === 4 || log.events.slice(-5).some((e) => e.includes("iron_ingot")));
  await reset();
  give("minecraft:bone", 9);
  await job("dame 3 huesos");
  ok("dar: 3 huesos", count(rocco, "minecraft:bone") === 6);
  await job("tira los huesos");
  ok("tirar: suelta el resto", count(rocco, "minecraft:bone") === 0);
  await reset();
  overworld.spawnItem(new ItemStack("minecraft:string", 7), { x: 5, y: 0, z: 3 });
  ok("juntar: termina", await job("junta las cosas del piso"));
  ok("juntar: lo levanta", count(rocco, "minecraft:string") === 7 && overworld.getEntities({ type: "minecraft:item" }).length === 0);

  // ---------- huerta
  await reset();
  for (let x = 3; x < 6; x++) {
    overworld.put(x, -1, 4, "minecraft:farmland");
    overworld.put(x, 0, 4, "minecraft:wheat", { growth: 7 });
  }
  const barn = chest(3, 8);
  ok("cosechar: termina", await job("cosecha el trigo"));
  ok("cosechar: replanta", [3, 4, 5].every((x) => overworld.getBlock({ x, y: 0, z: 4 }).typeId === "minecraft:wheat" && overworld.getBlock({ x, y: 0, z: 4 }).permutation.getState("growth") !== 7));
  ok("cosechar: lo guarda", has(barn, "minecraft:wheat") + count(rocco, "minecraft:wheat") === 3);
  await reset();
  for (let x = 3; x < 6; x++) overworld.put(x, -1, 4, "minecraft:farmland");
  give("minecraft:carrot", 5);
  ok("plantar: termina", await job("planta zanahorias"));
  ok("plantar: las tres", [3, 4, 5].every((x) => overworld.getBlock({ x, y: 0, z: 4 }).typeId === "minecraft:carrots") && count(rocco, "minecraft:carrot") === 2);
  await reset();
  for (let x = 3; x < 6; x++) overworld.put(x, -1, 4, "minecraft:grass_block");
  overworld.put(6, -1, 4, "minecraft:water");
  give("minecraft:stone_hoe");
  ok("arar: termina", await job("ara la tierra"));
  ok("arar: queda arada", [3, 4, 5].every((x) => overworld.getBlock({ x, y: -1, z: 4 }).typeId === "minecraft:farmland"));

  // ---------- madera y piedra
  await reset();
  tree(6, 6);
  give("minecraft:iron_axe");
  give("minecraft:oak_sapling", 1);
  ok("talar: termina", await job("tala un arbol"));
  ok("talar: los 4 troncos", count(rocco, "minecraft:oak_log") === 4);
  ok("talar: planta otro", overworld.getBlock({ x: 6, y: 0, z: 6 }).typeId === "minecraft:oak_sapling");
  await reset();
  overworld.put(5, 0, 5, "minecraft:oak_log");
  await job("tala un arbol");
  ok("talar: no toca la madera de una casa", overworld.getBlock({ x: 5, y: 0, z: 5 }).typeId === "minecraft:oak_log");
  await reset();
  give("minecraft:iron_pickaxe");
  ok("conseguir: termina", await job("consegui 5 piedras", 12000));
  ok("conseguir: 5 de piedra", count(p, "minecraft:cobblestone") === 5);
  await reset();
  overworld.put(4, 0, 2, "minecraft:oak_planks");
  p.looking = { x: 4, y: 0, z: 2 };
  ok("romper: termina", await job("rompe ese bloque"));
  ok("romper: lo que mirabas", overworld.getBlock({ x: 4, y: 0, z: 2 }).isAir && count(rocco, "minecraft:oak_planks") === 1);
  p.looking = { x: 4, y: -1, z: 2 };
  ok("poner: termina", await job("pone las tablas"));
  ok("poner: donde mirabas", overworld.getBlock({ x: 4, y: 0, z: 2 }).typeId === "minecraft:oak_planks");
  await reset();
  give("minecraft:torch", 10);
  ok("iluminar: termina", await job("ilumina esta zona"));

  // ---------- fabricar y cocinar
  await reset();
  give("minecraft:oak_log", 3);
  ok("craftear: termina", await job("fabrica una mesa de crafteo"));
  ok("craftear: sale la mesa", count(rocco, "minecraft:crafting_table") + count(p, "minecraft:crafting_table") === 1);
  await reset();
  give("minecraft:oak_log", 4);
  give("minecraft:iron_ingot", 3);
  ok("pico de hierro: termina", await job("haceme un pico de hierro", 8000));
  ok("pico de hierro: lo hace desde los troncos", count(rocco, "minecraft:iron_pickaxe") + count(p, "minecraft:iron_pickaxe") === 1 && count(rocco, "minecraft:iron_ingot") === 0);
  await reset();
  overworld.put(5, 0, 2, "minecraft:furnace");
  give("minecraft:beef", 3);
  give("minecraft:coal", 2);
  ok("horno: termina", await job("cocina 3 bifes", 8000));
  ok("horno: 3 bifes", count(rocco, "minecraft:cooked_beef") + count(p, "minecraft:cooked_beef") === 3);

  // ---------- animales
  await reset();
  for (let i = 0; i < 3; i++) overworld.spawnEntity("minecraft:sheep", { x: 5 + i, y: 0, z: 5 });
  give("minecraft:shears");
  ok("esquilar: termina", await job("esquila las ovejas"));
  ok("esquilar: las tres y junta la lana", overworld.getEntities({ type: "minecraft:sheep" }).every((s) => s.sheared) && count(rocco, "minecraft:white_wool") >= 3);
  give("minecraft:wheat", 6);
  ok("criar: termina", await job("cria las ovejas"));
  ok("criar: nacio una", overworld.getEntities({ type: "minecraft:sheep" }).length === 4 && count(rocco, "minecraft:wheat") === 4);
  for (let x = 3; x < 5; x++) {
    overworld.put(x, -1, 9, "minecraft:farmland");
    overworld.put(x, 0, 9, "minecraft:wheat", { growth: 7 });
  }
  const pantry = chest(2, 11);
  say(p, "cuida la casa");
  await run(1500);
  ok("cuidar la casa: cosecha solo", overworld.getBlock({ x: 3, y: 0, z: 9 }).permutation.getState("growth") !== 7 && rt(rocco).errand?.kind === "home");
  ok("cuidar la casa: guarda algo", pantry.emptySlotsCount < 27 || count(rocco, "minecraft:wheat") > 0);
  // Pegarle lo frena un rato pero no se olvida de lo que hacia.
  const { onRoccoHurt } = await import("./combat.js");
  onRoccoHurt(rocco, 1, { cause: "entityAttack", damagingEntity: p });
  await run(200);
  ok("cuidar la casa: un golpe no lo corta", rt(rocco).errand?.kind === "home");
  say(p, "seguime");
  await run(10);
  ok("seguime corta el cuidado", !rt(rocco).errand && !rocco.chasing);

  // ---------- pelear, comer, equiparse, puertas
  await reset();
  overworld.spawnEntity("minecraft:zombie", { x: 8, y: 0, z: 3 });
  ok("atacar: termina", await job("ataca al zombi"));
  ok("atacar: lo gana", overworld.getEntities({ type: "minecraft:zombie" }).length === 0);
  overworld.spawnEntity("minecraft:zombie", { x: 12, y: 0, z: 3 });
  give("minecraft:bow");
  give("minecraft:arrow", 3);
  ok("con el arco: termina", await job("usa el arco contra el zombi"));
  ok("con el arco: tira flechas", log.events.includes("flecha") && count(rocco, "minecraft:arrow") < 3);
  await reset();
  overworld.spawnEntity("minecraft:zombie", { x: 6, y: 0, z: 3 });
  ok("comerse un zombi: termina", await job("comete al zombi"));
  ok("comerse un zombi: no queda", overworld.getEntities({ type: "minecraft:zombie" }).length === 0);
  give("minecraft:bread", 2);
  give("minecraft:rotten_flesh", 2);
  ok("comer: termina", await job("come algo"));
  ok("comer: elige el pan", count(rocco, "minecraft:bread") === 1);
  give("minecraft:diamond_helmet");
  await job("equipate");
  ok("equiparse: casco de diamante", count(rocco, "minecraft:diamond_helmet") === 0 && rocco.getProperty("rocco:armor_head") > 0);
  overworld.put(5, 0, 5, "minecraft:oak_door", { open_bit: false });
  ok("puerta: termina", await job("abri la puerta"));
  ok("puerta: queda abierta", overworld.getBlock({ x: 5, y: 0, z: 5 }).permutation.getState("open_bit") === true);

  // ---------- pelear solo: postura, daño, escudo, desgaste, botella
  {
    const { world } = await import("@minecraft/server");
    const { equipFrom, gear, gearDetails } = await import("./combat.js");
    const { ANIMS } = await import("./gen/anims.js");
    const playing = (name) => rocco.getProperty("rocco:anim") === ANIMS[name].id;
    const trigger = (eventId) => world.afterEvents.dataDrivenEntityTrigger.fire({ entity: rocco, eventId });
    const always = Math.random;
    const fresh = async (x) => {
      await reset();
      rt(rocco).fight = null;
      rt(rocco).calmUntil = 0;
      return overworld.spawnEntity("minecraft:zombie", { x, y: 0, z: 1.5 });
    };
    let foe = await fresh(3.5);
    equipFrom(rocco, undefined, new ItemStack("minecraft:iron_sword", 1), true);
    trigger("rocco:target_on");
    await run(3);
    ok("pelea: se pone en guardia", playing("combat_idle"));
    log.damage = [];
    world.afterEvents.entityHitEntity.fire({ damagingEntity: rocco, hitEntity: foe });
    await run(2);
    ok("pelea: tira el golpe", playing("attack_swing") && log.damage.length === 0);
    await run(6);
    ok("pelea: la espada de hierro saca 7", log.damage[0] === "minecraft:zombie 7");
    ok("pelea: la espada se gasta", gearDetails(rocco, "main").d === 1);
    equipFrom(rocco, undefined, new ItemStack("minecraft:shield", 1), true);
    world.afterEvents.entityHitEntity.fire({ damagingEntity: rocco, hitEntity: foe });
    await run(16);
    ok("pelea: con escudo se cubre", rocco.getProperty("rocco:blocking") && playing("shield_block"));
    trigger("rocco:blocked");
    await run(2);
    ok("pelea: el escudo suena", log.sounds.includes("item.shield.block"));
    foe.applyDamage(50);
    await run(5);
    ok("pelea: baja el escudo al ganar", !rocco.getProperty("rocco:blocking") && !rt(rocco).fight);
    await run(80);
    ok("pelea: vuelve a lo de siempre", !playing("combat_idle"));
    const { takeOff } = await import("./combat.js");
    takeOff(rocco, "main");
    takeOff(rocco, "off");
    Math.random = () => 0.1;
    foe = await fresh(8);
    trigger("rocco:target_on");
    await run(3);
    ok("botella: la rompe para pelear", playing("bottle_smash"));
    Math.random = always;
    await run(45);
    ok("botella: le queda el pico", gear(rocco).main === "rocco:botella_rota" && !rt(rocco).errand);
    for (let i = 0; i < 40; i++) {
      foe.getComponent("minecraft:health").currentValue = 20;
      rocco.teleport({ x: 7, y: 0, z: 1.5 });
      world.afterEvents.entityHitEntity.fire({ damagingEntity: rocco, hitEntity: foe });
      await run(13);
    }
    ok("botella: a los 40 golpes se hace pedazos", !gear(rocco).main && log.particles.includes("rocco:glass_shard"));
    foe = await fresh(9);
    equipFrom(rocco, undefined, new ItemStack("minecraft:bow", 1), true);
    give("minecraft:arrow", 5);
    const shots = log.events.filter((e) => e === "flecha").length;
    trigger("rocco:target_on");
    await run(90);
    ok("arco: dispara solo", log.events.filter((e) => e === "flecha").length >= shots + 2 && count(rocco, "minecraft:arrow") <= 3);
    foe.applyDamage(50);
    await run(60);
    ok("arco: termina al ganar", !rt(rocco).errand && !rt(rocco).fight);
    takeOff(rocco, "main");
    // La que tiras vos.
    inv(p).setItem(0, new ItemStack("rocco:roco_cola_empty", 2));
    const use = () => world.afterEvents.itemUse.fire({ source: p, itemStack: inv(p).getItem(0) });
    use();
    ok("botella: se tira", log.events.includes("botella") && inv(p).getItem(0).amount === 1);
    const flying = overworld.getEntities({ type: "rocco:botella_lanzada" })[0];
    world.afterEvents.projectileHitBlock.fire({ projectile: flying, dimension: overworld, location: flying.location });
    ok("botella: se rompe al pegar", !flying.isValid);
    p.isSneaking = true;
    p.looking = { x: 3, y: -1, z: 3 };
    use();
    ok("botella: agachado queda la botella rota", inv(p).slots.some((i) => i?.typeId === "rocco:botella_rota") && !inv(p).slots.some((i) => i?.typeId === "rocco:roco_cola_empty"));
    p.isSneaking = false;
  }

  // ---------- se cuida solo
  await reset();
  {
    const { usesOf, toggleUse, POTIONS, GOLDEN } = await import("./care.js");
    const health = rocco.getComponent("minecraft:health");
    const r = rt(rocco);
    const calm = () => { r.lastHurtAt = -9999; r.calmUntil = 0; r.fight = null; r.nextFood = r.nextPotion = r.nextGolden = 0; };
    // Si justo anda en un gesto suyo (un mate, bailar), come cuando termina: la vida se le pone cuando esta libre.
    const free = async () => { for (let i = 0; i < 1200 && (r.task || r.scene || r.pose !== "stand"); i++) await run(1); };
    const settled = async (hp) => {
      for (let turn = 0; turn < 5; turn++) {
        await free();
        health.setCurrentValue(hp);
        await run(21);
        if (r.errand || !r.task) break;
      }
      for (let i = 0; i < 200 && r.errand; i++) await run(1);
    };
    give("minecraft:bread", 2);
    give("minecraft:golden_apple");
    rocco.setDynamicProperty("rocco:saturation", undefined);
    calm();
    await settled(18);
    ok("cuidarse: con la vida bien no come", count(rocco, "minecraft:bread") === 2);
    await settled(8);
    ok("cuidarse: lastimado come un pan", count(rocco, "minecraft:bread") === 1);
    const before = health.currentValue;
    await run(150);
    ok("cuidarse: recien comido se cura al doble", health.currentValue - before >= 4);
    calm();
    r.lastHurtAt = r.calmUntil = 1e9;
    await settled(5);
    ok("cuidarse: sin permiso no gasta la manzana", count(rocco, "minecraft:golden_apple") === 1 && count(rocco, "minecraft:bread") === 1);
    toggleUse(rocco, GOLDEN);
    await settled(5);
    ok("cuidarse: con permiso y en apuros, si", count(rocco, "minecraft:golden_apple") === 0);
    toggleUse(rocco, GOLDEN);
    check("cuidarse: los permisos vuelven", usesOf(rocco) === 1 && !(usesOf(rocco) & POTIONS));
    calm();
    health.setCurrentValue(20);
  }

  // ---------- pescar, encantar, lugares
  await reset();
  for (let x = 6; x < 10; x++) for (let z = 0; z < 4; z++) overworld.put(x, -1, z, "minecraft:water");
  give("minecraft:fishing_rod");
  ok("pescar: termina", await job("pesca 2 peces", 8000));
  ok("pescar: saca algo", count(rocco, "minecraft:cod") >= 1);
  await reset();
  {
    const { setHeldItem } = await import("./items.js");
    setHeldItem(p, new ItemStack("minecraft:diamond_pickaxe", 1));
    ok("encantar: termina", await job("encantame el pico con eficiencia", 4000));
    ok("encantar: queda encantado", inv(p).slots.some((s) => s?.magic?.length) || !!p.getComponent("minecraft:equippable").getEquipment("Mainhand")?.magic?.length);
    setHeldItem(p, undefined);
  }
  await reset();
  p.teleport({ x: 30, y: 0, z: 10 });
  say(p, "recorda este lugar como mina");
  await run(5);
  p.teleport(home);
  const from = log.messages.length;
  say(p, "llevame a la mina");
  await run(5);
  for (let i = 0; i < 4000 && rt(rocco).errand; i++) {
    await run(1);
    if (i % 10 === 0) p.teleport({ x: rocco.location.x - 1, y: 0, z: rocco.location.z });
  }
  told = log.messages.slice(from - 1);
  ok("llevame: llega", Math.hypot(rocco.location.x - 30, rocco.location.z - 10) < 6);

  // ---------- sin camino, aparece igual
  await reset();
  chest(9, 9);
  give("minecraft:dirt", 5);
  options.stuck = true;
  ok("trabado: igual llega con su puff", await job("guarda todo") && count(rocco, "minecraft:dirt") === 0);
  options.stuck = false;

  // ---------- mochila con paginas
  await reset();
  const { showPage, settle, capacity } = await import("./bag.js");
  for (let i = 0; i < 40; i++) give("minecraft:iron_pickaxe");
  check("mochila 3: 81 lugares", capacity(rocco) === 81);
  bag.setItem(60, new ItemStack("minecraft:diamond", 5));
  showPage(rocco, 2);
  ok("mochila: la pagina 3 se ve", bag.getItem(6)?.typeId === "minecraft:diamond");
  settle(rocco);
  ok("mochila: vuelve todo a su lugar", bag.getItem(60)?.typeId === "minecraft:diamond" && count(rocco, "minecraft:iron_pickaxe") === 40);
  ok("clic: abre el cofre del juego", touch(rocco) === true);
  await run(12);
  ok("clic: levanta la tapa", rt(rocco).lid?.step === "open");
  onRoccoHurt(rocco, 1, { cause: "entityAttack", damagingEntity: p });
  await run(5);
  ok("un golpe le cierra la tapa", !rt(rocco).lid);
  await reset();
}
