"""Las particulas de Rocco para Bedrock, con las mismas cuentas que en Java.

Como se ve y se mueve cada una sale de RoccoParticles.java (los Look se leen solos; las que tienen clase
propia estan en OWN). Cuantas salen, de donde y con que velocidad sale de RoccoParticleFx.java (EMIT).

Tres cosas de Bedrock que hay que saber:
- La direccion del emisor se normaliza: su largo NO es la velocidad. Por eso la velocidad de cada una se
  calcula una vez en variables (v.vx, v.vy, v.vz, en bloques por segundo) y se usa en la direccion y en
  minecraft:particle_initial_speed.
- El tamaño es la mitad del lado, igual que quadSize en Java.
- Lo que sale de un localizador viene con X e Y al reves y gira con el hueso: por eso cada uno cuelga de un
  hueso "up_" que anula todo eso (upright_bones en client_gen.py) y aca se trabaja en los ejes del mundo.
"""
import math

TURN = 57.29578


def num(x):
    return round(x, 5)


def spread(a):
    """spread(random, a) de Java: parejo entre -a y a."""
    return "math.random(%s, %s)" % (num(-a), num(a)) if a else "0"


def between(a, b):
    return "math.random(%s, %s)" % (num(a), num(b))


def emit(count=1, vel=(0, 0, 0), at=(0, 0, 0), setup=""):
    """count: numero o [min, max]. vel (bloques por tick) y at (bloques): numero, o expresion de Molang."""
    return {"count": count, "vel": vel, "at": at, "setup": setup}


S = spread
# El frente de Rocco y para donde va. Los pone la animacion (pre_effect_script, ver build.py).
FRONT = ("v.front_x", "v.front_z")


def ahead(speed, side=0.0):
    """Para adelante (o para atras, con menos), mas un poco al costado."""
    return ("v.front_x * %s - v.front_z * (%s)" % (num(speed), side), 0, "v.front_z * %s + v.front_x * (%s)" % (num(speed), side))


def cone(count, slow, fast):
    """Un cono de 25 grados hacia donde mira (v.look_*)."""
    side = " + math.random(-0.4663, 0.4663)"
    setup = "v.cx = v.look_x%s; v.cy = v.look_y%s; v.cz = v.look_z%s; v.cs = %s / math.sqrt(v.cx * v.cx + v.cy * v.cy + v.cz * v.cz);" % (
        side, side, side, between(slow, fast))
    return emit(count, ("v.cx * v.cs", "v.cy * v.cs", "v.cz * v.cs"), setup=setup)


