# Lo del lado del comportamiento: la entidad de Rocco (componentes y propiedades que lee el
# cliente), los muebles del truco, los items, las recetas y los textos en tres idiomas.
import json
import os

import client_gen
import rocco_data

ANIM_MAX = 255

PROPERTIES = {
    # La animacion principal (scripts/gen/anims.js) y su numero de pedido.
    "rocco:anim": {"type": "int", "range": [0, ANIM_MAX], "default": 0, "client_sync": True},
    "rocco:seq": {"type": "int", "range": [0, 1000], "default": 0, "client_sync": True},
    # La cara (orden de RoccoExpression).
    "rocco:face": {"type": "int", "range": [0, len(rocco_data.FACES) - 1], "default": 0, "client_sync": True},
    "rocco:talk": {"type": "bool", "default": False, "client_sync": True},
    "rocco:eating": {"type": "bool", "default": False, "client_sync": True},
    "rocco:plant": {"type": "bool", "default": True, "client_sync": True},
    # Sin daño (plantado, despertando, en la tumba o saliendo): lo prende el script con el estado.
    "rocco:safe": {"type": "bool", "default": True, "client_sync": False},
    "rocco:pack": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:garden": {"type": "bool", "default": False, "client_sync": True},
    "rocco:mate": {"type": "bool", "default": False, "client_sync": True},
    # Viajando con vos (travel.js): cuanto se inclina volando y en que va montado (1 caballo, 2 lobo).
    # Derrotado y todavia sin enterrar: no se dibuja (grave.js).
    "rocco:gone": {"type": "bool", "default": False, "client_sync": True},
    "rocco:tilt": {"type": "int", "range": [-60, 80], "default": 0, "client_sync": True},
    "rocco:mount": {"type": "int", "range": [0, 2], "default": 0, "client_sync": True},
    # Los huesos de las escenas (RoccoScene: carne, masa, pote, cartas), empaquetados.
    "rocco:bits": {"type": "int", "range": [0, 4194303], "default": 0, "client_sync": True},
    "rocco:armor_head": {"type": "int", "range": [0, 7], "default": 0, "client_sync": True},
    "rocco:armor_chest": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:armor_legs": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:armor_feet": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:weapon": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:weapon_mat": {"type": "int", "range": [0, 6], "default": 0, "client_sync": True},
    "rocco:shield": {"type": "bool", "default": False, "client_sync": True},
    # Cubriendose con el escudo (fight.js): los golpes y las flechas no le hacen nada.
    "rocco:blocking": {"type": "bool", "default": False, "client_sync": True},
}

HOSTILE_FAMILIES = ["monster"]
# Segundos entre golpe y golpe: los 13 ticks de una espada en Java (el hacha, mas lenta, la frena fight.js).
ATTACK_EVERY = 0.65


def help_filter(mask):
    """Nunca a otro Rocco ni a sus muebles; el resto, segun las casillas."""
    family = lambda name, op="==": {"test": "is_family", "subject": "other", "operator": op, "value": name}
    options = []
    if mask & 1:
        options.append(family("monster"))
    if mask & 2:
        options.append({"all_of": [family("monster", "!="), family("player", "!=")]})
    if mask & 4:
        options.append(family("player"))
    return {"all_of": [family("rocco", "!="), family("rocco_furniture", "!="), {"any_of": options}]}


FAMILY = ["rocco", "mob", "companion"]
AWAKE = ["rocco:active", "rocco:follow", "rocco:stay", "rocco:hunt_hostiles", "rocco:busy"]
TRAVEL = ["rocco:travel", "rocco:phys_normal", "rocco:phys_seated", "rocco:phys_float", "rocco:family_base",
          "rocco:family_horse"]


def travel_event(*groups):
    """Cambia de forma de moverse: pone esos grupos y saca todos los demas."""
    return {"add": {"component_groups": list(groups)},
            "remove": {"component_groups": [g for g in TRAVEL + AWAKE if g not in groups]}}


