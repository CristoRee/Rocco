# Arma el complemento de Rocco para Minecraft Bedrock.
#
# Los recursos (modelo, animaciones, texturas, sonidos y particulas) salen del mod de Java
# (rocco-neoforge-1.21.1), asi hay una sola fuente: si se cambia el modelo alla, aca solo hay
# que volver a correr esto. Lo escrito a mano (manifiestos, entidades, scripts, textos) vive en
# rocco-bedrock/src y se copia tal cual.
#
# Uso:  python rocco-bedrock/tools/build.py            -> rocco-bedrock/build/ y el .mcaddon
#       python rocco-bedrock/tools/build.py --install  -> ademas lo copia a las carpetas de
#                                                         desarrollo de Minecraft Bedrock
import json
import math
import os
import re
import shutil
import sys
import zipfile

from PIL import Image, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
BEDROCK = os.path.dirname(HERE)
REPO = os.path.dirname(BEDROCK)
JAVA = os.path.join(REPO, "rocco-neoforge-1.21.1", "src", "main")
ASSETS = os.path.join(JAVA, "resources", "assets", "rocco")
JAVA_SRC = os.path.join(JAVA, "java", "com", "cristoree", "rocco")
SRC = os.path.join(BEDROCK, "src")
OUT = os.path.join(BEDROCK, "build")
RP = os.path.join(OUT, "Rocco_RP")
BP = os.path.join(OUT, "Rocco_BP")

sys.path.insert(0, HERE)
import rocco_data  # noqa: E402  (listas compartidas: caras, animaciones, propiedades)
import particle_gen  # noqa: E402


def read_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data, pretty=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        if pretty:
            json.dump(data, f, ensure_ascii=False, indent=2)
        else:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def copy_tree(src, dst):
    for root, _, files in os.walk(src):
        for name in files:
            rel = os.path.relpath(os.path.join(root, name), src)
            target = os.path.join(dst, rel)
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.copyfile(os.path.join(root, name), target)


# ---------------------------------------------------------------- modelo

def build_geometry():
    """El modelo de GeckoLib ya es formato Bedrock. Solo faltan los localizadores: GeckoLib usa
    huesos fx_* como puntos de particulas, Bedrock quiere 'locators' con nombre."""
    geo = read_json(os.path.join(ASSETS, "geo", "entity", "rocco.geo.json"))
    model = geo["minecraft:geometry"][0]
    names = {b["name"] for b in model["bones"]}
    # Cada punto cuelga de un hueso propio que se queda siempre derecho (client_gen.upright_bones):
    # Bedrock gira lo que sale de un localizador con su hueso, y en Java las particulas van derecho al mundo.
    for bone in [b for b in model["bones"] if b["name"] in rocco_data.LOCATORS]:
        model["bones"].append({"name": "up_" + bone["name"], "parent": bone["name"], "pivot": list(bone["pivot"]),
                               "locators": {bone["name"]: list(bone["pivot"])}})
    # Lo que Rocco tiene en la mano lo dibuja Bedrock en el hueso "rightItem". La herramienta cuelga de su
    # brazo; la comida y el regalo van en "held", que es el que mueven y achican las animaciones (en Java,
    # item_right y held). Un hueso no puede cambiar de padre: de eso se ocupa held_geometry().
    # "rocco_tool" y "rocco_item" los acomodan al tamaño de su patita (client_gen.held_item_animation).
    for adjust, parent in (("rocco_tool", "item_right"), ("rocco_item", "held")):
        pivot = next(b for b in model["bones"] if b["name"] == parent)["pivot"]
        model["bones"].append({"name": adjust, "parent": parent, "pivot": list(pivot)})
        names.add(adjust)
    model["bones"].append({"name": "rightItem", "parent": "rocco_tool", "pivot": list(model["bones"][-2]["pivot"])})
    names.add("rightItem")
    # Por afuera de todo: con este se inclina volando y se acomoda en la montura (client_gen.travel_bone).
    model["bones"].insert(0, {"name": "viaje", "pivot": [0, 10.4, 0]})
    next(b for b in model["bones"] if b["name"] == "root")["parent"] = "viaje"
    names.add("viaje")
    missing = [n for n in rocco_data.LOCATORS if n not in names]
    if missing:
        raise SystemExit("faltan huesos localizadores en el modelo: " + ", ".join(missing))
    write_json(os.path.join(RP, "models", "entity", "rocco.geo.json"), geo)
    for name in ("truco_mesa", "truco_silla"):
        shutil.copyfile(os.path.join(ASSETS, "geo", "entity", name + ".geo.json"),
                        os.path.join(RP, "models", "entity", name + ".geo.json"))
    return names


