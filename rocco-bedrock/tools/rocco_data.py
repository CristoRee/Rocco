# Listas compartidas entre el conversor y el generador del cliente. Copian el orden del mod de
# Java (RoccoExpression, RoccoModel) porque el script de Bedrock usa los mismos numeros.

# El orden de RoccoExpression: la propiedad rocco:face guarda este indice.
FACES = [
    "happy", "bored", "serious", "scared", "sad", "angry", "smug", "psycho", "dizzy",
    "hurt_light", "hurt", "sleep", "bliss", "focus", "windy", "mewing", "yawn", "think",
    "cheer", "hum", "sing", "wow", "refresh",
]
# Caras con los ojos cerrados: ahi no parpadea.
EYES_CLOSED = {"sleep", "bliss", "focus", "windy", "mewing", "yawn", "cheer", "hum", "sing", "refresh"}

LOCATORS = [
    "fx_head", "fx_mate", "fx_spout", "fx_magic_right", "fx_magic_left", "fx_wing_right", "fx_wing_left",
    "fx_tear_right", "fx_tear_left", "fx_snorkel", "fx_ring", "fx_boat", "fx_paddle_right", "fx_paddle_left",
    "fx_garden", "fx_cola", "fx_mic", "fx_belly", "fx_body", "fx_grave", "fx_soil", "item_right", "fx_held",
    "fx_backpack", "fx_coals", "fx_grill_smoke", "fx_meat", "fx_oil", "fx_fire", "fx_table",
]

# Las de Java que se quedan quietas en el ultimo cuadro. En Bedrock TODAS las que no son bucle
# se quedan asi: el script sabe cuanto dura cada una y pide la siguiente a tiempo, y sin esto
# Rocco volveria un instante a la pose de fabrica entre una y otra.
HOLD_LAST = set()

# Sonidos de Java que en Bedrock no van (la voz y la musica llegan por internet en Java).
SKIP_SOUNDS = {"voice", "music", "dance_music"}

# Particulas de Minecraft que usan las animaciones: las hace particle_gen.VANILLA.
VANILLA_PARTICLES = {
    "minecraft:splash": "mc_splash",
    "minecraft:bubble": "mc_bubble",
    "minecraft:portal": "mc_portal",
}


def particle_key(effect):
    if effect in VANILLA_PARTICLES:
        return VANILLA_PARTICLES[effect]
    return effect.split(":", 1)[1]


# Las que el script lanza por su cuenta (regalos, eructo, aparecer la mesa del truco...).
SCRIPT_PARTICLES = ["magic_burst_one", "refresh_sparkle_one", "mate_steam_one", "burp_puff", "magic_burst", "heart_pop", "friend_glow", "seed_pop", "dirt_clod", "mate_steam",
                    "refresh_sparkle", "burp_wind", "burp_leaf", "leaf_burst", "confetti"]

# Las cartas en cartas.png: columnas = 1..7, 10, 11, 12; filas = espadas, bastos, oros, copas.
CARD_SIZE = (40, 60)
CARD_SUITS = ["espada", "basto", "oro", "copa"]
CARD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12]
CARD_BACK = (0, 240)