def rocco_entity():
    hostile_filter = {"all_of": [
        {"test": "is_family", "subject": "other", "value": "monster"},
        {"test": "is_family", "subject": "other", "operator": "!=", "value": "creeper"},
    ]}
    groups = {
        # Plantado (durmiendo como brote): no se mueve ni lo empujan.
        "rocco:planted": {
            "minecraft:movement": {"value": 0.0},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        },
        # Despierto: camina, se defiende y te sigue (las metas de seguir van aparte).
        "rocco:active": {
            "minecraft:movement": {"value": 0.3},
            # Sacar un grupo no devuelve el valor anterior: si no se pisa aca, le quedaba la de brote (nada lo movia).
            "minecraft:knockback_resistance": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.melee_box_attack": {"priority": 2, "speed_multiplier": 1.25, "track_target": True, "cooldown_time": ATTACK_EVERY},
            "minecraft:behavior.hurt_by_target": {
                "priority": 1,
                "entity_types": {"filters": {"test": "is_family", "subject": "other", "operator": "!=", "value": "player"}},
            },
            "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 8.0, "probability": 0.05},
            "minecraft:behavior.random_look_around": {"priority": 9},
        },
        "rocco:follow": {
            "minecraft:behavior.follow_owner": {
                "priority": 4, "speed_multiplier": 1.15, "start_distance": 6, "stop_distance": 2.5,
                "can_teleport": False, "ignore_vibration": True, "max_distance": 48,  # aparecer al lado: keepup.js
            },
        },
        # A quien puede atacar para ayudarte (las tres casillas de su menu: 1 hostiles, 2 pacificos, 4
        # jugadores). Un grupo por combinacion, porque la meta es una sola.
        **{"rocco:help_%d" % m: {
            "minecraft:behavior.owner_hurt_by_target": {"priority": 1, "entity_types": [{"filters": help_filter(m)}]},
            "minecraft:behavior.owner_hurt_target": {"priority": 2, "entity_types": [{"filters": help_filter(m)}]},
        } for m in range(1, 8)},
        # Quieto en un lugar (dejar de seguir, cuidar la casa): da vueltas cerca.
        "rocco:stay": {
            "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8, "xz_dist": 5, "y_dist": 2},
        },
        "rocco:hunt_hostiles": {
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 3, "reselect_targets": True, "within_radius": 12.0, "must_see": True,
                "entity_types": [{"filters": hostile_filter, "max_dist": 12}],
            },
        },
        # En una escena (asado, tortas, truco, mate): ni camina ni lo empujan.
        # Quieto, el cuerpo no acompaña a la cabeza: sin esto, al girarlo para que te mire (cocinando, cebando)
        # quedaba de costado o de espaldas.
        "rocco:busy": {
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:body_rotation_always_follows_head": {},
        },
        "rocco:not_busy": {},
        # La vida de Java (20). Va en un grupo que se agrega una sola vez y no se saca nunca: los Rocco
        # guardados con la version anterior (40) tambien quedan con esta.
        "rocco:vida": {"minecraft:health": {"value": 20, "max": 20}},
        "rocco:noop": {},
        "rocco:tamed": {"minecraft:is_tamed": {}},
        # Sentado a la mesa del truco: lo ubica el script (0,5625 arriba de su silla, como en Java).
        "rocco:seated": {
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:knockback_resistance": {"value": 1.0},
        },
        # Yendo a un lugar por un trabajo (walk.js): no hay forma de mandarlo a una coordenada, asi que
        # el script pone ahi un marcador invisible y Rocco "lo persigue" con el buscador de caminos del
        # juego (abre puertas, sube escalones). Un grupo por numero, para que dos Roccos no se mezclen.
        **{"rocco:walk_%d" % n: {
            "minecraft:movement": {"value": 0.3},
            "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
            "minecraft:behavior.float": {"priority": 0},
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 1, "must_see": False, "reselect_targets": True, "within_radius": 64.0, "scan_interval": 2,
                "entity_types": [{"filters": {"test": "is_family", "subject": "other", "value": "rocco_meta_%d" % n}, "max_dist": 64}],
            },
            "minecraft:behavior.melee_box_attack": {"priority": 2, "speed_multiplier": 1.1, "track_target": True, "cooldown_time": ATTACK_EVERY},
        } for n in range(4)},
        # La fisica va en dos grupos que se intercambian, nunca en la base: si el grupo de sentado
        # la pisara, al sacarlo Bedrock podria dejarlo sin fisica (sin choque con el suelo).
        "rocco:phys_normal": {"minecraft:physics": {}},
        "rocco:phys_seated": {"minecraft:physics": {"has_gravity": False, "has_collision": False}},
        # Viajando con vos (travel.js lo mueve con envion cada tick): sin metas ni gravedad. En el agua choca
        # con las paredes; volando y en el barquito no, como en Java.
        "rocco:travel": {
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        },
        "rocco:phys_float": {"minecraft:physics": {"has_gravity": False, "has_collision": True}},
        # Los asientos del juego miran la familia: los hombros del jugador son para loros domados. Solo la tiene mientras va montado (y la de siempre va en un grupo porque
        # sacar un grupo no devuelve el valor de la base).
        "rocco:family_base": {"minecraft:type_family": {"family": FAMILY}},
        "rocco:family_horse": {"minecraft:type_family": {"family": FAMILY + ["parrot_tame"]}},
        # En la tumba: quieto (que no lo lastimen lo decide la propiedad rocco:safe).
        "rocco:grave": {
            "minecraft:movement": {"value": 0.0},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        },
    }
    events = {
        "minecraft:entity_spawned": {"add": {"component_groups": ["rocco:planted", "rocco:phys_normal"]}},
        "rocco:physics": {"add": {"component_groups": ["rocco:phys_normal"]}, "remove": {"component_groups": ["rocco:phys_seated"]}},
        "rocco:tamed": {"add": {"component_groups": ["rocco:tamed"]}},
        "rocco:seat": {"add": {"component_groups": ["rocco:seated", "rocco:busy", "rocco:phys_seated"]},
                       "remove": {"component_groups": ["rocco:active", "rocco:phys_normal"]}},
        "rocco:unseat": {"add": {"component_groups": ["rocco:active", "rocco:phys_normal"]},
                         "remove": {"component_groups": ["rocco:seated", "rocco:busy", "rocco:phys_seated"]}},
        "rocco:interacted": {"add": {"component_groups": ["rocco:noop"]}},
        "rocco:target_on": {"add": {"component_groups": ["rocco:noop"]}},
        "rocco:blocked": {"add": {"component_groups": ["rocco:noop"]}},
        "rocco:died": {"add": {"component_groups": ["rocco:grave"]},
                       "remove": {"component_groups": ["rocco:active", "rocco:follow", "rocco:stay", "rocco:hunt_hostiles", "rocco:busy"]}},
        "rocco:plant": {"add": {"component_groups": ["rocco:planted"]},
                        "remove": {"component_groups": ["rocco:active", "rocco:follow", "rocco:stay", "rocco:hunt_hostiles", "rocco:busy", "rocco:grave"]}},
        "rocco:wake": {"add": {"component_groups": ["rocco:active", "rocco:follow", "rocco:hunt_hostiles"]},
                       "remove": {"component_groups": ["rocco:planted", "rocco:grave", "rocco:stay"]}},
        "rocco:follow": {"add": {"component_groups": ["rocco:follow"]}, "remove": {"component_groups": ["rocco:stay"]}},
        "rocco:stay": {"add": {"component_groups": ["rocco:stay"]}, "remove": {"component_groups": ["rocco:follow"]}},
        **{"rocco:help_%d" % m: {
            **({"add": {"component_groups": ["rocco:help_%d" % m]}} if m else {}),
            "remove": {"component_groups": ["rocco:help_%d" % o for o in range(1, 8) if o != m]},
        } for m in range(8)},
        "rocco:vida": {"add": {"component_groups": ["rocco:vida"]}},
        **{"rocco:walk_%d" % n: {
            "add": {"component_groups": ["rocco:walk_%d" % n]},
            "remove": {"component_groups": ["rocco:active", "rocco:follow", "rocco:stay", "rocco:hunt_hostiles", "rocco:busy"]},
        } for n in range(4)},
        "rocco:walk_end": {"remove": {"component_groups": ["rocco:walk_%d" % n for n in range(4)]}},
        "rocco:travel_air": travel_event("rocco:travel", "rocco:phys_seated"),
        "rocco:travel_water": travel_event("rocco:travel", "rocco:phys_float"),
        "rocco:travel_horse": travel_event("rocco:travel", "rocco:phys_seated", "rocco:family_horse"),
        # Las metas las devuelve despues walk.js (restoreGoals).
        "rocco:travel_end": {"add": {"component_groups": ["rocco:phys_normal", "rocco:family_base"]},
                             "remove": {"component_groups": [g for g in TRAVEL if g not in ("rocco:phys_normal", "rocco:family_base")]}},
        "rocco:hunt_on": {"add": {"component_groups": ["rocco:hunt_hostiles"]}},
        "rocco:hunt_off": {"remove": {"component_groups": ["rocco:hunt_hostiles"]}},
        "rocco:busy": {"add": {"component_groups": ["rocco:busy"]}, "remove": {"component_groups": ["rocco:active"]}},
        "rocco:free": {"add": {"component_groups": ["rocco:active"]}, "remove": {"component_groups": ["rocco:busy"]}},
        "rocco:grave": {"add": {"component_groups": ["rocco:grave"]},
                        "remove": {"component_groups": ["rocco:active", "rocco:follow", "rocco:stay", "rocco:hunt_hostiles", "rocco:busy"]}},
    }
    components = {
        "minecraft:type_family": {"family": FAMILY},
        # Un solo sensor, en la base (un grupo que trae el suyo lo reemplaza, y al sacar el grupo
        # Bedrock puede dejarlo sin ninguno). Plantado o en la tumba no le hace nada ningun golpe
        # (propiedad rocco:safe). Un golpe que lo mataria no se aplica y lo manda a la tumba, como
        # en Java. Sin "min" en la vida: con min 1 el juego lo daba por muerto igual (mensaje de
        # muerte, sin choque con el suelo y sin recibir mas golpes) aunque el script lo moviera.
        "minecraft:damage_sensor": {"triggers": [
            {"on_damage": {"filters": {"test": "bool_property", "domain": "rocco:safe", "operator": "==", "value": True}},
             "deals_damage": "no"},
            *[{"on_damage": {"filters": {"test": "bool_property", "domain": "rocco:blocking", "operator": "==", "value": True}, "event": "rocco:blocked"},
               "cause": cause, "deals_damage": "no"} for cause in ("entity_attack", "projectile")],
            {"on_damage": {"filters": {"test": "has_damage", "value": "fatal"}, "event": "rocco:died"},
             "deals_damage": "no"},
            {"cause": "fall", "deals_damage": "no"},
        ]},
        "minecraft:collision_box": {"width": 0.6, "height": 1.3},
        "minecraft:health": {"value": 20, "max": 20},
        # El daño lo hace el script en el tick justo de la animacion (fight.js land).
        "minecraft:attack": {"damage": 0},
        "minecraft:on_target_acquired": {"event": "rocco:target_on", "target": "self"},
        "minecraft:movement.basic": {},
        "minecraft:navigation.walk": {
            "can_path_over_water": True, "avoid_water": True, "avoid_damage_blocks": True,
            "can_open_doors": True, "can_pass_doors": True, "can_walk": True,
        },
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:nameable": {"always_show": True, "allow_name_tag_renaming": True},
        "minecraft:persistent": {},
        "minecraft:tameable": {"probability": 0.0, "tame_event": {"event": "rocco:tamed", "target": "self"}},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0, "breathes_water": True},
        # Con "container" el juego abre la pantalla de cofre al tocarlo (main.js decide cuando se puede).
        "minecraft:inventory": {"container_type": "container", "inventory_size": 216, "private": False, "can_be_siphoned_from": False},
        "minecraft:equipment": {},
        "minecraft:experience_reward": {"on_death": "0"},
        # Sin una interaccion declarada, en el celular no aparece el boton para tocarlo.
        # Plantado o en la tumba no se abre el cofre. Agachado, su menu.
        "minecraft:interact": {"interactions": [
            {"on_interact": {"filters": {"all_of": [
                {"test": "is_family", "subject": "other", "value": "player"},
                {"test": "bool_property", "domain": "rocco:safe", "operator": "==", "value": True}]}, "event": "rocco:interacted"},
             "interact_text": "action.interact.rocco"},
            {"on_interact": {"filters": {"all_of": [
                {"test": "is_family", "subject": "other", "value": "player"},
                {"test": "is_sneaking", "subject": "other", "value": True}]}, "event": "rocco:interacted"},
             "interact_text": "action.interact.rocco_menu"},
        ]},
        "minecraft:conditional_bandwidth_optimization": {},
        "minecraft:balloonable": {"mass": 0.5},
        "minecraft:leashable": {"soft_distance": 4.0, "hard_distance": 6.0, "max_distance": 10.0},
    }
    return {
        "format_version": "1.21.40",
        "minecraft:entity": {
            "description": {
                "identifier": "rocco:rocco",
                "is_spawnable": True,
                "is_summonable": True,
                "properties": PROPERTIES,
            },
            "component_groups": groups,
            "components": components,
            "events": events,
        },
    }


