# Las pantallas de Rocco con el diseño de las de Java (RoccoMenuScreen, RoccoEquipmentScreen).
#
# Bedrock solo deja mostrar formularios, pero el paquete de recursos puede cambiar como se dibujan: si el
# titulo empieza con una marca nuestra se usa nuestro diseño; todos los demas formularios (los del juego y
# los de otros complementos) quedan como siempre. Cada boton va en un lugar fijo segun su numero.
# Todo se ubica en porcentajes del panel, asi entra igual en un celular.
import os

from PIL import Image, ImageDraw

MENU = "§1§r§1"
GEAR = "§1§r§2"
PANEL_W = 372.0
# El alto de cada pantalla (el del menu es mas bajo: le sobraba lugar abajo).
MENU_H, GEAR_H = 240.0, 276.0
PANEL_H = MENU_H
PAD = 10
COL = (PANEL_W - 2 * PAD - 8) / 3
ROW, GAP = 19, 3
GRID_TOP = 68
BAR_W = 64
BOND_W = 98  # entra el nombre mas largo de la amistad
BAR_STEPS = 20


def pct(v, total):
    return "%.3f%%" % (v * 100.0 / total)


def place(x, y, w, h):
    return {"anchor_from": "top_left", "anchor_to": "top_left",
            "offset": [pct(x, PANEL_W), pct(y, PANEL_H)], "size": [pct(w, PANEL_W), pct(h, PANEL_H)]}


def button(index, x, y, w, h, tip=None, kind="rocco_button", scale=None):
    b = {"collection_index": index}
    if scale:
        b["$letra"] = scale
    b.update(place(x, y, w, h))
    if tip:
        b["$tip"] = tip
        b["$has_tip"] = True
        # Los de abajo muestran la ayuda hacia arriba, para que no se salga de la pantalla.
        if y > PANEL_H * 0.55:
            b["$tip_from"], b["$tip_to"], b["$tip_offset"] = "top_middle", "bottom_middle", [0, -2]
    return {"b%d@server_form.%s" % (index, kind): b}


def text(name, key, x, y, w, color, scale=1.0, align="left"):
    c = {"type": "label", "text": key, "localize": True, "color": color, "shadow": True, "layer": 5, "font_scale_factor": scale,
         "text_alignment": align}
    c.update(place(x, y, w, 10))
    return {name: c}


def line(name, y):
    c = {"type": "image", "texture": "textures/ui/rocco/blanco", "alpha": 0.25, "layer": 3, "keep_ratio": False, "fill": True}
    c.update(place(PAD, y, PANEL_W - 2 * PAD, 1))
    return {name: c}


def portrait(index, x, y, size):
    c = {"type": "image", "collection_index": index, "layer": 6, "keep_ratio": True, "bindings": [
        {"binding_name": "#form_button_texture", "binding_name_override": "#texture", "binding_type": "collection",
         "binding_collection_name": "form_buttons"},
        {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system",
         "binding_type": "collection", "binding_collection_name": "form_buttons"}]}
    c.update(place(x, y, size, size))
    return {"retrato": c}


def shown_if(flags, want):
    """Visible segun si el titulo trae alguna de las marcas."""
    minus = "#title_text"
    for f in flags:
        minus = "(%s - '%s')" % (minus, f)
    test = "(%s = #title_text)" % minus
    return [{"binding_name": "#title_text"},
            {"binding_type": "view", "source_property_name": "(not %s)" % test if want else test, "target_property_name": "#visible"}]


def collection_text(index, align="left"):
    """El texto de un boton, suelto (sin el boton)."""
    return {"type": "label", "text": "#form_button_text", "collection_index": index, "color": [1, 1, 1], "shadow": True, "layer": 5, "text_alignment": align,
            "bindings": [{"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"}]}


def header(controls, index, bond):
    """Retrato, nombre y estado; abajo la amistad con su barra (como en Java) y, a la derecha, si hay IA."""
    controls.append(portrait(index, PAD + 2, 6, 44))
    body = {"type": "label", "text": "#form_text", "color": [1, 1, 1], "shadow": True, "layer": 5, "line_padding": 3}
    body.update(place(PAD + 52, 9, PANEL_W - 2 * PAD - 52, 26))
    controls.append({"estado": body})
    name = collection_text(bond)
    name.update(place(PAD + 52, 37, BOND_W, 10))
    controls.append({"amistad": name})
    bar = portrait(bond, 0, 0, 1)["retrato"]
    bar.update(place(PAD + 52 + BOND_W, 38, BAR_W, 6))
    bar["keep_ratio"] = False
    controls.append({"barra": bar})
    ia = collection_text(bond + 1, "right")
    ia.update(place(PANEL_W - PAD - 130, 37, 130, 10))
    controls.append({"ia": ia})
    controls.append(line("linea_arriba", 54))