EMIT = {
    "bliss_flower": emit([3, 5], at=(S(0.25), between(0, 0.1), S(0.25))),
    "mate_steam": emit([2, 3], at=(S(0.05), 0.02, S(0.05))),
    "magic_rune": emit(1, vel=ahead(0.04)),
    "magic_spark": emit(2, vel=ahead(0.02)),
    "magic_burst": emit(1, at=("v.front_x * 0.3", 0, "v.front_z * 0.3")),
    "leaf_sparkle": emit(1, (S(0.01), 0.02, S(0.01))),
    "leaf_burst": emit([4, 6], (S(0.12), between(0.05, 0.15), S(0.12))),
    "speed_leaf": emit(1, ahead(-0.45), (S(0.2), S(0.2), S(0.2))),
    "wind_streak": emit(1, ahead(-0.5), setup="v.side = math.random(0, 1) > 0.5 ? 0.6 : -0.6;",
                        at=("v.front_x * 0.6 - v.front_z * v.side", 0, "v.front_z * 0.6 + v.front_x * v.side")),
    "wind_puff": emit(1, (S(0.03), S(0.02), S(0.03))),
    "wind_tear": emit(1, ahead(-0.25, "math.random(-0.04, 0.04)")),
    "land_dust": emit(6, ("math.cos(v.turn) * 0.06", 0.01, "math.sin(v.turn) * 0.06"), (0, 0.05, 0), "v.turn = math.random(0, 360);"),
    "duck_pop": emit(6, (S(0.12), S(0.1), S(0.12))),
    "water_drop": emit([2, 3], (S(0.14), between(0.06, 0.12), S(0.14))),
    "think_dot": emit(1, (S(0.005), 0.02, S(0.005))),
    "clap_spark": emit([3, 4], (S(0.06), S(0.04), S(0.06))),
    "confetti": emit(14, (S(0.12), between(0.18, 0.3), S(0.12))),
    "music_note": emit(1, (0, 0.03, 0)),
    "dance_sparkle": emit(2, (0, 0.005, 0), (S(0.1), S(0.1), S(0.1))),
    "cola_fizz": emit([2, 4], (S(0.005), 0.04, S(0.005)), (S(0.04), 0, S(0.04))),
    "cola_pop": emit([6, 8], (S(0.08), between(0.06, 0.11), S(0.08))),
    "refresh_sparkle": emit([3, 5], ("math.cos(v.turn) * math.cos(v.tilt) * 0.04", "math.sin(v.tilt) * 0.04", "math.sin(v.turn) * math.cos(v.tilt) * 0.04"),
                            setup="v.turn = math.random(0, 360); v.tilt = math.random(-60, 60);"),
    "hic_bubble": emit(1, (0, 0.015, 0)),
    "swing_sparkle": emit(1),
    "proud_sparkle": emit([4, 6], (S(0.05), between(0.12, 0.17), S(0.05))),
    "ender_spark": emit([3, 5], ("-math.sin(v.turn) * 0.04", 0.02, "math.cos(v.turn) * 0.04"),
                        ("math.cos(v.turn) * 0.3", S(0.15), "math.sin(v.turn) * 0.3"), "v.turn = math.random(0, 360);"),
    "ender_burst": emit(1),
    "ender_ring": emit([8, 12], ("math.cos(v.turn) * 0.12", 0, "math.sin(v.turn) * 0.12"), setup="v.turn = math.random(0, 360);"),
    "dirt_clod": emit([4, 7], (S(0.1), between(0.1, 0.15), S(0.1)), (0, 0.06, 0)),
    "heart_pop": emit([2, 4], (S(0.01), 0.04, S(0.01)), (S(0.2), 0, S(0.2))),
    "friend_glow": emit([3, 5], (S(0.015), 0.02, S(0.015)), (S(0.2), S(0.2), S(0.2))),
    "joy_tear": emit(1, (S(0.02), 0.03, S(0.02))),
    "seed_pop": emit(1, (S(0.04), 0.1, S(0.04))),
    "butterfly": emit(1),
    "petal": emit([3, 5], (S(0.04), between(0.05, 0.09), S(0.04))),
    "grill_smoke": emit([1, 2], (S(0.008), 0.03, S(0.008)), (S(0.12), 0, S(0.12))),
    "heat_wave": emit(1, (0, 0.06, 0), (S(0.1), 0, S(0.1))),
    "ember": emit([1, 2], (S(0.02), 0.05, S(0.02)), (S(0.1), 0, S(0.1))),
    "fat_sizzle": emit([2, 3], (S(0.05), between(0.1, 0.15), S(0.05)), (S(0.08), 0, S(0.08))),
    "flame_burst": emit(1),
    "oil_bubble": emit(2, (0, 0.008, 0), (S(0.1), 0, S(0.1))),
    "oil_splash": emit([2, 3], (S(0.07), between(0.1, 0.15), S(0.07))),
    "oil_drip": emit(1),
    "flour_puff": emit(3, (S(0.01), 0.01, S(0.01)), (S(0.08), 0, S(0.08))),
    "glass_shard": emit(8, (S(0.15), between(0.05, 0.2), S(0.15))),
    # Las lanza el script (burp.js), que les dice para donde mira el que eructa.
    "burp_wind": cone(6, 0.8, 1.1),
    "burp_leaf": cone(2, 0.5, 0.9),
    "burp_puff": cone(3, 0.15, 0.15),
}

# Las que larga el servidor en Java con sendParticles: de a una, el script las reparte (burst en rocco.js).
# Nombre: (la imagen y la fisica de cual, el largo de la velocidad al azar en bloques por tick).
SINGLES = {"magic_burst_one": ("magic_burst", 0.0), "refresh_sparkle_one": ("refresh_sparkle", 0.02), "mate_steam_one": ("mate_steam", 0.01)}
for _name, (_, _speed) in SINGLES.items():
    EMIT[_name] = emit(1, (S(_speed * 1.5), S(_speed * 1.5), S(_speed * 1.5)))

# La fraccion de vida que paso.
LIFE = "(v.particle_age / v.particle_lifetime)"
TICKS = "(v.particle_age * 20)"


def fade(start):
    if start <= 0:
        return "1 - " + LIFE
    return "math.clamp((1 - %s) / %s, 0, 1)" % (LIFE, num(1 - start))


