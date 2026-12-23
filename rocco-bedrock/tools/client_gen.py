# Genera lo del cliente que depende de la lista de animaciones y del modelo: la entidad del
# cliente, el controlador de animaciones, los controladores de dibujo (caras, accesorios,
# armadura, armas) y la tabla de animaciones que usa el script (scripts/gen/anims.js).
#
# Como funciona en Bedrock lo que en Java hace GeckoLib:
#  - El script (servidor) elige la animacion principal y la pone en la propiedad rocco:anim (un
#    numero de esta tabla). rocco:seq cambia cada vez que se pide, asi la misma animacion pedida
#    dos veces vuelve a arrancar. Con rocco:anim = 0 el cliente elige solo entre idle y walk.
#  - Las caras: la propiedad rocco:face, o la que ponga la linea de tiempo de la animacion
#    (v.tface), igual que el setAnimFace de Java.
#  - Lo que en RoccoModel se esconde por codigo, aca lo esconde part_visibility con Molang.
import json
import os

from PIL import Image

import rocco_data

GROUPS = [
    ("mate", lambda n: n == "mate" or n.startswith("mate_")),
    ("tortas", lambda n: n.startswith("tortas_")),
    ("truco", lambda n: n.startswith("truco_")),
    ("asado", lambda n: n.startswith("asado_")),
    ("cola", lambda n: n in ("cola_drink", "bottle_smash")),
    ("mic", lambda n: n in ("sing_groove", "sing_rap")),
    ("enchant", lambda n: n.startswith("enchant")),
    ("grave", lambda n: n.startswith("grave_")),
]
# Las que nunca son la principal: se suman encima.
OVERLAYS = {"talk", "blink"}
# Las que el cliente elige solo con rocco:anim = 0.
AUTO = {"idle", "walk"}
# Abrir la tapa sigue sola con su bucle (thenPlay + thenLoop en Java).
FOLLOW_UP = {"lid_open": "lid_dizzy", "lid_open_chill": "lid_dizzy_chill"}

MATE_BONES = ["mate", "termo", "mate_water"]
ASADO_BONES = ["grill", "meat_cook", "tongs", "apron_grill"]
TORTAS_BONES = ["fritura", "apron_cook", "dough_ball", "torta", "skimmer"]
TRUCO_BONES = ["cards_fan", "card_throw", "deal_card", "deck"]
MEATS = ["", "beef", "pork", "lamb"]
ARMOR_BONES = {
    "head": ["armor_head", "armor_head_jaw", "armor_head_top"],
    "chest": ["armor_chest", "armor_chest_right", "armor_chest_left", "armor_chest_right_wrist", "armor_chest_left_wrist"],
    "legs": ["armor_legs", "armor_legs_right", "armor_legs_left"],
    "feet": ["armor_feet_right", "armor_feet_left"],
}
WEAPON_BONES = ["weapon_sword", "weapon_axe", "weapon_trident", "weapon_bow", "weapon_crossbow", "weapon_bottle", "weapon_shield"]
# El orden de las propiedades rocco:armor_* (0 = nada).
ARMOR_MATERIALS = ["leather", "chainmail", "iron", "gold", "diamond", "netherite", "turtle"]
# rocco:weapon (0 = nada): que hueso. rocco:weapon_mat: con que textura.
WEAPON_KINDS = ["weapon_sword", "weapon_axe", "weapon_trident", "weapon_bow", "weapon_crossbow", "weapon_bottle"]
WEAPON_MATERIALS = ["wood", "stone", "iron", "gold", "diamond", "netherite", "special"]


def short(full):
    return full[len("animation.rocco."):]


def order_animations(all_names):
    names = [short(n) for n in all_names]
    main = [n for n in names if n not in OVERLAYS and n not in AUTO]
    ordered = []
    ranges = {}
    for group, test in GROUPS:
        members = sorted(n for n in main if test(n) and n not in ordered)
        if members:
            start = len(ordered) + 1
            ordered.extend(members)
            ranges[group] = (start, len(ordered))
    ordered.extend(sorted(n for n in main if n not in ordered))
    index = {n: i + 1 for i, n in enumerate(ordered)}
    return ordered, index, ranges


def in_range(ranges, group):
    lo, hi = ranges[group]
    return "(v.a >= %d && v.a <= %d)" % (lo, hi)