def marker_entity(n):
    """El marcador invisible que persigue Rocco para llegar a un lugar (walk.js)."""
    return {
        "format_version": "1.21.40",
        "minecraft:entity": {
            "description": {"identifier": "rocco:meta_%d" % n, "is_spawnable": False, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["rocco_furniture", "rocco_meta_%d" % n]},
                "minecraft:collision_box": {"width": 0.1, "height": 0.1},
                "minecraft:health": {"value": 1000, "max": 1000},
                "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:knockback_resistance": {"value": 1.0},
                "minecraft:fire_immune": {},
                # Por las dudas: si quedara uno suelto, se borra solo al minuto.
                "minecraft:timer": {"looping": False, "time": 60, "time_down_event": {"event": "rocco:gone"}},
            },
            "component_groups": {"rocco:gone": {"minecraft:instant_despawn": {}}},
            "events": {"rocco:gone": {"add": {"component_groups": ["rocco:gone"]}}},
        },
    }


def bobber_entity():
    """La boya de cuando pesca (chores_misc.js). 'tip' es donde esta la punta de la caña, desde la boya."""
    tip = {"type": "float", "range": [-12.0, 12.0], "default": 0.0, "client_sync": True}
    flag = {"type": "bool", "default": False, "client_sync": True}
    out = marker_entity(0)
    entity = out["minecraft:entity"]
    entity["description"] = {
        "identifier": "rocco:boya", "is_spawnable": False, "is_summonable": True,
        "properties": {"rocco:tip_x": tip, "rocco:tip_y": tip, "rocco:tip_z": tip, "rocco:bite": flag, "rocco:reel": flag},
    }
    entity["components"]["minecraft:type_family"] = {"family": ["rocco_furniture"]}
    # Sin fisica no se la lleva la corriente.
    del entity["components"]["minecraft:physics"]
    return out