# Las que en Java tienen clase propia. Vida en ticks; size: [minimo, maximo] al nacer; grow: cuanto queda al
# final; wander: velocidad en bloques por tick que cambia con el tiempo, como (amplitud, radianes por tick,
# desfase en grados) para cada eje; drag y gravity como en Particle de Java.
OWN = {
    "bliss_flower": {"life": (30, 40), "size": (0.12, 0.18), "grow": 0.5, "drag": 1.0, "rise": 0.02, "alpha": fade(0.6),
                     "wander": {"x": (0.006, 0.25, 0), "z": (0.006, 0.25, 90)}, "roll": (-17.2, 17.2), "spin": 0.03, "frames": "pick"},
    "mate_steam": {"life": (20, 30), "size": (0.08, 0.08), "grow": 2.5, "drag": 0.98, "gravity": -0.01, "rise": 0.025,
                   "drift": 0.005, "alpha": "0.6 * (1 - %s)" % LIFE, "frames": "age"},
    "magic_rune": {"life": (20, 20), "size": (0.1, 0.14), "grow": 1.0, "drag": 1.0, "alpha": fade(0), "bright": True,
                   "wander": {"x": (0.02, 0.6, 90), "y": (0.01, 0.42, 0), "z": (0.02, 0.6, 0)}, "roll": (0, 360), "spin": 0.15, "frames": "pick"},
    "magic_spark": {"life": (8, 12), "size": (0.07, 0.12), "grow": 1.0, "drag": 0.833, "drift": 0.015, "drift_y": 0.015,
                    "alpha": "1", "bright": True, "frames": "age"},
    "magic_burst": {"life": (8, 8), "size": (0.25, 0.25), "grow": 3.0, "drag": 1.0, "alpha": "1 - 0.8 * " + LIFE, "bright": True, "frames": "age"},
    "butterfly": {"life": (60, 80), "size": (0.09, 0.09), "grow": 1.0, "drag": 1.0, "rise": 0.015, "alpha": fade(0.75),
                  "wander": {"x": (0.02, 0.15, 0), "z": (0.02, 0.15, 90)}, "frames": "flap"},
    "glass_shard": {"life": (26, 34), "size": (0.05, 0.08), "grow": 1.0, "drag": 0.96, "gravity": 0.9, "alpha": fade(0.7),
                    "roll": (0, 360), "spin": 0.3, "frames": "pick", "bounce": 0.0},
    "dirt_clod": {"life": (15, 25), "size": (0.06, 0.11), "grow": 1.0, "drag": 0.98, "gravity": 1.5, "alpha": fade(0.75),
                  "frames": "pick", "bounce": 0.35},
}


def from_look(look):
    """Los Look de Java (la clase Tuned)."""
    return {
        "life": (look["min"], look["max"]), "size": (look["size"] * 0.85, look["size"] * 1.15), "grow": look["grow"],
        "drag": look["drag"], "gravity": look["gravity"], "sway": look["sway"], "spin": look["spin"], "bright": look["bright"],
        "roll": (0, 360) if look["spin"] > 0 else None, "alpha": fade(look["fade"]) if look["fade"] < 1 else "1",
        "frames": "age" if look["by_age"] else "pick",
    }


def motion(look):
    """(roce por segundo, aceleracion de la gravedad, factor de la velocidad inicial): las mismas posiciones tick a tick."""
    f = look.get("drag", 0.98)
    g = look.get("gravity", 0.0) * 0.04
    if f >= 0.999:
        return 0.0, -g * 400, 1.0
    if f <= 0.01:
        return 60.0, 0.0, 1.0
    k = -math.log(f) * 20
    # En Java: baja g y despues se multiplica por f. La velocidad a la que se estabiliza es -g*f/(1-f) por tick.
    return k, -g / (1 - f) * 20 * k, -math.log(f) / (1 - f)


def join(parts):
    parts = [p for p in parts if p not in ("0", "0.0", 0)]
    return " + ".join(parts) if parts else 0