# Con las manos ocupadas no se ven el arma ni el escudo (RoccoGearLayer.handsBusy de Java): tomando
# mate o Roco Cola, cocinando, con las cartas, cantando, bailando, encantando, comiendo, regalando,
# sentado, dormido, viajando, en la tumba o naciendo.
HANDS_BUSY = ("mate", "tortas_", "truco_", "asado_", "cola_drink", "sing_", "enchant", "grave_", "dance", "clap",
              "celebrate", "food_eat", "eat", "swallowterror", "ender_", "potion_drink", "give_", "react_burp",
              "backpack_show", "sit", "stand_up", "sleep", "wake_up", "awaken", "plant", "death", "boat_", "ride_",
              "float_", "swim_", "fly_")


def playing(index, prefixes):
    """Molang: si la animacion principal es alguna que empieza asi (numeros seguidos, en un rango)."""
    ids = sorted(i for n, i in index.items() if n.startswith(prefixes))
    runs = []
    for i in ids:
        if runs and runs[-1][1] == i - 1:
            runs[-1][1] = i
        else:
            runs.append([i, i])
    return " || ".join("v.a == %d" % a if a == b else "(v.a >= %d && v.a <= %d)" % (a, b) for a, b in runs)


def children_map(geo_bones):
    kids = {}
    for b in geo_bones:
        if "parent" in b:
            kids.setdefault(b["parent"], []).append(b["name"])
    return kids


def descendants(name, kids):
    out = [name]
    for k in kids.get(name, []):
        out.extend(descendants(k, kids))
    return out


class Visibility:
    """part_visibility con Molang. Un hueso escondido arrastra a todos sus hijos (se listan
    explicitamente, asi no depende de si Bedrock esconde la jerarquia o no)."""

    def __init__(self, kids):
        self.kids = kids
        self.rules = {}

    def show_when(self, bone, expr):
        for b in descendants(bone, self.kids):
            prev = self.rules.get(b)
            self.rules[b] = expr if prev is None else "(%s) && (%s)" % (prev, expr)

    def as_list(self, star=None):
        out = []
        if star is not None:
            out.append({"*": star})
        for bone, expr in self.rules.items():
            out.append({bone: expr})
        return out


def body_visibility(kids, ranges, index):
    vis = Visibility(kids)
    all_bones = set(kids) | {c for cs in kids.values() for c in cs}
    for i, face in enumerate(rocco_data.FACES):
        for prefix in ("eyes_", "mouth_", "talk_", "face_"):
            bone = prefix + face
            if bone in all_bones:
                vis.show_when(bone, "v.face_shown == %d" % i)
    vis.show_when("mouth_talk", "q.property('rocco:talk') || q.property('rocco:eating')")
    vis.show_when("plant", "q.property('rocco:plant')")
    # Como en Java: la mochila no se ve plantado, en la tumba, dormido, en el bote, a caballo ni
    # sentado a la mesa del truco (el respaldo de la silla la atravesaria).
    no_pack = ["q.property('rocco:plant')", in_range(ranges, "grave"), in_range(ranges, "truco")]
    no_pack += ["v.a == %d" % index[n] for n in sorted(index)
                if n in ("sleep", "sleep_start", "wake_up", "plant", "plant_idle")
                or n.startswith("boat_") or n.startswith("ride_horse_")]
    for tier in range(1, 7):
        vis.show_when("backpack_%d" % tier, "q.property('rocco:pack') == %d && !(%s)" % (tier, " || ".join(no_pack)))
    vis.show_when("garden", "q.property('rocco:garden')")
    vis.show_when("lid_garden", "q.property('rocco:garden')")
    for bones in ARMOR_BONES.values():
        for b in bones:
            vis.show_when(b, "0")
    for b in WEAPON_BONES:
        vis.show_when(b, "0")
    vis.show_when("grave", in_range(ranges, "grave"))
    mate = "(q.property('rocco:mate') || %s || %s || %s)" % (
        in_range(ranges, "mate"), in_range(ranges, "tortas"), in_range(ranges, "truco"))
    for b in MATE_BONES:
        vis.show_when(b, mate)
    vis.show_when("cola", in_range(ranges, "cola"))
    vis.show_when("cola_cap", in_range(ranges, "cola"))
    vis.show_when("mic", in_range(ranges, "mic"))
    for b in ASADO_BONES:
        vis.show_when(b, in_range(ranges, "asado"))
    for b in TORTAS_BONES:
        vis.show_when(b, in_range(ranges, "tortas"))
    for b in TRUCO_BONES:
        vis.show_when(b, in_range(ranges, "truco"))
    for meat in range(1, 4):
        vis.show_when("meat_cook_" + MEATS[meat], "%s == %d" % (field(0, 3), meat))
        vis.show_when("raw_next_" + MEATS[meat], "%s == %d" % (field(2, 3), meat))
        for slot in range(4):
            vis.show_when("warm_%d_%s" % (slot + 1, MEATS[meat]), "%s == %d" % (field(4 + slot * 2, 3), meat))
    # Una sola masa que se achica (la escala la pone held_item_animation); dough_2 y dough_3 ya no se usan.
    vis.show_when("dough_1", "%s > 0" % field(*DOUGH_FIELD))
    vis.show_when("dough_2", "0")
    vis.show_when("dough_3", "0")
    for level in range(1, 5):
        vis.show_when("bowl_fill_%d" % level, "%s >= %d" % (field(17, 7), level))
    for card in range(1, 4):
        vis.show_when("card_fan_%d" % card, "%s >= %d" % (field(20, 3), card))
    # Con la coronita (casco de oro) se esconden las hojitas.
    crown = "q.property('rocco:armor_head') != %d" % (ARMOR_MATERIALS.index("gold") + 1)
    vis.show_when("head_leaves", crown)
    vis.show_when("hair_a", crown)
    # Las esferas de magia: solo sus cubos (adentro estan los localizadores de las manos).
    vis.rules["magic_right"] = in_range(ranges, "enchant")
    vis.rules["magic_left"] = in_range(ranges, "enchant")
    return vis.as_list()