def menu_panel():
    global PANEL_H
    PANEL_H = MENU_H
    c = []
    header(c, 23, 24)
    for i, key in enumerate(("rocco.ui.with_you", "rocco.ui.tasks", "rocco.ui.plans")):
        c.append(text("titulo_%d" % i, key, PAD + i * (COL + 4) + 1, GRID_TOP - 11, COL, [1, 1, 0.33]))
    for col in range(3):
        for row in range(5):
            n = col * 5 + row
            c.append(button(n, PAD + col * (COL + 4), GRID_TOP + row * (ROW + GAP), COL, ROW, "rocco.tip.%d" % n))
    fight = GRID_TOP + 5 * (ROW + GAP) + 4
    c.append(text("pelea", "rocco.ui.can_attack", PAD + 1, fight + 5, 84, [1, 1, 0.33]))
    w = (PANEL_W - 2 * PAD - 86 - 8) / 3
    for i in range(3):
        c.append(button(15 + i, PAD + 86 + i * (w + 4), fight, w, ROW, "rocco.tip.%d" % (15 + i)))
    c.append(line("linea_abajo", fight + ROW + 5))
    foot = fight + ROW + 10
    x = PAD
    # Hablar, Voz e IA, Personalidad (el texto mas largo), Ayuda y Cerrar.
    for n, w in ((18, 60), (26, 68), (19, 92), (20, 58), (21, 62)):
        c.append(button(n, x, foot, w, ROW, "rocco.tip.%d" % n))
        x += w + 3
    c.append(button(22, PANEL_W - PAD - 70, 14, 70, 17, "rocco.tip.22"))
    return c