def particle_json(name, look, how, strip):
    w, h, n = strip
    drag, fall, boost = motion(look)
    rise = look.get("rise", 0.0)
    drift = look.get("drift", 0.0)
    drift_y = look.get("drift_y", 0.0)
    wander = look.get("wander", {})

    speeds = []
    accel = []
    for axis, given in zip("xyz", how["vel"]):
        parts = []
        if given not in (0, "0"):
            parts.append("(%s) * %s" % (given, num(20 * boost)))
        if axis == "y":
            if rise:
                parts.append(str(num(rise * 20 * boost)))
            if drift_y:
                parts.append(spread(drift_y * 20 * boost))
        elif drift:
            parts.append(spread(drift * 20 * boost))
        push = []
        if axis == "y" and fall:
            push.append(str(num(fall)))
        if axis in wander:
            # La velocidad es amplitud*sen(fase + rapidez*tick): arranca con ese valor y se acelera con su derivada.
            amount, pace, shift = wander[axis]
            angle = "v.phase + %s" % shift
            parts.append("math.sin(%s) * %s" % (angle, num(amount * 20)))
            push.append("math.cos(%s + %s * %s) * %s" % (angle, TICKS, num(pace * TURN), num(amount * 20 * pace * 20)))
        if axis == "x" and look.get("sway"):
            push.append("math.sin(v.phase + %s * 20.0535) * %s" % (TICKS, num(look["sway"] * 0.1 * 400)))
        speeds.append(join(parts))
        accel.append(join(push))

    still = all(s == 0 for s in speeds)
    setup = how["setup"] + " v.phase = math.random(0, 360); v.grown = %s; " % (
        num(look["size"][0]) if look["size"][0] == look["size"][1] else between(*look["size"]))
    setup += "v.vx = %s; v.vy = %s; v.vz = %s; return %s;" % (speeds[0], speeds[1], speeds[2], how["at"][0])
    size = "v.grown" if look["grow"] == 1 else "v.grown * (1 + %s * %s)" % (num(look["grow"] - 1), LIFE)

    sheet = {"texture_width": w * n, "texture_height": h}
    frames = look["frames"]
    if n == 1:
        uv = dict(sheet, uv=[0, 0], uv_size=[w, h])
    elif frames == "age":
        # Igual que setSpriteFromAge: el ultimo cuadro solo toca al morir, casi no se llega a ver.
        uv = dict(sheet, flipbook={"base_UV": [0, 0], "size_UV": [w, h], "step_UV": [w, 0], "frames_per_second": 8,
                                   "max_frame": max(1, n - 1), "stretch_to_lifetime": True, "loop": False})
    elif frames == "flap":
        uv = dict(sheet, flipbook={"base_UV": ["math.floor(v.particle_random_2 * 2.99) * %d" % (w * 2), 0], "size_UV": [w, h],
                                   "step_UV": [w, 0], "frames_per_second": 6.67, "max_frame": 2, "stretch_to_lifetime": False, "loop": True})
    else:
        uv = dict(sheet, uv=["math.floor(v.particle_random_2 * %s) * %d" % (num(n - 0.01), w), 0], uv_size=[w, h])

    count = how["count"]
    if isinstance(count, list):
        count = "math.random_integer(%d, %d)" % tuple(count)
    low, high = look["life"]
    components = {
        "minecraft:emitter_initialization": {"creation_expression": "v.front_x = v.front_x ?? 0; v.front_z = v.front_z ?? 0; "
                                                                   "v.look_x = v.look_x ?? 0; v.look_y = v.look_y ?? 0; v.look_z = v.look_z ?? 0;"},
        "minecraft:emitter_rate_instant": {"num_particles": count},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"offset": [setup, how["at"][1], how["at"][2]]},
        "minecraft:particle_initial_speed": 0 if still else "math.sqrt(v.vx * v.vx + v.vy * v.vy + v.vz * v.vz)",
        "minecraft:particle_lifetime_expression": {
            "max_lifetime": num(low / 20) if low == high else between(low / 20, high / 20)},
        "minecraft:particle_motion_dynamic": {"linear_acceleration": accel, "linear_drag_coefficient": num(drag)},
        "minecraft:particle_appearance_billboard": {"size": [size, size], "facing_camera_mode": "rotate_xyz", "uv": uv},
        "minecraft:particle_appearance_tinting": {"color": [1, 1, 1, look["alpha"]]},
    }
    components["minecraft:emitter_shape_point"]["direction"] = [0, 1, 0] if still else ["v.vx", "v.vy", "v.vz"]
    if look.get("roll"):
        components["minecraft:particle_initial_spin"] = {
            "rotation": between(*look["roll"]), "rotation_rate": num(look.get("spin", 0) * 20 * TURN)}
    if "bounce" in look:
        components["minecraft:particle_motion_collision"] = {
            "collision_radius": 0.02, "coefficient_of_restitution": look["bounce"], "collision_drag": 6}
    if not look.get("bright"):
        components["minecraft:particle_appearance_lighting"] = {}
    return {
        "format_version": "1.10.0",
        "particle_effect": {
            "description": {
                "identifier": "rocco:" + name,
                "basic_render_parameters": {"material": "particles_blend", "texture": "textures/particle/rocco/" + name},
            },
            "components": components,
        },
    }