# Los huesos que maneja el script, empaquetados en rocco:bits (igual que RoccoScene de Java).
BITS = "q.property('rocco:bits')"
# Lo que queda de la masa: 0 nada, de 1 (la ultima bolita) a 31 (entera).
DOUGH_FIELD = (12, 31)


def field(shift, mask):
    return "math.mod(math.floor(%s / %d), %d)" % (BITS, 2 ** shift, mask + 1)


def dough_scale():
    """RoccoScene.doughScale de Java: entera en 1, la ultima bolita a 0,3."""
    s = "(0.3 + 0.7 * %s / %d)" % (field(*DOUGH_FIELD), DOUGH_FIELD[1])
    return [s, s, s]


def gear_visibility(kids, keep):
    """Para una pasada de armadura o arma: se ve solo lo de 'keep' (las demas piezas de equipo
    se esconden; el resto del cuerpo es transparente en esa textura)."""
    vis = Visibility(kids)
    for bones in ARMOR_BONES.values():
        for b in bones:
            vis.show_when(b, "1" if b in keep else "0")
    for b in WEAPON_BONES:
        if b not in keep:
            vis.show_when(b, "0")
    return vis.as_list()


def controller(ordered, index):
    """Un estado por animacion. Cualquier cambio pasa por 'hub' (que sostiene idle un instante y
    reparte en el mismo cuadro): asi son 2 transiciones por estado y no N."""
    states = {}
    blend = 0.15
    hub_transitions = [{"auto": "v.a == 0"}]
    follow_from = {v: k for k, v in FOLLOW_UP.items()}
    for name in ordered:
        own = [index[name]]
        if name in follow_from:
            own.append(index[follow_from[name]])
        leave = " && ".join("v.a != %d" % i for i in own)
        state = {
            "animations": [name],
            "blend_transition": blend,
            "on_entry": ["v.seq = q.property('rocco:seq');", "v.tface = -1;"],
            "transitions": [{"hub": "(%s) || q.property('rocco:seq') != v.seq" % leave}],
        }
        if name in FOLLOW_UP:
            state["transitions"].insert(0, {"s_" + FOLLOW_UP[name]: "q.all_animations_finished"})
        states["s_" + name] = state
        if name not in follow_from:
            hub_transitions.append({"s_" + name: "v.a == %d" % index[name]})
    states["auto"] = {
        "animations": [{"idle": "1 - v.moving"}, {"walk": "v.moving"}],
        "blend_transition": blend,
        "on_entry": ["v.seq = q.property('rocco:seq');", "v.tface = -1;"],
        "transitions": [{"hub": "v.a != 0 || q.property('rocco:seq') != v.seq"}],
    }
    states["hub"] = {
        "animations": ["idle"],
        "transitions": hub_transitions,
    }
    return {
        "format_version": "1.10.0",
        "animation_controllers": {
            "controller.animation.rocco.main": {"initial_state": "hub", "states": states},
        },
    }