def bottle_entity():
    """La Roco Cola vacia que tira el jugador (bottle.js). Al pegar, el script la hace pedazos."""
    return {
        "format_version": "1.21.40",
        "minecraft:entity": {
            "description": {"identifier": "rocco:botella_lanzada", "is_spawnable": False, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["rocco_furniture"]},
                "minecraft:collision_box": {"width": 0.25, "height": 0.25},
                "minecraft:physics": {},
                "minecraft:projectile": {"gravity": 0.03, "power": 1.3, "inertia": 0.99, "liquid_inertia": 0.8, "anchor": 1, "offset": [0, -0.1, 0]},
                "minecraft:conditional_bandwidth_optimization": {
                    "default_values": {"max_optimized_distance": 80.0, "max_dropped_ticks": 5, "use_motion_prediction_hints": True}},
            },
        },
    }


def card_entity():
    return {
        "format_version": "1.21.40",
        "minecraft:entity": {
            "description": {
                "identifier": "rocco:truco_carta", "is_spawnable": False, "is_summonable": True,
                "properties": {"rocco:card": {"type": "int", "range": [0, 40], "default": 40, "client_sync": True}},
            },
            "components": {
                "minecraft:type_family": {"family": ["rocco_furniture"]},
                "minecraft:collision_box": {"width": 0.01, "height": 0.01},
                "minecraft:health": {"value": 1000, "max": 1000},
                "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:knockback_resistance": {"value": 1.0},
            },
        },
    }