# ---------------------------------------------------------------- las de Minecraft

def vanilla_json(name):
    """Salpicadura, burbujas y portal: en Java son las de Minecraft. Las de Bedrock no sirven tal cual (la del
    portal no termina nunca y queda pegada), asi que van con el dibujo del juego y las cuentas de Java."""
    spec = VANILLA[name]
    components = {
        "minecraft:emitter_rate_instant": {"num_particles": spec["count"]},
        "minecraft:emitter_lifetime_once": {"active_time": 0.05},
        "minecraft:emitter_shape_point": {"offset": [spec["setup"] + " return %s;" % spec["at"][0], spec["at"][1], spec["at"][2]],
                                          "direction": ["v.vx", "v.vy", "v.vz"]},
        "minecraft:particle_initial_speed": "math.sqrt(v.vx * v.vx + v.vy * v.vy + v.vz * v.vz)",
        "minecraft:particle_lifetime_expression": {"max_lifetime": spec["life"]},
        "minecraft:particle_motion_dynamic": {"linear_acceleration": spec["accel"], "linear_drag_coefficient": spec.get("drag", 0)},
        "minecraft:particle_appearance_billboard": {
            "size": [spec["size"], spec["size"]], "facing_camera_mode": "rotate_xyz",
            "uv": {"texture_width": 128, "texture_height": 128, "uv": spec["uv"], "uv_size": [8, 8]}},
        "minecraft:particle_appearance_tinting": {"color": spec["color"]},
        "minecraft:particle_appearance_lighting": {},
    }
    if "collision" in spec:
        components["minecraft:particle_motion_collision"] = spec["collision"]
    return {"format_version": "1.10.0", "particle_effect": {
        "description": {"identifier": "rocco:" + name,
                        "basic_render_parameters": {"material": "particles_alpha", "texture": "textures/particle/particles"}},
        "components": components}}


_SHADE = "(v.particle_random_1 * 0.6 + 0.4)"
VANILLA = {
    # SplashParticle: salta 0,1 a 0,3 por tick y cae; vive de 8 a 40 ticks.
    "mc_splash": {
        "count": 8, "at": (S(0.4), 0, S(0.4)), "setup": "v.vx = %s; v.vy = %s; v.vz = %s;" % (S(0.6), between(2, 6), S(0.6)),
        "life": "0.4 / math.random(0.2, 1)", "accel": [0, -16, 0], "drag": 0.4, "size": "0.1 + v.particle_random_2 * 0.1",
        "uv": ["24 + math.floor(v.particle_random_3 * 3.99) * 8", 8], "color": [1, 1, 1, 1],
        "collision": {"collision_radius": 0.02, "expire_on_contact": True}},
    # BubbleParticle: sube despacito y frena.
    "mc_bubble": {
        "count": 3, "at": (S(0.05), 0, S(0.05)), "setup": "v.vx = %s; v.vy = 0.24 + %s; v.vz = %s;" % (S(0.4), S(0.4), S(0.4)),
        "life": "0.4 / math.random(0.2, 1)", "accel": [0, 0.8, 0], "drag": 3.25, "size": "(0.1 + v.particle_random_2 * 0.1) * 0.5",
        "uv": [0, 16], "color": [1, 1, 1, 1]},
    # PortalParticle: nace lejos, se aleja un poquito y termina justo en el punto (1 + f - 2f^2 de la distancia).
    "mc_portal": {
        "count": 4, "at": ("v.dx", "v.dy + 1", "v.dz"),
        "setup": "v.dx = %s; v.dy = %s; v.dz = %s; v.vx = v.dx / 2.25; v.vy = (v.dy - 1) / 2.25; v.vz = v.dz / 2.25;" % (S(0.6), S(0.4), S(0.6)),
        "life": 2.25, "accel": ["v.dx * -0.7901", "v.dy * -0.7901", "v.dz * -0.7901"],
        "size": "(0.05 + v.particle_random_2 * 0.02) * (1 - math.pow(1 - %s, 2))" % LIFE,
        "uv": ["math.floor(v.particle_random_3 * 7.99) * 8", 0], "color": [_SHADE + " * 0.9", _SHADE + " * 0.3", _SHADE, 1]},
}