def client_entity(anim_names, particles, sounds, index):
    anims = {short(n): n for n in anim_names}
    anims["ctrl_main"] = "controller.animation.rocco.main"
    anims["held_item"] = "animation.rocco.held_item"
    textures = {"default": "textures/entity/rocco/rocco"}
    for m in ARMOR_MATERIALS:
        textures["armor_" + m] = "textures/entity/rocco/rocco_armor_" + m
    for m in WEAPON_MATERIALS:
        textures["weapon_" + m] = "textures/entity/rocco/rocco_weapon_" + m
    textures["bottle"] = "textures/entity/rocco/items/roco_cola_atlas"
    closed = [i for i, f in enumerate(rocco_data.FACES) if f in rocco_data.EYES_CLOSED]
    closed_expr = " || ".join("v.face_shown == %d" % i for i in closed)
    fx = {}
    for key in particles:
        fx[key] = "rocco:" + key
    here = "!q.property('rocco:gone')"
    renders = [{"controller.render.rocco.body": here}]
    for slot in ARMOR_BONES:
        renders.append({"controller.render.rocco.armor_" + slot: "%s && q.property('rocco:armor_%s') > 0" % (here, slot)})
    bottle = WEAPON_KINDS.index("weapon_bottle") + 1
    armed = here + " && v.hands_free && q.property('rocco:weapon') "
    renders.append({"controller.render.rocco.weapon": armed + "> 0 && q.property('rocco:weapon') != %d" % bottle})
    renders.append({"controller.render.rocco.bottle": armed + "== %d" % bottle})
    renders.append({"controller.render.rocco.shield": here + " && q.property('rocco:shield') && v.hands_free"})
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": "rocco:rocco",
                "materials": {"default": "entity_alphatest", "gear": "entity_alphatest"},
                # Dibuja lo que tiene en la mano (la comida, lo que regala) en el hueso rightItem.
                "enable_attachables": True,
                "textures": textures,
                "geometry": {"default": "geometry.rocco.entity", "comiendo": "geometry.rocco.comiendo"},
                "animations": anims,
                "scripts": {
                    "initialize": ["v.tface = -1;", "v.seq = -1;", "v.a = 0;", "v.face_shown = 0;", "v.hands_free = 1;", "v.holding = 0;", "v.tilt = 0;"],
                    "pre_animation": [
                        "v.a = q.property('rocco:anim');",
                        "v.face_shown = v.tface >= 0 ? v.tface : q.property('rocco:face');",
                        "v.moving = q.ground_speed > 0.3 ? 1 : 0;",
                        "v.hands_free = !(q.property('rocco:plant') || q.property('rocco:mate') || %s);"
                        % playing(index, HANDS_BUSY),
                        "v.holding = %s;" % playing(index, HELD_ANIMS),
                        # La inclinacion llega en grados enteros y cada tick: se suaviza cuadro a cuadro.
                        "v.tilt = v.tilt + (q.property('rocco:tilt') - v.tilt) * math.min(1, q.delta_time * 10);",
                    ],
                    "animate": [
                        "ctrl_main",
                        "held_item",
                        {"talk": "(q.property('rocco:talk') && !q.property('rocco:eating')) ? 1 : 0"},
                        {"blink": "(!q.property('rocco:plant') && !q.property('rocco:eating') && !(%s)) ? 1 : 0" % closed_expr},
                    ],
                },
                "particle_effects": fx,
                "sound_effects": {s.split(".", 1)[1]: s for s in sounds},
                "render_controllers": renders,
                "spawn_egg": {"base_color": "#C8A27A", "overlay_color": "#5DAA3C"},
            }
        },
    }


# Mientras come, toma o regala, lo de la mano cuelga de otro hueso (build.held_geometry).
BODY = "v.holding ? Geometry.comiendo : Geometry.default"