def clean_geometry():
    """Saca las caras transparentes y ajusta los bordes de la textura (ver geo_clean.py)."""
    import client_gen
    import geo_clean
    import item_gen
    tex = os.path.join(RP, "textures", "entity", "rocco")
    gear = [os.path.join(tex, "rocco_armor_%s.png" % m) for m in client_gen.ARMOR_MATERIALS]
    gear += [os.path.join(tex, "rocco_weapon_%s.png" % m) for m in client_gen.WEAPON_MATERIALS]
    models = {
        "rocco": [os.path.join(tex, "rocco.png")] + gear,
        "truco_mesa": [os.path.join(tex, "truco_mesa.png")],
        "truco_silla": [os.path.join(tex, "truco_silla.png")],
    }
    for item, (_, texture) in item_gen.ITEMS.items():
        models["item_" + item] = [os.path.join(tex, "items", texture + ".png")]
    total = [0, 0]
    for name, textures in models.items():
        path = os.path.join(RP, "models", "entity", name + ".geo.json")
        geo = read_json(path)
        removed, adjusted = geo_clean.clean(geo, textures)
        total[0] += removed
        total[1] += adjusted
        write_json(path, geo)
    print("modelos: %d caras transparentes sacadas, %d ajustadas" % tuple(total))


# Como agarra la botella rota (RoccoRenderer.BOTTLE_GRIP): corrimiento en pixeles desde la mano, giro en X y escala.
BOTTLE_GRIP = {"move": (0, 0.3, -2.66), "turn": -90, "scale": 0.4}


def bottle_in_hand():
    """La botella rota como un arma mas del modelo: son los cubos de su item, puestos donde los dibuja Java
    (atado a la mano como item del juego quedaba flotando arriba de la cabeza)."""
    folder = os.path.join(RP, "models", "entity")
    geo = read_json(os.path.join(folder, "rocco.geo.json"))
    model = geo["minecraft:geometry"][0]
    item = read_json(os.path.join(folder, "item_botella_rota.geo.json"))["minecraft:geometry"][0]
    hand = next(b for b in model["bones"] if b["name"] == "item_right")["pivot"]
    # Bedrock tiene la x al reves; el giro en X cambia de signo.
    pivot = [hand[0] - BOTTLE_GRIP["move"][0], hand[1] + BOTTLE_GRIP["move"][1], hand[2] + BOTTLE_GRIP["move"][2]]
    k = BOTTLE_GRIP["scale"]
    zoom = model["description"]["texture_width"] / item["description"]["texture_width"]
    cubes = []
    for cube in next(b for b in item["bones"] if b["name"] == "model")["cubes"]:
        out = {**cube, "origin": [round(pivot[i] + cube["origin"][i] * k, 4) for i in range(3)],
               "size": [round(v * k, 4) for v in cube["size"]],
               "uv": {side: {key: [round(v * zoom, 4) for v in value] if key in ("uv", "uv_size") else value
                             for key, value in face.items()} for side, face in cube["uv"].items()}}
        if "pivot" in cube:
            out["pivot"] = [round(pivot[i] + cube["pivot"][i] * k, 4) for i in range(3)]
        cubes.append(out)
    model["bones"].append({"name": "weapon_bottle", "parent": "item_right", "pivot": [round(v, 4) for v in pivot],
                           "rotation": [-BOTTLE_GRIP["turn"], 0, 0], "cubes": cubes})
    write_json(os.path.join(folder, "rocco.geo.json"), geo)


