# Items que en Java son un modelo 3D en la mano (mate, mochilas, Roco Cola, botella rota).
# Sin esto Bedrock dibuja el icono plano y estirado. Aca se arma un "attachable" por item con el
# mismo modelo de Java (elementos de bloque pasados a cubos de Bedrock) y las mismas posiciones
# de mano (display de Java pasado a animaciones de primera y tercera persona).
import os
import shutil

# item de Bedrock -> (modelo de Java, textura de Java)
ITEMS = {
    "mate": ("mate", "mate"),
    "roco_cola": ("roco_cola", "roco_cola_atlas"),
    "roco_cola_half": ("roco_cola_half", "roco_cola_atlas"),
    "roco_cola_empty": ("roco_cola_empty", "roco_cola_atlas"),
    "botella_rota": ("botella_rota", "roco_cola_atlas"),
}
for _n in range(1, 7):
    ITEMS["mochila_%d" % _n] = ("mochila_%d" % _n, "mochila_%d_atlas" % _n)

# Donde queda la mano en Bedrock (en pixeles de modelo). El hueso al que se pega el item no esta
# orientado como en Java: estos valores dejan el modelo derecho en la mano y se ajustaron mirando
# el juego (como referencia, el catalejo de Bedrock usa posicion 2, 25, -1 en primera persona).
# "yaw": giro extra del modelo sobre su eje vertical (asi se ve el frente, como en Java).
FIRST_PERSON = {"position": [0, 20, 0], "rotation": [90, 45, 0], "yaw": -90}
THIRD_PERSON = {"position": [1, 22, 0], "rotation": [0, 0, 0]}


def _r(v):
    return round(v, 4)


def element_to_cube(el, tw, th):
    fx, fy, fz = el["from"]
    tx, ty, tz = el["to"]
    cube = {
        # Bedrock tiene la x al reves que los modelos de bloque de Java; centrado en el bloque.
        "origin": [_r(8 - tx), _r(fy - 8), _r(fz - 8)],
        "size": [_r(tx - fx), _r(ty - fy), _r(tz - fz)],
        "uv": {},
    }
    rot = el.get("rotation")
    if rot and rot.get("angle"):
        ox, oy, oz = rot["origin"]
        cube["pivot"] = [_r(8 - ox), _r(oy - 8), _r(oz - 8)]
        angle = rot["angle"]
        cube["rotation"] = {"x": [-angle, 0, 0], "y": [0, -angle, 0], "z": [0, 0, angle]}[rot["axis"]]
    sx, sy = tw / 16.0, th / 16.0
    for name, face in el.get("faces", {}).items():
        u1, v1, u2, v2 = face["uv"]
        if name in ("up", "down"):
            # Como lo exporta Blockbench: arriba y abajo van dados vuelta en Bedrock.
            uv, size = [u2 * sx, v2 * sy], [(u1 - u2) * sx, (v1 - v2) * sy]
        else:
            uv, size = [u1 * sx, v1 * sy], [(u2 - u1) * sx, (v2 - v1) * sy]
        cube["uv"][name] = {"uv": [_r(uv[0]), _r(uv[1])], "uv_size": [_r(size[0]), _r(size[1])]}
    return cube


def display_anim(display, base, upright=False):
    """Transformacion de display de Java (traslacion en pixeles, rotacion XYZ, escala) como
    animacion de Bedrock sobre el hueso 'display', mas el ajuste fijo de la mano. En tercera
    persona el item queda siempre parado (en Java cada uno compensaba la mano con su rotacion X)."""
    t = display.get("translation", [0, 0, 0])
    r = list(display.get("rotation", [0, 0, 0]))
    if upright:
        r[0] = 0
    s = display.get("scale", [1, 1, 1])
    return {
        "loop": True,
        "bones": {
            "hand": {"position": base["position"], "rotation": base["rotation"]},
            "display": {
                "position": [_r(-t[0]), _r(t[1]), _r(t[2])],
                "rotation": [_r(-r[0]), _r(-r[1] + base.get("yaw", 0)), _r(r[2])],
                "scale": [_r(s[0]), _r(s[1]), _r(s[2])],
            },
        },
    }


def write_all(assets, rp, read_json, write_json):
    tex_dir = os.path.join(rp, "textures", "entity", "rocco", "items")
    os.makedirs(tex_dir, exist_ok=True)
    animations = {}
    for item, (model_name, texture) in ITEMS.items():
        model = read_json(os.path.join(assets, "models", "item", model_name + ".json"))
        base = model.get("base", model)
        tw, th = base.get("texture_size", [16, 16])
        cubes = [element_to_cube(el, tw, th) for el in base["elements"]]
        geo_id = "geometry.rocco.item_" + item
        write_json(os.path.join(rp, "models", "entity", "item_" + item + ".geo.json"), {
            "format_version": "1.16.0",
            "minecraft:geometry": [{
                "description": {"identifier": geo_id, "texture_width": tw, "texture_height": th,
                                "visible_bounds_width": 3, "visible_bounds_height": 3,
                                "visible_bounds_offset": [0, 0.5, 0]},
                "bones": [
                    {"name": "hand", "pivot": [0, 0, 0],
                     "binding": "q.item_slot_to_bone_name(c.item_slot)"},
                    {"name": "display", "parent": "hand", "pivot": [0, 0, 0]},
                    {"name": "model", "parent": "display", "pivot": [0, 0, 0], "cubes": cubes},
                ],
            }],
        })
        shutil.copyfile(os.path.join(assets, "textures", "item", texture + ".png"),
                        os.path.join(tex_dir, texture + ".png"))
        display = base.get("display", model.get("display", {}))
        first = "animation.rocco.item_%s.first_person" % item
        third = "animation.rocco.item_%s.third_person" % item
        animations[first] = display_anim(display.get("firstperson_righthand", {}), FIRST_PERSON)
        animations[third] = display_anim(display.get("thirdperson_righthand", {}), THIRD_PERSON, True)
        write_json(os.path.join(rp, "attachables", item + ".json"), {
            "format_version": "1.10.0",
            "minecraft:attachable": {
                "description": {
                    "identifier": "rocco:" + item,
                    "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
                    "textures": {"default": "textures/entity/rocco/items/" + texture,
                                 "enchanted": "textures/misc/enchanted_item_glint"},
                    "geometry": {"default": geo_id},
                    "animations": {"first_person": first, "third_person": third},
                    "scripts": {"animate": [{"first_person": "c.is_first_person"},
                                            {"third_person": "!c.is_first_person"}]},
                    "render_controllers": ["controller.render.item_default"],
                }
            },
        }, pretty=True)
    write_json(os.path.join(rp, "animations", "rocco_items.animation.json"),
               {"format_version": "1.8.0", "animations": animations}, pretty=True)