def render_controllers(kids, ranges, index):
    rc = {
        "controller.render.rocco.body": {
            "geometry": BODY,
            "materials": [{"*": "Material.default"}],
            "textures": ["Texture.default"],
            "part_visibility": body_visibility(kids, ranges, index),
        }
    }
    for slot, bones in ARMOR_BONES.items():
        arr = ["Texture.armor_" + m for m in ARMOR_MATERIALS]
        rc["controller.render.rocco.armor_" + slot] = {
            "arrays": {"textures": {"Array.armor": arr}},
            "geometry": BODY,
            "materials": [{"*": "Material.gear"}],
            "textures": ["Array.armor[math.max(0, q.property('rocco:armor_%s') - 1)]" % slot],
            "part_visibility": gear_visibility(kids, set(bones)),
        }
    rc["controller.render.rocco.weapon"] = {
        "arrays": {"textures": {"Array.weapon": ["Texture.weapon_" + m for m in WEAPON_MATERIALS]}},
        "geometry": BODY,
        "materials": [{"*": "Material.gear"}],
        "textures": ["Array.weapon[q.property('rocco:weapon_mat')]"],
        "part_visibility": gear_visibility(kids, set()) + [
            {b: "q.property('rocco:weapon') == %d" % (i + 1)} for i, b in enumerate(WEAPON_KINDS)],
    }
    # La botella rota (build.bottle_in_hand) usa la textura de su item, que no tiene nada que ver con la del
    # cuerpo: en esta pasada no se ve nada mas que ella.
    rc["controller.render.rocco.bottle"] = {
        "geometry": BODY,
        "materials": [{"*": "Material.gear"}],
        "textures": ["Texture.bottle"],
        "part_visibility": [{"*": "0"}, {"weapon_bottle": "1"}],
    }
    rc["controller.render.rocco.shield"] = {
        "geometry": BODY,
        "materials": [{"*": "Material.gear"}],
        "textures": ["Texture.weapon_special"],
        "part_visibility": gear_visibility(kids, set()) + [{"weapon_shield": "1"}] + [
            {b: "0"} for b in WEAPON_KINDS],
    }
    return {"format_version": "1.10.0", "render_controllers": rc}


def card_client(write_json, rp):
    """Una carta boca arriba sobre la mesa: un plano con la textura de esa carta (40 = dorso)."""
    textures = {}
    names = []
    for suit in rocco_data.CARD_SUITS:
        for number in rocco_data.CARD_NUMBERS:
            key = "%s_%d" % (suit, number)
            textures[key] = "textures/entity/rocco/cartas/" + key
            names.append("Texture." + key)
    textures["dorso"] = "textures/entity/rocco/cartas/dorso"
    names.append("Texture.dorso")
    w, h = rocco_data.CARD_SIZE
    write_json(os.path.join(rp, "models", "entity", "truco_carta.geo.json"), {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {"identifier": "geometry.truco_carta", "texture_width": w, "texture_height": h,
                            "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0, 0]},
            "bones": [{"name": "carta", "pivot": [0, 0, 0], "cubes": [{
                "origin": [-2, 0, -3], "size": [4, 0.1, 6],
                "uv": {
                    "up": {"uv": [w, h], "uv_size": [-w, -h]},
                    "down": {"uv": [0, 0], "uv_size": [w, h]},
                    "north": {"uv": [0, 0], "uv_size": [1, 1]}, "south": {"uv": [0, 0], "uv_size": [1, 1]},
                    "east": {"uv": [0, 0], "uv_size": [1, 1]}, "west": {"uv": [0, 0], "uv_size": [1, 1]},
                },
            }]}],
        }],
    }, pretty=True)
    write_json(os.path.join(rp, "entity", "truco_carta.entity.json"), {
        "format_version": "1.10.0",
        "minecraft:client_entity": {"description": {
            "identifier": "rocco:truco_carta",
            "materials": {"default": "entity_alphatest"},
            "textures": textures,
            "geometry": {"default": "geometry.truco_carta"},
            "render_controllers": ["controller.render.rocco.truco_carta"],
        }},
    }, pretty=True)
    return {"controller.render.rocco.truco_carta": {
        "arrays": {"textures": {"Array.cards": names}},
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}],
        "textures": ["Array.cards[q.property('rocco:card')]"],
    }}


LINE_STEPS = 10