def gear_panel():
    """A la izquierda lo que tiene puesto (7 lugares); a la derecha lo que le podes poner de tu inventario."""
    global PANEL_H
    PANEL_H = GEAR_H
    c = []
    header(c, 23, 27)
    c.append(text("puesto", "rocco.ui.worn", PAD + 1, GRID_TOP - 11, 160, [1, 1, 0.33]))
    for i in range(7):
        c.append(button(i, PAD, GRID_TOP + i * (ROW + 2), 150, ROW))
    right = PAD + 158
    c.append(text("tuyo", "rocco.ui.yours", right + 1, GRID_TOP - 11, 180, [1, 1, 0.33]))
    w = (PANEL_W - PAD - right - 4) / 2
    for i in range(14):
        c.append(button(7 + i, right + (i % 2) * (w + 4), GRID_TOP + (i // 2) * (ROW + 2), w, ROW, scale=0.75))
    c.append(line("linea_abajo", GRID_TOP + 7 * (ROW + 2) + 2))
    c.append(button(21, PAD, GRID_TOP + 7 * (ROW + 2) + 8, 150, ROW))
    c.append(button(22, right, GRID_TOP + 7 * (ROW + 2) + 8, PANEL_W - PAD - right, ROW))
    # Lo que puede comer o tomar solo.
    low = GRID_TOP + 7 * (ROW + 2) + 8 + ROW + 5
    c.append(text("solo", "rocco.ui.uses", PAD + 1, low + 5, 88, [1, 1, 0.33]))
    w = (PANEL_W - 2 * PAD - 90 - 8) / 3
    for i in range(3):
        c.append(button(24 + i, PAD + 90 + i * (w + 4), low, w, ROW, "rocco.tip.use_%d" % i))
    return c


def screen(flag, controls, height):
    return {
        "type": "panel", "size": ["100%", "100%"], "bindings": shown_if([flag], True), "controls": [{
            "marco": {"type": "image", "texture": "textures/ui/rocco/panel", "size": ["96%", "94%"], "max_size": [PANEL_W, height], "layer": 2,
                      "controls": [
                          {"botones": {"type": "collection_panel", "collection_name": "form_buttons", "size": ["100%", "100%"],
                                       "layer": 2, "controls": controls}},
                          {"cerrar@common.light_close_button": {"$close_button_offset": [-3, 3], "layer": 12}},
                      ]}}],
    }


def state(texture):
    """Un boton: icono a la izquierda y el texto al lado (Java: MenuButton)."""
    return {
        "type": "image", "texture": "textures/ui/rocco/" + texture, "size": ["100%", "100%"], "layer": 4, "controls": [
            {"icono": {"type": "image", "size": ["100%y - 4px", "100% - 4px"], "anchor_from": "left_middle", "anchor_to": "left_middle",
                       "offset": [3, 0], "layer": 3, "keep_ratio": True, "bindings": [
                           {"binding_name": "#form_button_texture", "binding_name_override": "#texture", "binding_type": "collection",
                            "binding_collection_name": "form_buttons"},
                           {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system",
                            "binding_type": "collection", "binding_collection_name": "form_buttons"},
                           {"binding_type": "view", "source_property_name": "(not ((#texture = '') or (#texture = 'loading')))",
                            "target_property_name": "#visible"}]}},
            {"texto": {"type": "label", "text": "#form_button_text", "size": ["100% - 24px", "default"], "font_scale_factor": "$letra", "anchor_from": "left_middle",
                       "anchor_to": "left_middle", "offset": [21, 0], "layer": 3, "shadow": True, "color": [1, 1, 1],
                       "bindings": [{"binding_name": "#form_button_text", "binding_type": "collection",
                                     "binding_collection_name": "form_buttons"}]}},
        ]}


def server_form():
    tip = {
        "type": "image", "texture": "textures/ui/rocco/ayuda", "size": [170, "100%c + 8px"], "layer": 60, "visible": "$has_tip",
        "anchor_from": "$tip_from", "anchor_to": "$tip_to", "offset": "$tip_offset",
        "controls": [{"t": {"type": "label", "text": "$tip", "localize": True, "size": [162, "default"], "color": [1, 1, 1], "layer": 1}}]}
    hover = {"type": "panel", "size": ["100%", "100%"], "controls": [{"b@server_form.rocco_hover": {}}, {"ayuda@server_form.rocco_tip": {}}]}
    return {
        "namespace": "server_form",
        "main_screen_content": {
            "type": "panel", "size": ["100%", "100%"], "controls": [{
                "server_form_factory": {"type": "factory", "control_ids": {
                    "long_form": "@server_form.rocco_or_default", "custom_form": "@server_form.custom_form"}}}]},
        "rocco_or_default": {"type": "panel", "size": ["100%", "100%"], "controls": [
            {"comun@server_form.long_form": {"bindings": shown_if([MENU, GEAR], False)}},
            {"menu@server_form.rocco_menu": {}},
            {"equipo@server_form.rocco_gear": {}}]},
        "rocco_menu": screen(MENU, menu_panel(), MENU_H),
        "rocco_gear": screen(GEAR, gear_panel(), GEAR_H),
        "rocco_default": state("boton"), "rocco_hover": state("boton_sobre"), "rocco_pressed": state("boton_apretado"),
        "rocco_tip": tip, "rocco_hover_tip": hover,
        "rocco_button@common.button": {
            "$pressed_button_name": "button.form_button_click",
            "$letra|default": 1.0, "$tip|default": "", "$has_tip|default": False, "$tip_from|default": "bottom_middle", "$tip_to|default": "top_middle",
            "$tip_offset|default": [0, 2],
            "bindings": [
                {"binding_type": "collection_details", "binding_collection_name": "form_buttons"},
                {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"},
                {"binding_type": "view", "source_property_name": "(not (#form_button_text = ''))", "target_property_name": "#visible"}],
            "controls": [{"default@server_form.rocco_default": {}}, {"hover@server_form.rocco_hover_tip": {}},
                         {"pressed@server_form.rocco_pressed": {}}]},
    }


def _box(path, fill, light, dark, border, write_json):
    im = Image.new("RGBA", (16, 16), fill)
    d = ImageDraw.Draw(im)
    if light:
        d.line([(1, 1), (14, 1)], light)
        d.line([(1, 1), (1, 14)], light)
        d.line([(1, 14), (14, 14)], dark)
        d.line([(14, 1), (14, 14)], dark)
    d.rectangle([0, 0, 15, 15], outline=border)
    im.save(path + ".png")
    write_json(path + ".json", {"nineslice_size": 3, "base_size": [16, 16]})


# Dibujos propios para lo que el juego no tiene como icono de 16x16 de color: el escudo (Bedrock lo dibuja
# con un modelo) y el cuero (su icono es gris y lo tiñe al mostrarlo).
COLORS = {"#": (52, 33, 20, 255), "o": (146, 90, 52, 255), "l": (178, 116, 70, 255), "d": (110, 66, 38, 255),
          "s": (196, 202, 208, 255), "g": (136, 144, 152, 255), "v": (84, 150, 60, 255), "w": (244, 246, 248, 255), "y": (126, 210, 98, 255), "R": (140, 30, 30, 255), "r": (232, 84, 76, 255)}
ICONS = {
    "microfono": """
................
......####......
.....#wwgg#.....
.....#wgwg#.....
.....#wwgg#.....
.....#wgwg#.....
..s..#wwgg#..s..
..s..#wgwg#..s..
..s..#wwgg#..s..
...s..####..s...
....s......s....
.....ssssss.....
.......ss.......
.......ss.......
....ssssssss....
................""",
    "cerrar": """
................
................
..RR........RR..
..RrR......RrR..
...RrR....RrR...
....RrR..RrR....
.....RrRRrR.....
......RrrR......
......RrrR......
.....RrRRrR.....
....RrR..RrR....
...RrR....RrR...
..RrR......RrR..
..RR........RR..
................
................""",
    "parlante": """
................
................
......##....y...
.....#w#.....y..
....#ww#..y...y.
.####ww#...y..y.
.#wwwww#...y..y.
.#wwwww#...y..y.
.#wwwww#...y..y.
.#wwwww#...y..y.
.####ww#...y..y.
....#ww#..y...y.
.....#w#.....y..
......##....y...
................
................""",
    "voz": """
................
..########......
.#wwwwwwww#.....
#wwwwwwwwww#....
#ww#ww#ww#w#..y.
#wwwwwwwwww#.y.y
.#wwwwwwww#..y.y
..###ww###..y..y
....#w#.....y.y.
....##.....y..y.
...........y.y..
.......yy.y.....
................
................
................
................""",
    "escudo": """
................
..############..
..#ssssssssss#..
..#sllodlloog#..
..#sllodvloog#..
..#slovvvvoog#..
..#sllvssvoog#..
..#sllvsgvoog#..
..#slovvvvoog#..
..#sllodvloog#..
..#sllodlloog#..
...#sllodoog#...
...#sllodoog#...
....#sggggg#....
.....######.....
................""",
    "cuero_head": """
................
................
................
....########....
...#llllooo#....
..#lllloooood#..
..#lloooooood#..
..#looooooood#..
..#loo####ood#..
..#lo#....#od#..
..#lo#....#od#..
..####....####..
................
................
................
................""",
    "cuero_chest": """
................
..####....####..
.#llo##..##ood#.
.#lloo####oood#.
.#llooooooood##.
.#ll#looooo#d#..
.###.#looood###.
.....#looood#...
.....#looood#...
.....#looood#...
.....#dddddd#...
.....#looood#...
.....#looood#...
.....########...
................
................""",
    "cuero_legs": """
................
...##########...
...#ddddddddd#..
...#llooooood#..
...#llooooood#..
...#lloo#oood#..
...#llo#.#ood#..
...#llo#.#ood#..
...#llo#.#ood#..
...#llo#.#ood#..
...#llo#.#ood#..
...#llo#.#ood#..
...#ddd#.#ddd#..
...#####.#####..
................
................""",
    "cuero_feet": """
................
................
................
..####....####..
..#lo#....#lo#..
..#lo#....#lo#..
..#lo#....#lo#..
..#lo##...#lo##.
.##loo#..##loo#.
.#llood#.#llood#
.#ddddd#.#ddddd#
.#######.#######
................
................
................
................""",
}


def icon(art):
    im = Image.new("RGBA", (16, 16))
    for y, row in enumerate(art.strip("\n").split("\n")):
        for x, c in enumerate(row[:16]):
            if c in COLORS:
                im.putpixel((x, y), COLORS[c])
    return im


def write_all(rp, write_json):
    ui = os.path.join(rp, "textures", "ui", "rocco")
    os.makedirs(ui, exist_ok=True)
    _box(os.path.join(ui, "panel"), (16, 20, 24, 232), None, None, (74, 85, 96, 255), write_json)
    _box(os.path.join(ui, "ayuda"), (16, 0, 16, 240), (80, 0, 160, 255), (46, 0, 92, 255), (16, 0, 16, 255), write_json)
    _box(os.path.join(ui, "boton"), (92, 96, 102, 255), (140, 146, 154, 255), (58, 61, 66, 255), (0, 0, 0, 255), write_json)
    _box(os.path.join(ui, "boton_sobre"), (104, 122, 150, 255), (160, 180, 212, 255), (64, 78, 104, 255), (255, 255, 255, 255), write_json)
    _box(os.path.join(ui, "boton_apretado"), (66, 78, 98, 255), (46, 55, 72, 255), (110, 128, 160, 255), (255, 255, 255, 255), write_json)
    for name, art in ICONS.items():
        icon(art).save(os.path.join(ui, name + ".png"))
    Image.new("RGBA", (4, 4), (255, 255, 255, 255)).save(os.path.join(ui, "blanco.png"))
    # La barra de la amistad, con los colores de Java: un dibujo por cada 5 %.
    for step in range(BAR_STEPS + 1):
        im = Image.new("RGBA", (BAR_W, 6), (10, 12, 14, 255))
        d = ImageDraw.Draw(im)
        d.rectangle([1, 1, BAR_W - 2, 4], fill=(42, 47, 53, 255))
        full = round((BAR_W - 2) * step / BAR_STEPS)
        if full:
            d.rectangle([1, 1, full, 4], fill=(224, 176, 64, 255))
            d.line([(1, 1), (full, 1)], fill=(248, 214, 120, 255))
        im.save(os.path.join(ui, "barra_%d.png" % step))
    write_json(os.path.join(rp, "ui", "server_form.json"), server_form(), pretty=True)