def furniture_entity(name, seat):
    comps = {
        "minecraft:type_family": {"family": ["rocco_furniture"]},
        "minecraft:collision_box": {"width": 0.9 if not seat else 0.6, "height": 0.8 if not seat else 0.5},
        "minecraft:health": {"value": 1000, "max": 1000},
        "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
        "minecraft:knockback_resistance": {"value": 1.0},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:physics": {"has_gravity": False, "has_collision": False},
        "minecraft:movement": {"value": 0.0},
        "minecraft:persistent": {},
    }
    description = {"identifier": "rocco:" + name, "is_spawnable": False, "is_summonable": True}
    groups = {}
    events = {}
    if seat:
        # La silla de Rocco es la mas chica (silla_rocco); la tuya es para sentarse.
        description["properties"] = {"rocco:for_rocco": {"type": "bool", "default": False, "client_sync": True}}
        groups["rocco:for_player"] = {"minecraft:rideable": {
            "seat_count": 1, "family_types": ["player"], "interact_text": "action.interact.sit",
            "pull_in_entities": False, "seats": {"position": [0, 0.1, 0]},
        }}
        events["rocco:for_player"] = {"add": {"component_groups": ["rocco:for_player"]}}
    else:
        description["properties"] = {"rocco:size": {"type": "int", "range": [0, 2], "default": 0, "client_sync": True}}
    out = {
        "format_version": "1.21.40",
        "minecraft:entity": {"description": description, "components": comps},
    }
    if groups:
        out["minecraft:entity"]["component_groups"] = groups
        out["minecraft:entity"]["events"] = events
    return out