def bobber_client(write_json, rp):
    """La boya del juego con su hilo (RoccoFishingLine de Java): el hilo son tramitos que cuelgan hasta la caña."""
    bones = [{"name": "hilo%d" % i, "pivot": [0, 0, 0], "cubes": [
        {"origin": [-0.07, -0.07, -16], "size": [0.14, 0.14, 16],
         "uv": {side: {"uv": [0, 0], "uv_size": [1, 1]} for side in ("north", "south", "east", "west", "up", "down")}}]} for i in range(LINE_STEPS)]
    write_json(os.path.join(rp, "models", "entity", "rocco_hilo.geo.json"), {
        "format_version": "1.12.0", "minecraft:geometry": [{
            "description": {"identifier": "geometry.rocco.hilo", "texture_width": 64, "texture_height": 64,
                            "visible_bounds_width": 16, "visible_bounds_height": 16, "visible_bounds_offset": [0, 0, 0]},
            "bones": bones}]}, pretty=True)
    Image.new("RGBA", (64, 64), (0, 0, 0, 255)).save(os.path.join(rp, "textures", "entity", "rocco", "hilo.png"))
    before = [
        # Vuela medio segundo en parabola desde la punta de la caña...
        "v.k = math.min(1, q.life_time * 2);",
        "v.r = q.property('rocco:reel') ? math.min(1, (v.r ?? 0) + q.delta_time / 0.3) : 0;",
        "v.tx = q.property('rocco:tip_x'); v.ty = q.property('rocco:tip_y'); v.tz = q.property('rocco:tip_z');",
        "v.far = math.sqrt(v.tx * v.tx + v.ty * v.ty + v.tz * v.tz);",
        # ... flota con un vaiven (al morder se hunde) ...
        "v.bob = v.k < 1 ? math.sin(v.k * 180) * (0.6 + v.far * 0.15) : (q.property('rocco:bite') ? -0.28 + math.sin(q.life_time * 1031) * 0.05 : math.sin(q.life_time * 229) * 0.035);",
        # ... y vuelve con un saltito.
        "v.back = math.max(1 - v.k, v.r);",
        "v.bx = v.tx * v.back; v.bz = v.tz * v.back;",
        "v.by = v.ty * v.back + v.bob * (1 - v.r) + math.sin(v.r * 180) * 0.4;",
        # El hilo: recto en el plano y colgando como una cuerda floja en altura.
        "v.dx = v.tx - v.bx; v.dy = v.ty - v.by - 0.2; v.dz = v.tz - v.bz;",
        "v.flat = math.max(0.001, math.sqrt(v.dx * v.dx + v.dz * v.dz));",
        "v.turn = -math.atan2(v.dx, v.dz);",
    ]
    hang = lambda t: (t * t + t) / 2
    anim = {"body": {"position": ["v.bx * 16", "v.by * 16", "-v.bz * 16"]}}
    for i in range(LINE_STEPS):
        a, b = i / LINE_STEPS, (i + 1) / LINE_STEPS
        rise = "v.dy * %.5f" % (hang(b) - hang(a))
        run = "v.flat * %.5f" % (b - a)
        anim["hilo%d" % i] = {
            "position": ["(v.bx + v.dx * %.5f) * 16" % a, "(v.by + 0.2 + v.dy * %.5f) * 16" % hang(a), "-(v.bz + v.dz * %.5f) * 16" % a],
            "rotation": ["-math.atan2(%s, %s)" % (rise, run), "v.turn", 0],
            "scale": [1, 1, "math.sqrt(math.pow(%s, 2) + math.pow(%s, 2))" % (rise, run)],
        }
    write_json(os.path.join(rp, "animations", "rocco_boya.animation.json"), {
        "format_version": "1.8.0", "animations": {"animation.rocco_boya.pesca": {"loop": True, "bones": anim}}}, pretty=True)
    write_json(os.path.join(rp, "entity", "boya.entity.json"), {
        "format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": "rocco:boya", "materials": {"default": "entity_alphatest"},
            # La boya es la del juego (no viaja en el paquete); el hilo es nuestro.
            "textures": {"default": "textures/entity/fishhook", "hilo": "textures/entity/rocco/hilo"},
            "geometry": {"default": "geometry.fishing_hook", "hilo": "geometry.rocco.hilo"},
            "animations": {"pesca": "animation.rocco_boya.pesca"},
            "scripts": {"initialize": ["v.r = 0;"], "pre_animation": before, "animate": ["pesca"]},
            "render_controllers": ["controller.render.rocco.boya", "controller.render.rocco.hilo"]}}}, pretty=True)
    return {"controller.render.rocco." + name: {
        "geometry": "Geometry." + key, "materials": [{"*": "Material.default"}], "textures": ["Texture." + key],
    } for name, key in (("boya", "default"), ("hilo", "hilo"))}