def held_geometry():
    """El mismo modelo con lo que tiene en la mano colgado de "held": se usa mientras come, toma o regala."""
    folder = os.path.join(RP, "models", "entity")
    geo = read_json(os.path.join(folder, "rocco.geo.json"))
    model = geo["minecraft:geometry"][0]
    model["description"]["identifier"] = "geometry.rocco.comiendo"
    bones = {b["name"]: b for b in model["bones"]}
    bones["rightItem"].update(parent="rocco_item", pivot=list(bones["rocco_item"]["pivot"]))
    write_json(os.path.join(folder, "rocco_comiendo.geo.json"), geo)


# ---------------------------------------------------------------- animaciones

def plain_keyframes(channel):
    """GeckoLib guarda cada fotograma como {"vector": [...]}; Bedrock quiere la lista sola."""
    if isinstance(channel, list) or isinstance(channel, (int, float, str)):
        return channel
    out = {}
    for time, frame in channel.items():
        if isinstance(frame, dict) and "vector" in frame:
            if frame.get("easing") not in (None, "linear"):
                raise SystemExit("hay un fotograma con easing que Bedrock no entiende: " + frame["easing"])
            out[time] = frame["vector"]
        else:
            out[time] = frame
    return out


def as_list(value):
    return value if isinstance(value, list) else [value]


FRONT_SCRIPT = "v.front_x = -math.sin(q.body_y_rotation); v.front_z = math.cos(q.body_y_rotation);"


def build_animations(bones):
    data = read_json(os.path.join(ASSETS, "animations", "entity", "model.animation.json"))
    faces = {face: i for i, face in enumerate(rocco_data.FACES)}
    used_particles = set()
    used_sounds = set()
    for name, anim in data["animations"].items():
        for bone, channels in list(anim.get("bones", {}).items()):
            if bone not in bones:
                del anim["bones"][bone]
                continue
            for key in list(channels):
                channels[key] = plain_keyframes(channels[key])
        # Las caras de la linea de tiempo ("face:happy;") pasan a una variable del cliente.
        for time, value in list(anim.get("timeline", {}).items()):
            out = []
            for item in as_list(value):
                for part in item.split(";"):
                    part = part.strip()
                    if not part:
                        continue
                    kind, _, arg = part.partition(":")
                    if kind != "face" or arg not in faces:
                        raise SystemExit("instruccion de linea de tiempo desconocida en %s: %s" % (name, part))
                    out.append("v.tface = %d;" % faces[arg])
            anim["timeline"][time] = out if len(out) != 1 else out[0]
        for time, value in list(anim.get("particle_effects", {}).items()):
            fixed = []
            for fx in as_list(value):
                key = rocco_data.particle_key(fx["effect"])
                used_particles.add(fx["effect"])
                # La particula necesita saber para donde mira Rocco (las runas van hacia adelante, el viento hacia atras).
                entry = {"effect": key, "pre_effect_script": FRONT_SCRIPT}
                if fx.get("locator"):
                    entry["locator"] = fx["locator"]
                fixed.append(entry)
            anim["particle_effects"][time] = fixed if len(fixed) != 1 else fixed[0]
        for time, value in list(anim.get("sound_effects", {}).items()):
            fixed = []
            for fx in as_list(value):
                key = fx["effect"].split(":", 1)[-1]
                used_sounds.add(key)
                fixed.append({"effect": key})
            anim["sound_effects"][time] = fixed if len(fixed) != 1 else fixed[0]
        # Las que no son bucle se quedan en su ultimo cuadro hasta que el script pide otra.
        if anim.get("loop") is not True:
            anim["loop"] = "hold_on_last_frame"
    data["format_version"] = "1.8.0"
    write_json(os.path.join(RP, "animations", "rocco.animation.json"), data)

    for name in ("truco_mesa", "truco_silla"):
        extra = read_json(os.path.join(ASSETS, "animations", "entity", name + ".animation.json"))
        for anim in extra["animations"].values():
            for channels in anim.get("bones", {}).values():
                for key in list(channels):
                    channels[key] = plain_keyframes(channels[key])
        write_json(os.path.join(RP, "animations", name + ".animation.json"), extra)
    return sorted(data["animations"]), used_particles, used_sounds