def item(name, extra, stack=64, category="items", named=None):
    comps = {
        "minecraft:icon": {"textures": {"default": "rocco_" + name}},
        "minecraft:display_name": {"value": "item.rocco:%s" % (named or name)},
        "minecraft:max_stack_size": stack,
    }
    comps.update(extra)
    return {
        "format_version": "1.21.40",
        "minecraft:item": {
            "description": {"identifier": "rocco:" + name, "menu_category": {"category": category}},
            "components": comps,
        },
    }


def food(nutrition, saturation, anim="eat", seconds=1.6, always=False, converts=None):
    comps = {
        "minecraft:food": {"nutrition": nutrition, "saturation_modifier": saturation, "can_always_eat": always},
        "minecraft:use_modifiers": {"use_duration": seconds, "movement_modifier": 0.35},
        "minecraft:use_animation": anim,
    }
    if converts:
        comps["minecraft:food"]["using_converts_to"] = converts
    return comps


def items():
    out = {
        # El mate: lo pasa Rocco, se toma (y vuelve a quedar en la mano para devolverlo).
        "mate": item("mate", food(0, 0.0, "drink", 1.6, True), 1, "equipment"),
        # El mismo mate con uno y dos sorbos menos, y vacio: lo va cambiando el script (items.js sipMate).
        "mate_sorbo_1": item("mate_sorbo_1", food(0, 0.0, "drink", 1.6, True), 1, "none", "mate"),
        "mate_sorbo_2": item("mate_sorbo_2", food(0, 0.0, "drink", 1.6, True), 1, "none", "mate"),
        "mate_vacio": item("mate_vacio", {}, 1, "none", "mate"),
        "roco_cola": item("roco_cola", food(2, 0.3, "drink", 1.6, True, "rocco:roco_cola_half"), 16),
        "roco_cola_half": item("roco_cola_half", food(2, 0.3, "drink", 1.6, True, "rocco:roco_cola_empty"), 16),
        "roco_cola_empty": item("roco_cola_empty", {}, 16),
        # Solo para mostrar: la Roco Cola que Rocco tiene en la mano cuando te la da (la de verdad es
        # un modelo 3D que en su mano quedaria mal ubicado). No aparece en el menu creativo.
        "cola_en_mano": item("cola_en_mano", {
            "minecraft:icon": {"textures": {"default": "rocco_roco_cola"}},
            "minecraft:display_name": {"value": "item.rocco:roco_cola"},
        }, 1, "none"),
        "botella_rota": item("botella_rota", {
            "minecraft:damage": 3, "minecraft:durability": {"max_durability": 40},
            "minecraft:hand_equipped": True, "minecraft:can_destroy_in_creative": False,
            "minecraft:enchantable": {"slot": "sword", "value": 5},
        }, 1, "equipment"),
        "torta_frita": item("torta_frita", food(4, 0.5)),
        "asado_de_tira": item("asado_de_tira", food(10, 0.8)),
        "bondiola_asada": item("bondiola_asada", food(10, 0.8)),
        "costillitas_de_cordero": item("costillitas_de_cordero", food(8, 0.8)),
        "semillita": item("semillita", {"minecraft:glint": False}, 1),
        "flor_amistad": item("flor_amistad", {"minecraft:glint": True}, 1),
    }
    for tier in range(1, 7):
        name = "mochila_%d" % tier
        out[name] = item(name, {"minecraft:glint": tier >= 6}, 1, "equipment")
    return out


LEAVES = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "azalea", "pale_oak"]