def bottle_client(write_json, rp):
    """La botella vacia en el aire: el mismo modelo que en la mano, dando vueltas."""
    write_json(os.path.join(rp, "animations", "rocco_botella.animation.json"), {
        "format_version": "1.8.0", "animations": {"animation.rocco_botella.vuelo": {"loop": True, "bones": {
            "hand": {"position": [0, 2, 0], "scale": 0.5},
            "display": {"rotation": ["q.life_time * 720", "-q.target_y_rotation", 0]}}}}}, pretty=True)
    write_json(os.path.join(rp, "entity", "botella_lanzada.entity.json"), {
        "format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": "rocco:botella_lanzada", "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/rocco/items/roco_cola_atlas"},
            "geometry": {"default": "geometry.rocco.botella_lanzada"},
            "animations": {"vuelo": "animation.rocco_botella.vuelo"},
            "scripts": {"animate": ["vuelo"]},
            "render_controllers": ["controller.render.rocco.botella"]}}}, pretty=True)
    return {"controller.render.rocco.botella": {
        "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}}


def furniture(write_json, rp):
    for name, anims in (("truco_mesa", ["aparecer"]), ("truco_silla", ["aparecer"])):
        extra = json.load(open(os.path.join(rp, "animations", name + ".animation.json"), encoding="utf-8"))
        anim_ids = {k.rsplit(".", 1)[-1]: k for k in extra["animations"]}
        write_json(os.path.join(rp, "entity", name + ".entity.json"), {
            "format_version": "1.10.0",
            "minecraft:client_entity": {
                "description": {
                    "identifier": "rocco:" + name,
                    "materials": {"default": "entity_alphatest"},
                    "textures": {"default": "textures/entity/rocco/" + name},
                    "geometry": {"default": "geometry." + name},
                    "animations": anim_ids,
                    "scripts": {"animate": [k for k in anim_ids if k == "aparecer"]},
                    "render_controllers": ["controller.render.rocco." + name],
                }
            },
        }, pretty=True)
    controllers = {
        "controller.render.rocco.truco_mesa": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
            "part_visibility": [{"mesa_chica": "q.property('rocco:size') == 0"},
                                {"mesa_mediana": "q.property('rocco:size') == 1"},
                                {"mesa_grande": "q.property('rocco:size') == 2"}],
        },
        "controller.render.rocco.truco_silla": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
            "part_visibility": [{"silla": "!q.property('rocco:for_rocco')"}, {"silla_rocco": "q.property('rocco:for_rocco')"}],
        },
    }
    # Los marcadores que persigue Rocco para ir a un lugar: existen pero no se dibujan.
    write_json(os.path.join(rp, "models", "entity", "rocco_meta.geo.json"), {
        "format_version": "1.12.0", "minecraft:geometry": [{
            "description": {"identifier": "geometry.rocco.meta", "texture_width": 16, "texture_height": 16},
            "bones": [{"name": "root", "pivot": [0, 0, 0]}]}]})
    for n in range(4):
        write_json(os.path.join(rp, "entity", "meta_%d.entity.json" % n), {
            "format_version": "1.10.0", "minecraft:client_entity": {"description": {
                "identifier": "rocco:meta_%d" % n, "materials": {"default": "entity_alphatest"},
                "textures": {"default": "textures/entity/rocco/truco_silla"},
                "geometry": {"default": "geometry.rocco.meta"},
                "render_controllers": ["controller.render.default"]}}}, pretty=True)
    controllers.update(card_client(write_json, rp))
    controllers.update(bobber_client(write_json, rp))
    controllers.update(bottle_client(write_json, rp))
    write_json(os.path.join(rp, "render_controllers", "rocco_furniture.render_controllers.json"), {
        "format_version": "1.10.0", "render_controllers": controllers}, pretty=True)


def anim_lengths(rp):
    data = json.load(open(os.path.join(rp, "animations", "rocco.animation.json"), encoding="utf-8"))
    return {short(k): v.get("animation_length", 0) for k, v in data["animations"].items()}


# Lo que tiene en la mano: Bedrock lo dibuja como en la mano de un jugador; en Java se dibuja derecho,
# de frente y a 0,34 de su tamaño en el hueso held (RoccoRenderer, HELD_ITEM_SCALE). Ajustado mirando el juego.
HELD_ITEM = {"position": [-2.5, -1.5, 0], "rotation": [-90, 0, 0], "scale": 0.34}