# ---------------------------------------------------------------- texturas

def build_textures():
    tex = os.path.join(RP, "textures")
    os.makedirs(os.path.join(tex, "entity", "rocco"), exist_ok=True)
    for name in ("rocco", "truco_mesa", "truco_silla"):
        shutil.copyfile(os.path.join(ASSETS, "textures", "entity", name + ".png"),
                        os.path.join(tex, "entity", "rocco", name + ".png"))
    # Solo las que usa el dibujo de Bedrock (sin los brillos ni el tinte del cuero de Java).
    import client_gen
    for m in client_gen.ARMOR_MATERIALS:
        shutil.copyfile(os.path.join(ASSETS, "textures", "entity", "armor", "rocco_armor_%s.png" % m),
                        os.path.join(tex, "entity", "rocco", "rocco_armor_%s.png" % m))
    # El cuero viene en grises: Java lo tiñe al dibujarlo y le pone los adornos encima. Aca va ya
    # teñido con el color de fabrica (RoccoGearLayer: 0xA06540).
    leather = os.path.join(tex, "entity", "rocco", "rocco_armor_leather.png")
    base = Image.open(leather).convert("RGBA")
    tint = Image.new("RGBA", base.size, (0xA0, 0x65, 0x40, 0xFF))
    dyed = ImageChops.multiply(base, tint)
    dyed.alpha_composite(Image.open(os.path.join(ASSETS, "textures", "entity", "armor",
                                                 "rocco_armor_leather_overlay.png")).convert("RGBA"))
    dyed.save(leather)
    for m in client_gen.WEAPON_MATERIALS:
        shutil.copyfile(os.path.join(ASSETS, "textures", "entity", "weapon", "rocco_weapon_%s.png" % m),
                        os.path.join(tex, "entity", "rocco", "rocco_weapon_%s.png" % m))
    items = os.path.join(ASSETS, "textures", "item")
    os.makedirs(os.path.join(tex, "items", "rocco"), exist_ok=True)
    for name in os.listdir(items):
        if name.endswith(".png") and "_atlas" not in name:
            shutil.copyfile(os.path.join(items, name), os.path.join(tex, "items", "rocco", name.replace("_gui", "")))
    # El mate de Java es un modelo 3D y mate.png es su textura, no un icono: se dibuja el modelo
    # con el mismo giro que tiene en la barra de Java.
    import model_icon
    for icon, model in (("mate", "mate"), ("mate_sorbo_1", "mate_sipped_1"), ("mate_sorbo_2", "mate_sipped_2"),
                        ("mate_vacio", "mate_empty")):
        model_icon.render(read_json(os.path.join(ASSETS, "models", "item", model + ".json")),
                          Image.open(os.path.join(items, "mate.png"))).save(os.path.join(tex, "items", "rocco", icon + ".png"))
    # La semillita hace de huevo de Rocco.
    shutil.copyfile(os.path.join(items, "semillita.png"), os.path.join(tex, "items", "rocco", "rocco_spawn_egg.png"))
    # Cartas del truco sueltas: los formularios muestran una imagen por boton.
    cut_cards(os.path.join(ASSETS, "textures", "gui", "truco", "cartas.png"), os.path.join(tex, "entity", "rocco", "cartas"))


