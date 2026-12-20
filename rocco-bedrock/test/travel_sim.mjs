// Acompañarte (agua, vuelo, bote, caballo, lobo), la tumba que se muda y el cofre de ender.
export default async function ({ p, rocco, overworld, run, say, inv, count, touch, check, log, lastRocco, world, ItemStack }) {
  const { rt } = await import("./rocco.js");
  const { stopAll } = await import("./activities.js");
  let r = rt(rocco);
  const trip = () => r.trip?.name;
  const st = () => rocco.getDynamicProperty("rocco:state");
  stopAll(rocco);
  say(p, "seguime");
  await run(60);

  // ---------- volar
  p.location = { x: 5, y: 10, z: 5 };
  p.isFlying = true;
  p.isOnGround = false;
  await run(10);
  check("despega con vos", trip() === "fly_takeoff");
  for (let i = 0; i < 60; i++) {
    p.location = { ...p.location, z: p.location.z + 0.5 };
    await run(1);
  }
  check("planea al lado tuyo", trip() === "fly_glide" && Math.hypot(rocco.location.x - p.location.x, rocco.location.z - p.location.z) < 4);
  p.getComponent("minecraft:equippable").setEquipment("Mainhand", undefined); // el regalo al azar pudo ser una etiqueta
  check("volando no abre el cofre", !touch(rocco));
  const said = log.messages.length;
  say(p, "cebame un mate");
  await run(3);
  check("volando dice que no puede", log.messages.length > said && trip() === "fly_glide" && !r.task);
  p.location = { x: 0.5, y: 0, z: 0.5 };
  p.isFlying = false;
  p.isOnGround = true;
  await run(40);
  check("aterriza", !r.trip && rocco.events.includes("rocco:travel_end"));

  // ---------- flotar, bucear y salir
  for (let x = 10; x <= 24; x++) for (let z = -8; z <= 8; z++) for (let y = -5; y < 0; y++) overworld.put(x, y, z, "minecraft:water", { liquid_depth: 0 });
  rocco.teleport({ x: 17.5, y: -1, z: 0.5 });
  p.location = { x: 15.5, y: -1.2, z: 0.5 };
  rocco.isInWater = true;
  rocco.isOnGround = false;
  p.isInWater = true;
  await run(60);
  check("flota con el patito", /^float_(idle|swim)$/.test(trip() ?? ""));
  inv(p).setItem(0, undefined);
  check("flotando si abre el cofre", touch(rocco));
  await run(20);
  p.rotation = { x: 20, y: 0 };
  await run(60);
  check("y despues sigue flotando", /^float_/.test(trip() ?? ""));
  p.location = { x: 15.5, y: -4, z: 0.5 };
  await run(60);
  check("bucea con vos", /^swim_under/.test(trip() ?? "") && rocco.location.y < -2);
  p.location = { x: 15.5, y: -1.2, z: 0.5 };
  await run(60);
  check("sube a flotar", /^float_/.test(trip() ?? ""));

  // ---------- el barquito
  const vessel = overworld.spawnEntity("minecraft:boat", { x: 15.5, y: -0.2, z: 0.5 });
  p.ridingOn = vessel;
  p.isInWater = false;
  await run(60);
  check("se sube a su barquito", trip() === "boat_idle");
  for (let i = 0; i < 30; i++) {
    vessel.location = { ...vessel.location, z: vessel.location.z - 0.2 };
    p.location = { ...vessel.location };
    await run(1);
  }
  check("rema a tu lado", trip() === "boat_row");
  p.ridingOn = undefined;
  p.location = { x: 0.5, y: 0, z: 0.5 };
  for (let i = 0; i < 60 && (r.trip || rocco.isInWater || rocco.location.y < -0.1); i++) await run(20);
  check("y al bajarte sale del agua", !r.trip && rocco.location.y >= -0.1);

  // ---------- a caballo
  const horse = overworld.spawnEntity("minecraft:horse", { x: 1.5, y: 0, z: 1.5 });
  horse.saddled = true;
  rocco.teleport({ x: 2.5, y: 0, z: 1.5 });
  rocco.isInWater = false;
  rocco.isOnGround = true;
  p.ridingOn = horse;
  await run(60);
  check("se sube con vos al caballo", rocco.ridingOn === p && trip() === "ride_horse_idle" && rocco.getProperty("rocco:mount") === 1);
  say(p, "bajate");
  await run(40);
  check("se baja si se lo pedis", !rocco.ridingOn && !r.trip && rocco.getProperty("rocco:mount") === 0);
  await run(40);
  check("y no se vuelve a subir solo", !r.trip);
  p.ridingOn = undefined;
  await run(10);

  // ---------- el lobo
  const wolf = overworld.spawnEntity("minecraft:wolf", { x: 3.5, y: 0, z: 3.5 });
  wolf.components["minecraft:is_tamed"] = {};
  say(p, "subite al lobo");
  await run(5);
  check("sin permiso no se sube", !r.trip);
  inv(p).setItem(0, undefined);
  touch(wolf, true);
  await run(3);
  check("le das permiso", JSON.stringify(p.actionbar ?? "").includes("rocco.wolf.allowed"));
  say(p, "subite al lobo");
  await run(40);
  check("se sube al lobo", /^ride_wolf/.test(trip() ?? "") && Math.abs(rocco.location.y - wolf.location.y - 0.844) < 0.1);
  say(p, "traeme un palo");
  await run(5);
  check("para trabajar se baja", !/^ride_wolf/.test(trip() ?? ""));
  wolf.remove();
  await run(60);
  stopAll(rocco);

  // ---------- el cofre de ender
  const chest = overworld.put(3, 0, -3, "minecraft:ender_chest");
  world.afterEvents.playerPlaceBlock.fire({ player: p, block: chest });
  for (let i = 0; i < 20 && rocco.getDynamicProperty("rocco:ender") !== true; i++) await run(20);
  check("se come el cofre de ender", rocco.getDynamicProperty("rocco:ender") === true && overworld.getBlock({ x: 3, y: 0, z: -3 }).isAir);
  await run(200);
  check("avisa a todos", p.inbox.some((m) => m.includes("rocco.ender.unlocked")));

  // ---------- morirse con el poder, y la tumba que se muda
  stopAll(rocco);
  inv(rocco).setItem(5, new ItemStack("minecraft:diamond", 3));
  const kept = count(rocco, "minecraft:diamond");
  world.afterEvents.dataDrivenEntityTrigger.fire({ entity: rocco, eventId: "rocco:died" });
  await run(330);
  check("con el poder no pierde nada", st() === "grave" && count(rocco, "minecraft:diamond") === kept);
  await run(6100);
  check("a los 5 minutos se muda a donde reapareces", p.inbox.some((m) => m.includes("rocco.grave.moved")) && Math.hypot(rocco.location.x - 40, rocco.location.z - 40) < 6);
  say(p, "rocco veni");
  await run(5);
  check("si lo llamas, la tumba viene", st() === "grave" && Math.hypot(rocco.location.x - p.location.x, rocco.location.z - p.location.z) < 6);
  touch(rocco);
  await run(200);
  check("y lo desenterras", st() === "active");

  // ---------- cruzar un portal
  const nether = world.getDimension("minecraft:nether");
  p.dimension = nether;
  world.afterEvents.playerDimensionChange.fire({ player: p });
  await run(30);
  const found = () => [overworld, nether].flatMap((d) => d.entities.filter((e) => e.typeId === "rocco:rocco" && e.isValid));
  const things = inv(rocco).slots.filter((s) => s).length;
  check("cruza el portal con vos y con sus cosas", found().length === 1 && found()[0].dimension === nether && inv(found()[0]).slots.filter((s) => s).length === things && things > 0);
  rocco = found()[0];
  // Igual, pero su zona ya se habia descargado.
  p.dimension = overworld;
  rocco.unloaded = true;
  world.afterEvents.playerDimensionChange.fire({ player: p });
  await run(60);
  check("vuelve uno solo", found().length === 1);
  rocco = found()[0];
  inv(rocco).setItem(5, undefined);
  r = rt(rocco);
  check("lo busca aunque su zona este descargada", rocco.dimension === overworld && !rocco.unloaded);
  // El juego lo paso solo y lo dejo en un portal que no es por donde saliste (con /tp).
  rocco.teleport({ x: 10, y: 0, z: 10 }, { dimension: nether });
  p.dimension = nether;
  p.location = { x: 12, y: 0, z: 10 };
  await run(30);
  rocco.teleport({ x: 155, y: 0, z: 150 }, { dimension: overworld });
  rocco.unloaded = true;
  p.dimension = overworld;
  p.location = { x: 2, y: 0, z: 2 };
  world.afterEvents.playerDimensionChange.fire({ player: p });
  await run(600);
  check("lo busca por los portales de alrededor", found().length === 1 && !rocco.unloaded && Math.hypot(rocco.location.x - p.location.x, rocco.location.z - p.location.z) < 8);
  say(p, "quedate aca");
  await run(30);
  rocco.teleport({ x: 900, y: 0, z: 900 });
  await run(30);
  rocco.unloaded = true;
  say(p, "que haces?");
  await run(20);
  check("avisa que esta lejos", rocco.unloaded && p.inbox.some((m) => m.includes("rocco.command.far")));
  say(p, "veni rocco");
  await run(40);
  check("lo llamas de lejisimo y viene", !rocco.unloaded && Math.hypot(rocco.location.x - p.location.x, rocco.location.z - p.location.z) < 6);
  p.dimension = overworld;
  rocco.teleport({ x: 2.5, y: 0, z: 0.5 }, { dimension: overworld });
  for (const key of [...overworld.blocks.keys()]) if (overworld.blocks.get(key).type.id === "minecraft:water") overworld.blocks.delete(key);
  await run(20);
  return rocco;
}