def recipes(java_res):
    out = {}
    folder = os.path.join(java_res, "data", "rocco", "recipe")
    for name in sorted(os.listdir(folder)):
        java = json.load(open(os.path.join(folder, name), encoding="utf-8"))
        base = name[:-5]
        variants = [None]
        if any(v.get("tag") == "minecraft:leaves" for v in java["key"].values()):
            variants = LEAVES
        for leaves in variants:
            key = {}
            for k, v in java["key"].items():
                if v.get("tag") == "minecraft:leaves":
                    key[k] = {"item": "minecraft:%s_leaves" % leaves}
                else:
                    key[k] = {"item": v["item"]}
            rid = "rocco:" + base + ("" if leaves is None else "_" + leaves)
            out[rid.split(":")[1]] = {
                "format_version": "1.20.10",
                "minecraft:recipe_shaped": {
                    "description": {"identifier": rid},
                    "tags": ["crafting_table"],
                    "pattern": java["pattern"],
                    "key": key,
                    "unlock": [{"item": "minecraft:crafting_table"}],
                    "result": {"item": java["result"]["id"], "count": java["result"].get("count", 1)},
                },
            }
    return out


# ---------------------------------------------------------------- textos

LANG_FILES = {"es_es": "es_ES", "en_us": "en_US", "pt_br": "pt_BR"}
JAVA_TO_BEDROCK_KEYS = {
    "entity.rocco.rocco": "entity.rocco:rocco.name",
    "entity.rocco.truco_mesa": "entity.rocco:truco_mesa.name",
    "entity.rocco.truco_silla": "entity.rocco:truco_silla.name",
}


def lang_files(rp, java_assets, src):
    texts = os.path.join(rp, "texts")
    os.makedirs(texts, exist_ok=True)
    item_names = list(items())
    for java_name, bedrock_name in LANG_FILES.items():
        java = json.load(open(os.path.join(java_assets, "lang", java_name + ".json"), encoding="utf-8"))
        lines = {}
        for jk, bk in JAVA_TO_BEDROCK_KEYS.items():
            if jk in java:
                lines[bk] = java[jk]
        for jk, v in java.items():
            if jk.startswith("gui.rocco.truco."):
                lines[jk] = v
        for name in item_names:
            jk = "item.rocco." + name
            if jk in java:
                lines["item.rocco:%s" % name] = java[jk]
        lines["item.spawn_egg.entity.rocco:rocco.name"] = java.get("item.rocco.rocco_spawn_egg", "Rocco")
        own = os.path.join(src, "texts", java_name + ".json")
        if os.path.exists(own):
            lines.update(json.load(open(own, encoding="utf-8")))
        with open(os.path.join(texts, bedrock_name + ".lang"), "w", encoding="utf-8", newline="\n") as f:
            for k, v in lines.items():
                f.write("%s=%s\n" % (k, str(v).replace("\n", "\\n")))
    with open(os.path.join(texts, "languages.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(list(LANG_FILES.values()), f)


def write_all(bp, rp, java_main, java_assets, write_json):
    write_json(os.path.join(bp, "entities", "rocco.json"), rocco_entity(), pretty=True)
    write_json(os.path.join(bp, "entities", "truco_mesa.json"), furniture_entity("truco_mesa", False), pretty=True)
    write_json(os.path.join(bp, "entities", "truco_silla.json"), furniture_entity("truco_silla", True), pretty=True)
    write_json(os.path.join(bp, "entities", "truco_carta.json"), card_entity(), pretty=True)
    write_json(os.path.join(bp, "entities", "boya.json"), bobber_entity(), pretty=True)
    write_json(os.path.join(bp, "entities", "botella_lanzada.json"), bottle_entity(), pretty=True)
    for n in range(4):
        write_json(os.path.join(bp, "entities", "meta_%d.json" % n), marker_entity(n), pretty=True)
    for name, data in items().items():
        write_json(os.path.join(bp, "items", name + ".json"), data, pretty=True)
    write_json(os.path.join(bp, "loot_tables", "rocco", "cola_en_mano.json"), {"pools": [
        {"rolls": 1, "entries": [{"type": "item", "name": "rocco:cola_en_mano", "weight": 1}]}]}, pretty=True)
    for name, data in recipes(os.path.join(java_main, "resources")).items():
        write_json(os.path.join(bp, "recipes", name + ".json"), data, pretty=True)
    src = os.path.join(os.path.dirname(os.path.dirname(bp)), "src")
    lang_files(rp, java_assets, src)