# La herramienta, agarrada como la agarra el jugador pero del tamaño de su patita (ITEM_POSE de Java).
TOOL = {"position": [0, 2, 0], "rotation": [-15, 0, 0], "scale": 0.6}


# Solo se ve en las animaciones que lo usan (como en Java): fuera de ellas el hueso held queda quieto
# y lo que tuviera en la mano asomaria al costado hasta que el script lo saca.
HELD_ANIMS = ("food_eat", "potion_drink", "give_", "truco_call_flor")


def held_item_animation(index):
    scale = "(%s) ? %s : 0" % (playing(index, HELD_ANIMS), HELD_ITEM["scale"])
    bones = {"rocco_item": {"position": HELD_ITEM["position"], "rotation": HELD_ITEM["rotation"], "scale": scale},
             "rocco_tool": {"position": TOOL["position"], "rotation": TOOL["rotation"],
                            "scale": "v.hands_free ? %s : 0" % TOOL["scale"]}}
    bones["dough_1"] = {"scale": dough_scale()}
    bones.update(upright_bones())
    bones.update(travel_bone())
    return {"format_version": "1.8.0", "animations": {"animation.rocco.held_item": {"loop": True, "bones": bones}}}


# Donde se sienta respecto del hombro del jugador (a caballo) y del lomo del lobo, en pixeles.
MOUNTS = {1: [-6.4, -11.5, -12], 2: [0, 0, 0]}


def travel_bone():
    """Volando se inclina con vos alrededor de su centro (RoccoRenderer.applyRotations). Montado, el asiento
    del juego no esta donde va el: se corre el dibujo."""
    def axis(i):
        return "q.property('rocco:mount') == 1 ? %s : (q.property('rocco:mount') == 2 ? %s : 0)" % (MOUNTS[1][i], MOUNTS[2][i])
    return {"viaje": {"rotation": ["v.tilt", 0, 0], "position": [axis(0), axis(1), axis(2)]}}


def upright_bones():
    """Los huesos de donde salen las particulas, sin el giro de sus padres ni el del cuerpo: asi lo que sale
    de ahi usa los ejes del mundo, como en Java. El 180 es porque Bedrock da vuelta X e Y de lo que sale de
    un localizador (comprobado en el juego con tres particulas de colores, una por eje)."""
    return {"up_" + name: {"relative_to": {"rotation": "entity"}, "rotation": [0, "180 + q.body_y_rotation", 180]}
            for name in rocco_data.LOCATORS}


def write_all(rp, anim_names, particles, sounds, write_json, bp=None):
    geo = json.load(open(os.path.join(rp, "models", "entity", "rocco.geo.json"), encoding="utf-8"))
    kids = children_map(geo["minecraft:geometry"][0]["bones"])
    ordered, index, ranges = order_animations(anim_names)
    write_json(os.path.join(rp, "animation_controllers", "rocco.animation_controllers.json"),
               controller(ordered, index), pretty=True)
    write_json(os.path.join(rp, "entity", "rocco.entity.json"), client_entity(anim_names, particles, sounds, index), pretty=True)
    write_json(os.path.join(rp, "render_controllers", "rocco.render_controllers.json"),
               render_controllers(kids, ranges, index), pretty=True)
    furniture(write_json, rp)
    write_json(os.path.join(rp, "animations", "rocco_held.animation.json"), held_item_animation(index), pretty=True)
    lengths = anim_lengths(rp)
    table = {n: {"id": index[n], "length": lengths.get(n, 0)} for n in ordered}
    if bp:
        path = os.path.join(bp, "scripts", "gen", "anims.js")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write("// Generado por tools/client_gen.py: no editar a mano.\n")
            f.write("export const ANIMS = %s;\n" % json.dumps(table, indent=1, sort_keys=True))
            f.write("export const FACES = %s;\n" % json.dumps(rocco_data.FACES))
            f.write("export const ARMOR_MATERIALS = %s;\n" % json.dumps(ARMOR_MATERIALS))
            f.write("export const WEAPON_KINDS = %s;\n" % json.dumps(WEAPON_KINDS))
            f.write("export const WEAPON_MATERIALS = %s;\n" % json.dumps(WEAPON_MATERIALS))
            f.write("export const ANIM_COUNT = %d;\n" % (len(ordered) + 1))
    return table