def cut_cards(sheet_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sheet = Image.open(sheet_path).convert("RGBA")
    w, h = rocco_data.CARD_SIZE
    for suit_row, suit in enumerate(rocco_data.CARD_SUITS):
        for col, number in enumerate(rocco_data.CARD_NUMBERS):
            u, v = col * w, suit_row * h
            sheet.crop((u, v, u + w, v + h)).save(os.path.join(out_dir, "%s_%d.png" % (suit, number)))
    u, v = rocco_data.CARD_BACK
    sheet.crop((u, v, u + w, v + h)).save(os.path.join(out_dir, "dorso.png"))


def build_texture_lists():
    item_texture = {"resource_pack_name": "rocco", "texture_name": "atlas.items", "texture_data": {}}
    for name in os.listdir(os.path.join(RP, "textures", "items", "rocco")):
        key = "rocco_" + name[:-4]
        item_texture["texture_data"][key] = {"textures": ["textures/items/rocco/" + name[:-4]]}
    write_json(os.path.join(RP, "textures", "item_texture.json"), item_texture, pretty=True)


# ---------------------------------------------------------------- sonidos

def build_sounds(anim_sounds):
    java = read_json(os.path.join(ASSETS, "sounds.json"))
    defs = {}
    for event, spec in java.items():
        if event in rocco_data.SKIP_SOUNDS:
            continue
        entries = []
        for s in spec.get("sounds", []):
            s = {"name": s} if isinstance(s, str) else dict(s)
            rel = s["name"].split(":", 1)[-1]
            path = "sounds/rocco/" + rel
            src = os.path.join(ASSETS, "sounds", rel + ".ogg")
            if not os.path.exists(src):
                raise SystemExit("falta el sonido " + path)
            os.makedirs(os.path.dirname(os.path.join(RP, path + ".ogg")), exist_ok=True)
            shutil.copyfile(src, os.path.join(RP, path + ".ogg"))
            entry = {"name": path}
            if "volume" in s:
                entry["volume"] = s["volume"]
            if "pitch" in s:
                entry["pitch"] = s["pitch"]
            if s.get("stream"):
                entry["stream"] = True
            entries.append(entry)
        defs["rocco." + event] = {
            "category": "neutral",
            "min_distance": 2.0,
            "max_distance": 24.0,
            "sounds": entries,
        }
    missing = [s for s in anim_sounds if "rocco." + s not in defs]
    if missing:
        raise SystemExit("las animaciones piden sonidos que no existen: " + ", ".join(sorted(missing)))
    write_json(os.path.join(RP, "sounds", "sound_definitions.json"),
               {"format_version": "1.14.0", "sound_definitions": defs}, pretty=True)
    return sorted(defs)


# ---------------------------------------------------------------- particulas

LOOK_RE = re.compile(r"public static final Look (\w+) = new Look\(([^)]*)\);")
FX_CASE_RE = re.compile(r'case "([a-z_:]+)" ->')


def parse_looks():
    text = open(os.path.join(JAVA_SRC, "client", "RoccoParticles.java"), encoding="utf-8").read()
    looks = {}
    for name, args in LOOK_RE.findall(text):
        parts = [a.strip().rstrip("FD") for a in args.split(",")]
        looks[name.lower()] = {
            "min": int(parts[0]), "max": int(parts[1]), "size": float(parts[2]), "grow": float(parts[3]),
            "gravity": float(parts[4]), "by_age": parts[5] == "true", "fade": float(parts[6]),
            "bright": parts[7] == "true", "spin": float(parts[8]), "sway": float(parts[9]), "drag": float(parts[10]),
        }
    return looks


def frames_of(name):
    spec = os.path.join(ASSETS, "particles", name + ".json")
    if not os.path.exists(spec):
        return []
    return [t.split(":", 1)[-1] for t in read_json(spec)["textures"]]


def strip_texture(name, frames):
    """Todas las imagenes de una particula en una tira horizontal (Bedrock usa una textura por efecto)."""
    images = [Image.open(os.path.join(ASSETS, "textures", "particle", f + ".png")).convert("RGBA") for f in frames]
    w = max(i.width for i in images)
    h = max(i.height for i in images)
    strip = Image.new("RGBA", (w * len(images), h))
    for i, img in enumerate(images):
        strip.paste(img, (i * w, 0))
    out = os.path.join(RP, "textures", "particle", "rocco", name + ".png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    strip.save(out)
    return w, h, len(images)


def build_particles(used):
    """Las que usan las animaciones y las que lanza el script, con la fisica de Java (particle_gen.py)."""
    looks = parse_looks()
    names = {e.split(":", 1)[1] for e in used if e.startswith("rocco:")} | set(rocco_data.SCRIPT_PARTICLES)
    for name in sorted(names):
        base = particle_gen.SINGLES.get(name, (name,))[0]
        look = particle_gen.OWN.get(base) or (particle_gen.from_look(looks[base]) if base in looks else None)
        frames = frames_of(base)
        if look is None or not frames or name not in particle_gen.EMIT:
            raise SystemExit("no se como se ve o como sale la particula " + name)
        made = particle_gen.particle_json(name, look, particle_gen.EMIT[name], strip_texture(name, frames))
        write_json(os.path.join(RP, "particles", "rocco", name + ".json"), made, pretty=True)
    for name in particle_gen.VANILLA:
        write_json(os.path.join(RP, "particles", "rocco", name + ".json"), particle_gen.vanilla_json(name), pretty=True)
    return sorted(names) + list(particle_gen.VANILLA)


# ---------------------------------------------------------------- cliente: entidad y controladores

def build_client_entity(anim_names, particles, sounds):
    import client_gen
    client_gen.write_all(RP, anim_names, particles, sounds, write_json, BP)


# ---------------------------------------------------------------- empaquetar

def zip_pack(folder, zf, prefix):
    for root, _, files in os.walk(folder):
        for name in files:
            full = os.path.join(root, name)
            zf.write(full, os.path.join(prefix, os.path.relpath(full, folder)).replace("\\", "/"))


def package():
    version = read_json(os.path.join(SRC, "Rocco_BP", "manifest.json"))["header"]["version"]
    name = "Rocco-%d.%d.%d.mcaddon" % tuple(version)
    path = os.path.join(OUT, name)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zip_pack(RP, zf, "Rocco_RP")
        zip_pack(BP, zf, "Rocco_BP")
    ia = os.path.join(OUT, "Rocco_IA_BP")
    if os.path.isdir(ia):
        ia_path = os.path.join(OUT, "Rocco-IA-servidor-%d.%d.%d.mcpack" % tuple(version))
        with zipfile.ZipFile(ia_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zip_pack(ia, zf, "")
    return path


def install():
    base = os.path.join(os.environ["APPDATA"], "Minecraft Bedrock", "Users", "Shared", "games", "com.mojang")
    if not os.path.isdir(base):
        raise SystemExit("no encontre Minecraft Bedrock en " + base)
    for kind, folder in (("development_resource_packs", RP), ("development_behavior_packs", BP)):
        target = os.path.join(base, kind, os.path.basename(folder))
        if os.path.isdir(target):
            shutil.rmtree(target)
        shutil.copytree(folder, target)
        print("instalado en", target)


def run_simulation():
    """Corre los scripts armados contra la imitacion del juego (test/): brotar, despertar, charlar,
    asado, tortas, mate, pelea, tumba, equipo, una partida de truco entera y el regalo al volver."""
    import subprocess
    test = os.path.join(BEDROCK, "test")
    work = os.path.join(OUT, "test")
    if os.path.isdir(work):
        shutil.rmtree(work)
    copy_tree(os.path.join(BP, "scripts"), work)
    for module, fake in (("server", "fake-server.js"), ("server-ui", "fake-ui.js")):
        folder = os.path.join(work, "node_modules", "@minecraft", module)
        os.makedirs(folder, exist_ok=True)
        write_json(os.path.join(folder, "package.json"), {"name": "@minecraft/" + module, "type": "module", "main": "index.js"})
        shutil.copyfile(os.path.join(test, fake), os.path.join(folder, "index.js"))
    write_json(os.path.join(work, "package.json"), {"type": "module"})
    # El paquete de la IA para servidores, con una red de mentira (la arma brain_sim.mjs).
    for module, code in (("server-net", """export class HttpRequest { constructor(u) { this.uri = u; } }
export class HttpHeader { constructor(k, v) { this.key = k; this.value = v; } }
export const HttpRequestMethod = { Get: "GET", Post: "POST" };
export const http = { request: (r) => globalThis.fakeHttp(r) };
"""), ("server-admin", """export const secrets = { get: () => "Bearer clave-inventada" };
export const variables = { get: (k) => ({ proveedor: "groq", modelo: "auto" })[k] };
""")):
        folder = os.path.join(work, "node_modules", "@minecraft", module)
        os.makedirs(folder, exist_ok=True)
        write_json(os.path.join(folder, "package.json"), {"name": "@minecraft/" + module, "type": "module", "main": "index.js"})
        with open(os.path.join(folder, "index.js"), "w", encoding="utf-8") as f:
            f.write(code)
    shutil.copyfile(os.path.join(OUT, "Rocco_IA_BP", "scripts", "ia.js"), os.path.join(work, "ia.js"))
    for name in ("sim.mjs", "chores.mjs", "travel_sim.mjs", "brain_sim.mjs", "seed.mjs"):
        shutil.copyfile(os.path.join(test, name), os.path.join(work, name))
    result = subprocess.run(["node", "--import", "./seed.mjs", "sim.mjs"], cwd=work)
    if not os.environ.get("DEJAR_SIM"):
        shutil.rmtree(work, ignore_errors=True)
    if result.returncode != 0:
        raise SystemExit("la simulacion fallo")


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    copy_tree(os.path.join(SRC, "Rocco_RP"), RP)
    copy_tree(os.path.join(SRC, "Rocco_BP"), BP)
    if os.path.isdir(os.path.join(SRC, "Rocco_IA_BP")):
        copy_tree(os.path.join(SRC, "Rocco_IA_BP"), os.path.join(OUT, "Rocco_IA_BP"))
    bones = build_geometry()
    anim_names, used_particles, used_sounds = build_animations(bones)
    build_textures()
    build_texture_lists()
    sounds = build_sounds(used_sounds)
    particles = build_particles(used_particles)
    build_client_entity(anim_names, particles, sounds)
    import data_gen
    data_gen.write_all(BP, RP, JAVA, ASSETS, write_json)
    import item_gen
    item_gen.write_all(ASSETS, RP, read_json, write_json)
    clean_geometry()
    bottle_in_hand()
    held_geometry()
    import portrait
    import ui_gen
    ui_gen.write_all(RP, write_json)
    portrait.write_all(read_json(os.path.join(RP, "models", "entity", "rocco.geo.json")),
                       os.path.join(RP, "textures", "entity", "rocco", "rocco.png"), os.path.join(RP, "textures", "ui", "rocco"))
    import java_port
    print("frases y patrones de OfflineRocco:", java_port.write_offline(JAVA_SRC, BP))
    print("nombres de cosas de Names:", java_port.write_names(JAVA_SRC, BP))
    import prompt_gen
    print("prompt de la IA (caracteres):", prompt_gen.write(os.path.join(JAVA, "resources"), os.path.join(BP, "scripts", "gen", "brain.js")))
    import verify
    problems = verify.check(RP, BP)
    if problems:
        raise SystemExit("Hay nombres que no existen:\n  " + "\n  ".join(sorted(set(problems))))
    if "--test" in sys.argv:
        run_simulation()
    path = package()
    print("listo:", path)
    import app_build
    if os.path.exists(app_build.CSC):
        app_build.package()
    if "--install" in sys.argv:
        install()


if __name__ == "__main__":
    main()
