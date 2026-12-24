# Cambios

## 1.6.1

### Nuevo
- **Voz y micrófono con proveedor propio:** además de Fish Audio y Deepgram, en la configuración de Voz y de Micrófono está "Proveedor propio", para cualquier servicio compatible con la API de OpenAI. Voz: OpenAI, o uno gratis en tu PC como Kokoro. Micrófono: Groq (Whisper, con capa gratis), OpenAI o un Whisper en tu PC. Se completa la dirección, la clave, el modelo y (en la voz) el nombre de la voz. Con voz propia no hay emociones en la voz ni voces de imitación.
- **Micrófono y voz en servidores, con tu propia clave:** en un servidor que no tiene configurado el micrófono o la voz de Rocco, cada jugador puede usar su clave en **Mods > Rocco > Config > Mis claves** (Deepgram para el micrófono, Fish Audio para la voz). Tu PC pasa tu voz a texto y al servidor le llega solo el texto; la voz de Rocco se genera en tu PC con tu clave. Las claves nunca salen de tu PC. Si el servidor las tiene, todo sigue como antes. El dueño lo puede apagar con `stt.allowClientTranscription` y `voice.allowClientVoice` en `config/rocco-common.toml`.
- **El aviso correcto cuando no se puede usar el micrófono:** en tu mundo te manda a la config del Micrófono; en un servidor te dice que pongas tu clave en Mis claves o se lo pidas al dueño, o que ahí está desactivado. Como mucho uno cada 20 segundos, en tu idioma, y sin grabar nada. En un servidor, la pantalla de config muestra de dónde sale el micrófono y la voz ("lo da el servidor" o "con tu clave").

### Cambiado
- **Pelea con los creepers:** ahora los ataca de fábrica, y los creepers lo ignoran: si les pega no se dan vuelta a perseguirlo y nunca explotan por él. Con vos, como siempre en Minecraft.
- **Cuando la voz falla, se entiende por qué:** si Fish Audio rechaza la clave, se queda sin crédito o sin conexión, Rocco lo avisa en amarillo con qué hacer (antes era una línea gris que pasaba de largo y se quedaba mudo sin explicación). Avisa una sola vez por problema, para no llenar el chat, y `/rocco ia` ahora muestra también la voz y el micrófono, con su último error.
- **La Roco Cola en su rato libre:** cada tanto (el 3 % de las veces que elige algo para hacer solo, con 10 minutos como mínimo entre una y otra) se toma una Roco Cola.
- **"Conseguime pan" sin cantidad** hace una tanda de comida (un pan, 3 de trigo) en vez de 16. Los materiales como madera o piedra siguen siendo 16.
- **Cuando le falta algo y no le pediste una cantidad,** dice qué le falta ("me falta trigo") en vez de un número exacto. Si le pediste una cantidad, sigue diciendo los números.
- **Los sonidos del mate** (cebar, los sorbos, la bombilla y el "aaah") se escuchan más fuerte.
- **Contesta mucho más rápido cuando la IA se traba:** si el modelo está saturado o tarda más de 10 segundos, prueba enseguida otro modelo rápido de la misma IA (primero el que trae Rocco de fábrica) y sigue con ese un rato, en vez de insistir con el lento. Contesta igual la IA, pero en segundos y no en un minuto. Un modelo retirado se reemplaza por el rápido de fábrica, y con más de una IA configurada le pregunta también a la siguiente a los 3,5 segundos. Además, la conexión con la IA, la voz y el micrófono se reutiliza entre pedidos.

### Arreglado
- **No cargaba con Forge 1.20.1 más viejos** (`NoSuchMethodException: RoccoMod.<init>()`, por ejemplo con Forge 47.2.18). Ahora anda desde **Forge 47.1.0** (lo mínimo que pide también GeckoLib), y si tu Forge es más viejo, Forge lo avisa claro.
- **El regalo al volver** a veces no llegaba: si el juego se cerraba de golpe (desde el launcher, un cuelgue, apagar la PC) no quedaba anotado cuándo te fuiste. Ahora se anota también mientras jugás.
- **Un barquito en miniatura flotando quieto** durante las tortas fritas (también en el asado, el truco y la botella rota) cuando Rocco caminaba.
- **Mensajes que no eran órdenes se tomaban como órdenes** y se contestaban con frases predeterminadas en vez de la IA. "Conseguí pan para nosotros" se entendía como "conseguí pan" y respondía "Me faltan 48 de trigo para hacer pan". Ahora lo que le contás ("yo...", "recién...", "te traje...", "para nosotros") y los verbos en -ir que se escriben igual como orden o como pasado ("conseguí", "abrí", "subí") los contesta la IA, si hay una.
- **1.21.1:** no se veía la vida de Rocco sobre su cabeza, ni la boya de su caña de pescar (las dos se dibujaban mirando para atrás).
- **Uno de los corazones sobre su cabeza** podía no dibujarse.
- **26.3: después de aplaudir, saludar, comer o cualquier gesto, Rocco quedaba congelado** en una pose fija (sin caminar ni animarse) y no se veían el asado, las tortas fritas ni lo que hiciera después, hasta el próximo gesto. Ahora cada gesto termina y vuelve a lo suyo.
- **En el truco, al tomar el mate** ya no te tapan la mesa las partículas rosas de la regeneración (la regeneración sigue igual).
- **En los menús, el Rocco chiquito** ya no muestra su nombre ni sus corazones encima.
- **Si ya tenía un enemigo marcado mientras hacía otra cosa** (por ejemplo, tomando mate), a veces no lo dejaba para ir a pelear.
- **Si le pedías mate con monstruos cerca** te decía "Dejame llegar a tierra firme". Ahora te dice que primero hay que sacar a los bichos.
- **El termo en la mano:** cuando ceba o toma mate, el termo le quedaba un poco atrás, atravesándole el brazo. Ahora lo agarra de la manija, adelante.
- **"Parate"** (y "ponete de pie") ahora lo levanta cuando está sentado o dormido; antes solo entendía "levantate". Con IA también lo hace al toque, sin preguntarle.
- **"Dejemos el truco"** (o "terminemos", "cortemos", "basta de truco") deja la partida. Antes lo tomaba como "jugar al truco" y, como ya estaban jugando, no hacía nada; la única forma de dejarla era levantarse de la silla.
- **A caballo** se lo ve: iba sentado tan abajo que de costado y de frente lo tapaban el cuello del caballo y tu cuerpo. Ahora va un poco más alto y adelante, sobre la cruz. Al que lo monta en primera persona se le dibuja más abajo, para que le asome la cabeza sin taparle el camino, y en el salto se abraza al cuello en vez de echarse encima tuyo.
- **Las tortas fritas:** la masa se achica de a poco, cada vez que Rocco agarra un pedazo, y se termina con el último. Antes no cambiaba (con 6 de trigo o más quedaba siempre grande). Con poco trigo arranca más chica.
- **Respuestas de la IA cortadas a mitad de frase** ("Hola, Yen"): si el modelo se quedaba sin lugar para contestar (los que razonan, como los Gemini 3, gastan parte pensando), Rocco decía lo que alcanzó a escribir. Ahora le vuelve a preguntar con más lugar y dice la respuesta entera; si igual no alcanza, dice solo las frases completas.
- **"Cociná la carne en el horno"** iba al asado. Ahora usa el horno, como le pediste.
- **Cuando terminaba de cuidar la casa** y no le quedaba nada por guardar, decía que no había cofre. Ya no.
- **Las mochilas parpadeaban:** las texturas de la mochila (sobre todo la negra) cambiaban de un cuadro a otro, porque varias caras quedaban en el mismo lugar. Ahora siempre se ve la misma. Tampoco aparece más la rayita clara que titilaba entre la cabeza y el cuerpo.
- **26.3: en el truco no se podía tocar nada** (las cartas ni los botones), y tampoco el panel de apariencia del equipo: el juego cambió el número del clic izquierdo.
- **26.3: algunas sillas del truco aparecían de espaldas o de costado** (y Rocco parecía atravesar la suya). Ahora todas miran a la mesa.
- **26.3: la boca titilaba** después de que Rocco hablaba.

## 1.6.0

### Nuevo
- **Truco con Rocco:** "¿jugamos un truco?" y se abre el menú de la partida: uruguayo (con muestra) o argentino, a 15 o a 30, con o sin flor, Rocco tranqui, normal o pícaro, mate entre manos o nunca, y equipos por orden de llegada o mezclados. Los que estén a 12 bloques o menos se suman con un botón en el chat durante 30 segundos, hasta 7 jugadores. Rocco saca de la cabeza una mesa y una silla para cada uno, se sientan todos y reparte. Se juega 1 contra 1, de a tres (el mano solo contra los otros dos, con 4 cartas y un descarte), 2 contra 2, 3 contra 3 y 4 contra 4; con 4 o 6 jugadores Rocco arbitra y ceba. Hay truco, retruco, vale cuatro, envido, real envido, falta envido, flor, contraflor, irse al mazo, y Rocco tiene su forma de jugar (a veces miente, y en equipo le hace señas a su compañero). Ceba mate entre mano y mano. La pantalla de la mesa muestra tus cartas, lo que podés cantar, el tanteador con fósforos y los nombres de cada equipo, y la muestra; con **R** la cerrás para mirar alrededor y la volvés a abrir. Para levantarte en medio de la partida, agachate y confirmá en el chat.
- **Asado:** "hacé un asado" y saca su parrilla de tapa roja, se pone el delantal y asa de a una la carne cruda que tenga (vaca, cerdo y oveja), igual de rápido que un ahumador y con 16 piezas por carbón. Salen asado de tira, bondiola a la parrilla y costillitas de cordero, que van a su inventario; clic derecho a la parrilla y te pasa una. "Pará de cocinar" lo termina tranquilo.
- **Tortas fritas:** "haceme tortas fritas" y, con trigo (el suyo o el que tengas en la mano), arma la olla y la mesa, amasa, fríe y toma mate. Un trigo, una torta frita; clic derecho al pote y te da una.
- **Botella vacía de Roco Cola:** se tira y se rompe donde pega (medio corazón). Agachado, con clic derecho al piso, se rompe en tu mano y te queda la **botella rota**: un arma corta de 3 de daño que dura 40 golpes.
- **Rocco y la botella rota:** si va a pelear sin arma, a veces saca una Roco Cola vacía de la cabeza, la revienta contra el piso y pelea con el pico roto hasta que se le hace pedazos, tirando alguna frase de barrio ("Ahora vas a ver, gato", "Te regalaste, amigo"). Se ajusta en **Config > Vida y rutina > Pelea**.
- **Comidas nuevas:** torta frita, asado de tira, bondiola a la parrilla y costillitas de cordero.

### Cambiado
- **Mochilas nuevas:** las 6 están rediseñadas y ahora se ven en 3D en la mano, en el piso y en los marcos.
- **Menú de Rocco reordenado:** tres columnas, **Con vos** (seguir, venir, lobo, lugares y callarse), **Tareas** (inventario, equipo, guardar, ordenar y cuidar la casa) y **Planes** (mate, truco, asado, tortas fritas y Roco Cola). Si está sentado o dormido, el primer botón lo levanta. Sentarse, dormir y bailar se le piden por chat.
- **Quitar mochila** ahora está abajo de todo en el panel de apariencia de la mochila, en **Equipo**.
- **La guía** aparece en cada mundo nuevo, la primera vez que a cada jugador le nace un Rocco.
- **Rocco contesta más rápido:** lo que se le manda a la IA es un tercio más corto, sin perder nada de su forma de ser ni de lo que sabe hacer. Con Groq gratis ya entra en el cupo (antes Groq lo rechazaba siempre y Rocco quedaba esperando a otra IA), y si el cupo del minuto se llena espera unos segundos en vez de cambiar de IA. Con más de una IA configurada, si la primera tarda más de 5 segundos le pregunta también a la siguiente y usa la respuesta que llegue antes.
- **Sus caras cambian solas:** después de hablar mantiene la cara de lo que dijo unos 30 segundos y vuelve a estar contento (si estaba enojado, pasa antes por serio). Tranquilo, pone su carita tierna cada tanto, y el aburrimiento le viene de a ratos. Si le pegás, llora un rato, después se enoja, se pone serio y se le pasa; si en el medio dice algo, lo dice con una cara que va con eso (seria si la frase es alegre) y ya no vuelve a llorar.
- **Elegir el modelo de la IA desde el menú:** al lado de cada "Modelo" (Gemini, Groq, OpenRouter, Ollama y Fish Audio) hay un botón con los modelos gratis que andan, con una nota de qué es cada uno, y otro que trae los que ofrece hoy tu cuenta. Gemini viene con gemma-4-26b-a4b-it (gratis, rápido y con mucho cupo) y va primero en el orden.
- **Charla más natural:** a un mensaje corto ("ey", "dale", "jaja") contesta corto, sin discursos; las preguntas que piden explicación siguen con respuesta completa. Comenta por su cuenta un poco más seguido (cada 2 a 4 minutos de silencio).
- "Quiero comer pan, ¿vos querés?" y parecidos ya no los toma como una orden: le contesta la IA. "Matá unas ovejas" busca también cerca tuyo y al que estás mirando.
- **Voz con Fish Audio:** el modelo por defecto ahora es el gratis (s2.1-pro-free). Si el modelo elegido no tiene crédito de API (que es aparte del plan de la app), Rocco pasa solo al gratis y avisa, en vez de quedarse sin voz. Las emociones de la voz andan también con los modelos s2.
- **Lo que Rocco tiene en la mano** (herramientas, comida, lo que pesca o te da) lo agarra como un jugador y del tamaño de su patita. Antes el pico asomaba por detrás de su cabeza y el pan se veía gigante.
- **Botella vacía:** al terminar la Roco Cola hay que esperar un segundo para poder tirarla, así no sale volando sola.
- Sonidos nuevos y animaciones ajustadas.

### Arreglado
- La cabeza o el cuerpo de Rocco ya no dan una vuelta al cortarse una animación (un baile, una pelea).
- Si lo que Rocco estaba atacando desaparecía justo en medio de un golpe, se quedaba en guardia para siempre. Ahora baja la guardia como siempre.
- Después de darte un regalo sorpresa (como el "aire puro del bosque"), Rocco vuelve a agarrar su arma o su botella rota en vez de quedarse con el frasco en la mano.
- Varios objetos de las escenas (el mate, el termo, el barquito) ya no titilan.

## 1.5.0

### Nuevo
- **Abrir la mochila en la mano:** clic derecho con la mochila en la mano y guardás o sacás cosas. Tiene los mismos lugares que le suma a Rocco, y si te morís se te cae con lo que lleva. Si se destruye en el piso, lo de adentro queda ahí.
- **Apariencia de la mochila:** en **Equipo**, un botón nuevo deja elegir cómo se ve la mochila en Rocco. Es solo apariencia: la capacidad sigue siendo la de la real y al sacársela te da la real. Queda guardada hasta que la cambies o la anules. Cada apariencia se desbloquea la primera vez que Rocco se pone esa mochila en ese mundo, y lo ganado queda aunque se la saque o se muera.
- **Cancioncitas para bailar:** cuando le pedís que baile, por chat o desde el menú, suena una de 3 melodías al azar, al ritmo del baile. No suenan si baila por un tocadiscos o con su música puesta. Se apagan en **Configuración > Música**.
- **Guía rápida:** la primera vez que nace tu Rocco aparece una guía de 7 páginas con lo más importante, con Rocco moviéndose al lado. Se vuelve a ver con `/rocco tutorial`, con el botón **?** de su menú o con una tecla en **Controles > Rocco**.
- **Mochilas:** 6 mochilas que Rocco lleva puestas y le agrandan el inventario. Arranca con 3 filas (27 lugares) y la mochila N le suma N filas: 36, 54, 81, 117, 162 y 216 lugares, en páginas de hasta 6x9 con botones arriba para pasar de una a otra. Clic derecho con la mochila para ponérsela, "Quitar mochila" en su menú para sacársela. Lo que va en esos lugares viaja adentro de la mochila, y mejorarla en la mesa de crafteo lo conserva. Cada una se ve en su espalda.
- **Regalos de Rocco:** la **Semillita**, cuando se hacen amigos (con ella se fabrica la primera mochila), y la **Flor de la Amistad**, dos días de juego juntos después de matar al Ender Dragon, al Wither y al Warden (con ella se fabrica la última). Con su animación y sus frases.
- **A caballo:** si vas en caballo, burro o mula ensillados, se sube adelante tuyo, con animaciones para quieto, al paso, al galope, saltando, subir y bajar. Cuando el caballo salta y se para de manos, Rocco acompaña el movimiento del lomo en vez de quedar atravesado.
- **En tu lobo:** agachado + clic derecho con la mano vacía a tu lobo le das permiso, y se sube si te alejás o si se lo pedís.
- **Roco Cola para vos:** "dame una Roco Cola" y te da una, como máximo una cada 5 minutos. Refresca y a los 2,5 segundos sale un eructo gigante con viento y hojas que empuja a los mobs de adelante. Rocco reacciona.
- **Cuidar la casa:** "quedate cuidando la casa" (o el botón **Cuidar la casa** de su menú) y se queda ahí mientras explorás, dando una vuelta cada medio minuto: cosecha y replanta, esquila las ovejas (si no tiene tijeras se las hace con 2 de hierro), les da de comer a los animales de a pares para que tengan crías hasta 16 por especie, saca de a poco los adultos que sobran (avisa la primera vez), junta lo que dejan (lana, huevos, plumas, carne, cuero) y guarda todo en los cofres. Nunca toca animales con nombre, atados, montados o domesticados. La zona de la casa queda cargada aunque estés lejos, así la huerta crece y los animales se mueven; si lo atacan se defiende y sigue, y cuando volvés te cuenta qué hizo. También "cuidá los animales" solo, "esquilá las ovejas" y "dales de comer a los animales". Se ajusta en **Config > Trabajo > Cuidar la casa**.
- **Te dice dónde guardó las cosas:** "¿dónde guardaste?" y te contesta en qué cofre (el de la cosecha, el de un lugar que recuerda o a cuántos bloques y para qué lado), con IA o sin ella.
- **Música desde links:** pasale un link a Rocco ("poné esto: https://...") y la pone. Suena desde él y lo sigue a donde vaya, y mientras tanto canta con su micrófono y a veces baila, al ritmo de la canción: mide el ritmo mientras suena. Las lentas las canta suave, y el rap y el trap con actitud. Andan archivos de audio (MP3, OGG, M4A, FLAC, WAV), y radios por internet (YouTube, Spotify, Twitch, Bandcamp y otras apps no dejan sacar el audio). En multijugador todos escuchan lo mismo al mismo tiempo, y el que llega tarde entra en el punto justo. Por chat: "pausá", "seguí", "pará la música", "subí/bajá el volumen". El volumen es el de Discos, y la música baja un poco mientras Rocco habla.
- **Dos bailes nuevos en bucle** ("fiesta" y "meneíto", de 8 segundos cada vuelta): los hace cuando le pedís que baile y cuando suena un disco en un tocadiscos cerca, al que se acerca a bailar hasta que el disco se termina.
- **Snorkel nuevo,** más tierno: antiparras redondeadas color agua y un tubito naranja.
- **Armaduras en Rocco:** casco, pechera, pantalones y botas de cualquier material, cada uno con sus adornos tiernos: coronita con gemas (oro), cuerno de unicornio de cristal (diamante), orejitas, colita y botitas de gato (netherite), pluma roja de caballero (hierro), moño rosa (cota de malla), margarita (cuero, que se tiñe) y escamas con una estrellita de mar (tortuga). Acompañan cada animación (la tapa, tragar, volar, el barquito), brillan si están encantadas y las gemas brillan un poco a oscuras. Protegen como al jugador y se gastan igual.
- **Armas 3D:** espada y hacha de madera, piedra, hierro, oro, diamante y netherite, más tridente, arco (con la cuerda que se tensa y la flecha encajada), ballesta y escudo, todas con su propio modelo y una hojita colgando del pomo. Las armas de otros mods se ven como el ítem de siempre.
- **Menú de equipo:** desde el menú de Rocco (agachado + clic derecho), el botón **Equipo** abre sus lugares de armadura, arma y escudo, con tu inventario abajo para arrastrar las cosas. Por chat: "ponete la armadura" (se equipa lo mejor que tenga) y "sacate la armadura". Al estrenar algo se mira, se da palmaditas y posa.
- **Pelea:** te defiende de lo que te ataca, ataca lo que vos atacás y se defiende. En el menú elegís a quién puede atacar: mobs hostiles, pacíficos o jugadores (a vos nunca). A piñas, con espada (tajo), hacha (hachazo con salto), tridente (estocada), arco y ballesta (con las flechas de su inventario, se pone a buena distancia) y se cubre con el escudo. Lo que mata suelta experiencia como si lo hubieras matado vos. También pelea cuando se lo pedís: "atacá a ese zombie", "matalo" o "tirale flechas" (va contra el que nombrás, el que estás mirando o el monstruo más cercano).
- **Vida nueva:** 10 corazones. Se cura solo medio corazón cada 1,5 segundos (a oscuras, la mitad de rápido), y espera 5 segundos después de cada golpe para no curarse en medio de una pelea. Mientras no tiene la vida llena, sus corazones (verdes, de hoja) se ven sobre su cabeza.
- **Come y toma pociones:** la comida le da saciedad, como al jugador: mientras le dura se cura al doble de rápido, más o menos según lo que comió (un bife rinde mucho, una manzana poco). En el menú de **Equipo** elegís si puede comer solo cuando le falta vida, tomar pociones (curación si le falta mucha vida, también peleando; regeneración si está tranquilo y resistencia al fuego si se quema) y comerse manzanas doradas en apuros (la encantada solo si no le queda otra). Lo que le pidas por chat ("comé algo", "tomate la de curación", "comete la manzana dorada") lo hace igual. Tiene animaciones propias para comer (tres mordiscos, con los sonidos y las migas del juego, y un eructito) y para tomar una poción (se la toma y le queda el frasco vacío), y otras con cara de asco si es algo feo (carne podrida, ojo de araña, una poción mala). La comida y la poción se ven derechas y del tamaño de su patita. También le podés dar de comer en la mano: clic derecho con la comida o la poción.
- **Si se muere, vuelve:** hace su animación de caída, suelta lo que lleva y se lo lleva la tierra. A los 15 segundos reaparece **enterradito** a un par de bloques tuyo (si moriste vos también, cuando reaparezcas), con una crucecita de "R.I.P." y el montículo moviéndose. Clic derecho y sale disparado, se sacude la tierra y saluda. Si no lo desenterrás, a los 5 minutos su tumba se muda a tu punto de reaparición, y si lo cambiás, la tumba lo sigue. Se puede elegir que muera para siempre o que sea inmortal.
- **Traer a Rocco, siempre:** un botón **Traer a Rocco** en **Mods > Rocco > Config** y una tecla en **Controles > Rocco** (sin asignar de fábrica) lo traen al lado tuyo esté donde esté, como `/rocco llamar`: si está atado lo desata, y si está enterrado su tumba aparece al lado tuyo.
- **El poder del cofre de ender:** si le das un cofre de ender (o lo ponés cerca para que se lo coma), lo absorbe, siente algo raro en la panza y desde ahí no pierde sus cosas al morir. Si ya lo tiene, te lo dice.
- **Roco Cola:** su gaseosa favorita. Se la toma si se la pedís ("tomate una coca": te corrige, es Roco Cola) y muy de vez en cuando por su cuenta: saca la botella, la destapa, toma tres tragos cada vez más largos y termina con un "¡aaah!" y un hipito. Con sonidos nuevos para cada trago y cada "¡aaah!".
- **Nacimiento nuevo:** plantado se le ve la carita dormida asomando de la tierra; al despertar bosteza, mira para los costados, hace fuerza, sale de un salto, se sacude y saluda.
- **Caras nuevas:** asombro, cantando y el "¡qué fresco!" de la Roco Cola. La IA puede usar la de asombro.

### Cambiado
- **Solo música de links directos:** Rocco abre archivos de audio y radios. Se sacaron Twitch y Bandcamp: para abrirlos había que entrar por caminos internos de esos sitios, y un mod publicado tiene que usar medios claros. El jar ya ni trae el código que saca audio de sitios.
- **Links de otros jugadores:** tu juego no abre un link de otro que apunte a tu computadora o a tu red local.
- **Bienvenida nueva:** una sola pantalla, sin barra para bajar, con lo esencial: la clave de IA, la voz y la personalidad. El micrófono pasó a **Más opciones**, con su botón de prueba.
- Si Rocco se muere para siempre (`/kill`, el vacío o el modo sin tumba), su mochila vuelve a su dueño si está conectado.
- **Roco Cola nueva:** ahora es igual a la botella de Rocco, en 3D, con su etiqueta. Tiene 2 tragos (llena, a la mitad y vacía) y cada trago refresca y trae su eructo. En el inventario se ve su ícono; en la mano, en el piso y en un marco, la botella.
- **Voz:** el mod no trae frases grabadas. Sin clave de Fish Audio, Rocco habla por escrito. En un servidor, la clave y la voz son las del que lo hospeda.
- **El inventario arranca con 27 lugares** (antes 36): ahora crece con las mochilas. Un Rocco con más cosas deja a sus pies lo que ya no le entra.
- **"Cuidar la huerta" del menú ahora es "Cuidar la casa"** (huerta y animales). La huerta sola se sigue pidiendo por chat.
- **La caja de Rocco ya no le sobra medio bloque:** ahora mide un bloque de alto (antes 1,3), así encaja con el modelo y pasa por huecos de un bloque. Enterrado, la caja es chiquita y a ras del montículo.
- **Atado no se teletransporta:** con una rienda atada a un poste no aparece solo al lado tuyo ni vuela, nada o rema con vos. Para traerlo igual, `/rocco llamar` lo desata y lo trae. Se puede apagar en **Config > Movimiento > Teletransporte**.
- **Pega más fuerte a piñas:** sin arma pega 2 (antes 1, como el jugador) y ya no espera de más entre golpe y golpe: un zombie le dura unos 7 segundos a piñas, y con espada mucho menos.
- **Ya no es inmortal por defecto:** con la tumba, morirse ya no es perderlo. Las configs que tenían el valor viejo se actualizan solas.
- **Tres idiomas:** la guía, el menú de Rocco, la configuración y sus ayudas están en español, inglés y portugués. El español regional (Argentina, Uruguay, Chile, México, etc.) ya no cae en inglés.
- **Órdenes solo del dueño:** opción nueva (**Config > Rocco > Órdenes solo del dueño**) para que en multijugador solo su dueño le dé órdenes y abra su menú.

### Arreglado
- **Guardar el equipo:** "guardá las herramientas y la armadura" no guardaba nada, porque creía que todo lo que llevaba lo tenía puesto. Ahora entiende herramientas, armas, armadura, escudos y equipo, también juntos ("el escudo y el arco"), y solo se queda con lo que de verdad tiene puesto. Con "guardá todo" se queda además con su mejor herramienta de cada tipo para trabajar.
- **Buscar en los cofres de toda la casa:** si había un cofre cerca sin lo pedido, no miraba más lejos, y solo buscaba 6 bloques para arriba o para abajo. Ahora busca hasta 32 bloques (64 para traer algo), en pisos y sótanos.
- **Escaleras:** al subir un escalón se le borraba el camino y abandonaba el encargo al pie de la escalera.
- **Animales que se mueven:** iba a donde estaba la oveja al elegirla; si se había corrido, no la esquilaba. Ahora la sigue.
- **Desde lejos:** lo que te dice mientras hace un encargo lejos ("no llego", "listo") te llega aunque estés a más de 24 bloques.
- **Talar:** decía que había plantado otro árbol aunque no tuviera un arbolito. Ahora siempre planta uno donde estaba (con el suyo o con el poder de la Madre Naturaleza), y cuatro juntos si era un roble oscuro.
- **Radios:** ahora suenan las de AAC/AAC+ (muy comunes en Uruguay, Argentina y México), las listas HLS (.m3u8) de radios argentinas y las listas .m3u comunes. Si le pasás la página de la radio en vez del link del audio, te lo explica.
- **Música desde links:** los sitios que piden que el programa se identifique (como Wikimedia) ya abren, y un servidor lento o con un error pasajero ya no falla de una.
- **Roco Cola:** si todavía se está enfriando, Rocco ya no dice "saliendo!" antes de avisarte que tenés que esperar.
- **Salir del agua:** con el patito no podía subir a la orilla: se quedaba empujando y terminaba teletransportándose, o flotando para siempre si te quedabas al lado o tenía un encargo en tierra. Ahora nada hasta el borde, se trepa de un saltito (hasta una orilla un bloque más alta que el agua) y recién arriba se sacude. Si la orilla es una pared más alta, sigue apareciendo a tu lado.
- **Cascadas:** con el patito subía flotando hasta arriba de la caída. Ahora baja con el agua y sale caminando de abajo.
- **Las órdenes por chat se ejecutaban fuera del hilo del servidor:** al pedirle algo por chat, Rocco podía decir que no veía ningún cofre con el cofre al lado, y podían aparecer errores al azar. Ahora guarda, trae y trabaja igual por chat que desde el menú, y su respuesta sale después de tu mensaje.
- **Multijugador:** tu Rocco te escucha aunque el de otro jugador esté más cerca.
- **El menú y la configuración salían en inglés con el juego en español:** ahora se ven en español en todas sus variantes.
- Con azada en la tapa, "plantá" ara primero en vez de pedirte una azada. "Parar" solo también lo frena.
- Rocco ya sabe lo que acaba lo que acaba de hacer: lleva un registro de sus últimos actos (guardó, trajo, se frenó) que la IA ve, así no dice que no lo hizo.
- Ya no se cuela en el chat la línea interna `#recordar`.
- Cierra también las puertas de valla que ya estaban abiertas, y solo después de haber pasado.
- Su expresión acompaña a cada frase mientras la dice (por ejemplo mewing al imitar), aunque llegue otro pedido después.
- Optimización de la animación de huesos (índice en caché) y de la casa y los consumibles, sin perder nada.
- **No abría las puertas de valla:** ahora las abre cuando quiere pasar y las cierra al pasar. Paseando solo no las abre, para no soltarte los animales.
- **Trampillas:** cierra la que le corta el paso o la que es un agujero en el piso, abre la que le queda a la altura de la cabeza, y al pasar las deja como estaban. Las puertas y trampillas de hierro ya no las toca (son con redstone).
- **El contorno del mewing se partía al hablar:** ahora es una parte fija de la cara.
- **No se le podía pegar:** la opción "Tus golpes lo lastiman" venía apagada, y así tus golpes no le hacían nada (ni la animación). Ahora viene prendida y las configs que la tenían apagada se actualizan solas; si alguien la quiere apagar, se respeta.
- **Guardaba todo sin que se lo pidieras:** si le preguntabas algo mientras todavía pensaba la respuesta anterior, la pregunta se leía como una orden: "¿dónde guardaste?" lo ponía a guardar todo en los cofres (y la respuesta que estaba esperando se perdía). Ahora una pregunta, o algo en pasado ("¿guardaste?", "¿cosechaste?"), nunca es una orden, y la IA sabe que no tiene que hacer nada por su cuenta.
- **Se ponía a tomar mate en vez de contestarte:** si le hablabas, a los dos segundos podía arrancar un mate o un baile por su cuenta y parecía que se olvidaba de responder. Ahora, mientras piensa la respuesta y un rato después de que le hablaste, no arranca nada solo.
- **No podía craftear herramientas:** picos, hachas, palas, azadas, espadas y tijeras salían como "eso no se craftea", porque el juego les pone una marca de desgaste en cero que el mod confundía con un ítem especial.
- **"Bajá el volumen" lo subía.**
- **Al cruzar un portal o reaparecer se llevaba a Rocco aunque le hubieras dicho que te espere.** Ahora solo viene si te venía siguiendo (o si lo llamás).
- **No movía la boca al hablar (y muchas animaciones se veían raras):** al preparar las animaciones para el juego, los fotogramas que caían en segundos justos (1, 2, 3...) quedaban adelante de los demás, y GeckoLib los lee en ese orden. En la de hablar, eso dejaba la boca cerrada todo el tiempo; en otras 69 animaciones (el idle, el mate, la pelea, la Roco Cola...) los movimientos salían cortados. Ahora quedan en orden y una prueba lo revisa. Además, la boca se mueve mientras suena el audio de su voz, no solo un rato estimado por el largo del texto.
- **Decía que no tenía brazos:** una frase de los regalos decía "no tengo brazos para cruzar". Ya no, y la IA sabe que tiene bracitos, patitas, boca y todo lo demás, y que no tiene que bromear con que le falta algo.
- **No atacaba ni te defendía:** había tres cosas. Un Rocco que nació antes de tener dueño (por ejemplo, de un mundo viejo) no tenía a quién defender: ahora el primero que le habla o lo toca pasa a ser su dueño. Sentado, tomando mate o bailando no reaccionaba: ahora deja eso y salta. Y ahora te defiende antes de que te peguen: va contra el monstruo que te tiene de objetivo.
- **Quieto, después del mate te seguía:** si le decías "quedate quieto", la IA a veces lo tomaba como "pará" (dejar lo que hacía) en vez de "esperá", así que seguía en modo seguirte y al terminar un mate se iba con vos. Ahora, si la orden es clara, manda lo que pediste.
- **La "boca de monstruo" se veía abierta:** al separar las caras que se pisaban, la mandíbula y la cabeza quedaron con una rendija en los costados. Ahora solo se separan las caras de arriba que parpadeaban, y la cara queda cerrada como en el modelo.
- **Imitando voces no ponía la cara:** ahora imita con la cara de "mewing".
- **No imitaba las voces:** pedirle que imite a alguien (Vegeta, Messi...) cambiaba el texto pero no la voz, porque la búsqueda de voces públicas de Fish Audio venía apagada y la lista de voces vacía. Ahora busca sola la voz del personaje (elige la que coincide con el nombre y el idioma, la más usada) y la recuerda. Si una búsqueda falla, la vuelve a intentar más tarde en vez de olvidarse del personaje para siempre.
- **No encontraba los cofres de la casa de al lado:** buscaba solo a 16 bloques de él, así que parado afuera de la casa decía que no había cofres. Ahora busca alrededor suyo y tuyo, y si no encuentra ninguno busca al doble de distancia (vale para guardar, traer, buscar materiales al craftear y lo que sabe la IA). Además le da tiempo de caminar hasta un cofre lejos: antes, a los 8 segundos de camino, lo daba por imposible.
- **Llamarlo de lejos estando atado lo desataba:** ahora te avisa que está atado (y si está enterrado, dónde te espera).
- **Caras pisadas en todo el modelo:** además de la tierra, el cuerpo, la tapa, el patito, el barquito y las armas tenían caras a la misma altura que parpadeaban al mover la cámara. Ahora no se pisan.

## 1.4.0

### Nuevo
- **Menú de Rocco (agachado + clic derecho):** qué está haciendo, qué tan amigos son y si tiene la magia lista. Botones para seguir o dejar de seguir, vení, sentate, a dormir, su inventario, guardar todo, ordenar cofres, cuidar la huerta, cebarte un mate, baile y callarse un rato, más sus lugares (llevame, guardar uno nuevo, olvidar), la personalidad y la configuración. Si está ocupado, un botón para cancelar. En multijugador, solo lo usa el dueño.
- **Regalos al volver:** si estuviste desconectado al menos una hora, te deja en su tapa lo que juntó mientras no estabas (si no le entra, te tira lo que sobra): más y mejor cuanto más tiempo pasaste afuera (lo máximo, a la semana). Minerales, comida, cosas de bichos (de un solo tipo por vez), botellas de experiencia y, en las ausencias largas, manzanas doradas, netherita o un libro encantado.
- **Sorpresas:** muy de vez en cuando te regala una cosita rara que encontró (un palito perfecto, una piedra con forma de corazón, un dibujo tuyo...) o se le cae su diario, con sus anécdotas y sus quejas. Tenés unos segundos para agarrarlo antes de que lo levante. Y algunas cosas que le pidas en broma tienen su regalito con nombre.
- Los regalos y las sorpresas se apagan en **Vida y rutina > Regalos**.
- **Mate compartido:** pedile "pasame un mate" (o "cebame uno", "tomemos unos mates", o el botón del menú) y te ceba uno y te lo ofrece. Clic derecho para agarrarlo, lo tomás en tres sorbos (el agua baja) y se lo devolvés con clic derecho: se toma uno él y te ofrece otro. Si no lo agarrás en 10 segundos, se lo toma solo. Si te alejás, el mate vuelve con él.
- **Tapa del modo Chill:** en modo Chill, adentro de su cabeza hay un jardincito con flores, mariposas y pétalos en vez de la carne y la baba. Se puede forzar en **General > Pantalla > Adentro de su tapa**.
- **Animaciones pulidas:** nado bajo el agua rehecho (horizontal, como el jugador), sin brazos que dan la vuelta de golpe, y los objetos (mate, termo, antiparras, barquito) crecen en su lugar en vez de volar desde otro lado.

### Cambiado
- **Alcanza los cofres como vos:** parado al lado, llega hasta el de arriba de una columna de cinco cofres (y un par para abajo). Antes tenía que estar a dos bloques, y lo que iba a un cofre alto se quedaba sin guardar.
- **Plantar gasta semillas:** una por planta, como al jugador. Si no le alcanzan las que tiene encima, las busca en los cofres de alrededor; si no hay, te lo dice. Al cosechar replanta con una de las semillas que suelta la planta, y cuidando la huerta se guarda unas para la próxima vuelta. Al talar replanta el arbolito solo si tiene uno.
- **Tu voz primero:** con una voz de Fish Audio configurada y andando, Rocco dice todo con esa voz, también sus frases de siempre. Los audios grabados del mod son para cuando no hay voz configurada, o mientras Fish Audio falla (sin crédito o sin conexión).

### Arreglado
- **Rocco no hablaba en voz alta:** desde la 1.3.0, buscar si la frase estaba grabada fallaba con casi cualquier respuesta y cortaba la voz entera (el texto salía igual). Ahora suena con tu voz de Fish Audio.
- **Nadando no te seguía:** en el agua lo movía la navegación de tierra, que avanza a menos de un bloque por segundo. Ahora nada a tu ritmo, a tu costado, y si te seguía con "Evita el agua" prendido se mete igual. Con vos quieto se queda flotando a un par de bloques: girar la cámara para mirarlo ya no lo hace nadar alrededor tuyo ni chocarte, y al salir del agua frena en vez de seguir pataleando.
- **Guardar se dejaba cosas:** miraba si en el cofre entraba una sola unidad y mandaba todo ahí; lo que no entraba volvía con él y decía que el cofre estaba lleno, aunque al lado hubiera otros vacíos. Ahora reparte contando el lugar real de cada cofre (una misma cosa puede ir a varios), y si alguno se llenó mientras iba o no llega, prueba en otro.
- **"Los cofres están llenos" sin cofres llenos:** lo decía también cuando no encontraba ningún cofre cerca. Ahora busca alrededor suyo y alrededor tuyo, y si no hay ninguno te lo dice así.
- **La tierra del modo planta parpadeaba:** las capas de tierra (y la tapa) tenían varias caras de arriba a la misma altura con texturas distintas, y la placa de video las alternaba al mover la cámara. Ahora no se pisan.
- **El mate no le llegaba a la boca:** mientras tomaba se le giraba la cabeza hacia un costado y la bombilla quedaba lejos. Ahora la cabeza la mueve solo la animación.
- **El juego no arrancaba con la 1.3.0:** el archivo de animaciones disparaba dos partículas en el mismo instante (al encantar, despegar, volar con cohete, festejar y bailar), algo que GeckoLib no acepta. Ahora salen una detrás de la otra, con medio tick de diferencia.

## 1.3.0

### Nuevo
- **Modelo nuevo:** textura de 1024, seis caras nuevas (viento, mewing, bostezo, pensando, festejo y tarareo) y 50 animaciones.
- **Vuela con vos:** si planeás con elytra (o volás en creativo), agarra sus hojitas, las convierte en alas y vuela a tu derecha, inclinándose con vos. Con cohete va a toda velocidad (con el pelo al viento y lagrimitas), en picada pliega las alas y al aterrizar se pone las hojas de nuevo.
- **En el agua:** flota con su flotador de patito y, si buceás, se pone antiparras y snorkel y bucea con vos. Al salir se sacude como un perrito. Nunca se ahoga.
- **Su propio barquito:** si vas en bote, aparece al costado en su barquito de calabaza y rema con vos.
- **Pensando:** si la IA tarda, se lleva la mano al mentón hasta que llega la respuesta.
- **Festejos:** aplaude tus logros chicos (un logro común, cada 5 niveles, domesticar un animal) y salta con confeti en los grandes (logros de desafío, matar a un jefe). Con "bailá", "aplaudí" o "festejá" lo hace cuando se lo pedís, y cuando estás tranquilo a veces baila tarareando.
- **Mucho más sin IA:** cientos de frases nuevas para charlar (cómo está, chistes, datos, consejos, el clima, los bichos, si estás triste o aburrido...), comentarios por su cuenta según lo que pasa (la noche, una cueva, poca vida, bichos cerca) y reacciones al volar, nadar, subirse al barquito o cuando te morís.
- **Ahorro de IA:** con IA configurada, las órdenes simples y claras ("seguime", "guardá todo", "crafteame un pico") las resuelve Rocco solo, sin gastar un pedido. Se apaga en **IA (cerebro) > Ahorrar IA en órdenes simples**.
- **Frases grabadas:** el mod está listo para que sus frases de siempre suenen con audios grabados, sin clave y sin gastar crédito de voz. Lo que no esté grabado sigue saliendo con Fish Audio.

### Cambiado
- **Configuración más clara:** arriba de todo, juntos, lo que hay que conectar (IA, Voz y Micrófono), cada uno con una luz que dice si ya está listo. Abajo, el resto de los ajustes.
- Los sonidos de mate, magia, ronquido y golpes se rehicieron, y se suman 11 sonidos nuevos (hojas, patito, aplausos, festejo, tarareo, pensar, suspiro del mate).
- Al dormirse y al despertarse bosteza con la boquita en "O".

### Arreglado
- **El mate y el termo** a veces no aparecían en la animación del mate: ahora se muestran según la animación que se está viendo.
- **Que nunca se pierda:**
  - si te alejás mucho mientras está sentado, dormido o con un encargo, lo deja y te alcanza;
  - si cae al vacío, aparece al lado tuyo;
  - si estás nadando lejos de la costa, cae al agua junto a vos;
  - si morís o cruzás un portal con su zona descargada, lo va a buscar igual.

## 1.2.1

### Arreglado
- **Puertas:** Rocco ahora cabe por una puerta y la abre (y la cierra) solo, en vez de quedarse trabado hasta teletransportarse.
- **Construir al lado de Rocco:** es más angosto, y si vas a poner un bloque justo donde está parado, se corre a un costado sin pararse delante tuyo. Mientras construís te deja un poco más de espacio.
- **Una sola respuesta por orden:** ya no salen dos mensajes encimados ni contradictorios. Rocco primero intenta lo que le pediste y después contesta una vez, con lo que va a hacer o con lo que le falta.
- Si le mandás otra orden mientras todavía piensa la anterior, hace caso a la última. "Seguime", "esperá" y similares se cumplen al instante.

### Cambiado
- **Craftear:** si los materiales están en los cofres de alrededor, va a buscarlos directamente. Si no están pero se consiguen (madera, piedra), va a talar o picar. Si no hay forma, te dice qué le falta.
- "Haceme un pico" (sin decir de qué) hace el mejor pico que pueda con lo que hay. Lo mismo con hachas, palas, azadas, espadas y armaduras.
- **Traer:** si le pedís algo que no está en ningún cofre, sale a conseguirlo. Si un solo cofre tiene todo lo que pediste, va a ese en vez de recorrer varios.
- **Guardar:** cada cosa va a un cofre que ya la tenga, si no a uno de su tipo (minerales, comida, madera, piedra, cultivos, cosas de mobs, redstone, herramientas...), si no a un cofre vacío que desde ahí queda para ese tipo, y recién al final a cualquiera con lugar.
- **Ordenar:** cada cofre queda de un tema, en el que ya tenía más de ese tipo (así lo que ya tenías acomodado casi no se mueve), con los stacks completos y todo agrupado adentro.
- Entiende órdenes también en "tú": sígueme, ven aquí, despiértate, hazme, constrúyeme.

## 1.2.0

### Nuevo
- **Personalidad nueva:** Rocco es un compañero de aventuras irónico y sarcástico, que se burla con cariño y lo demuestra ayudando.
  - **Memoria:** se acuerda de lo que le contás (tus gustos, tus planes, tus promesas, tus metidas de pata) y te lo recuerda más adelante. Lo de este mundo se guarda con el mundo; lo tuyo como persona (tu bebida favorita, tu apodo) vale en todos los mundos.
  - **Comentarios por su cuenta:** cuando hay silencio un rato, comenta lo que estás haciendo (o lo que no estás haciendo), lo que llevás encima, lo que hay alrededor, un dato curioso o te pregunta por tus planes. Con "callate un rato" se calla.
  - **Menos repeticiones:** lleva la cuenta de las frases que viene usando y las evita.
  - **Confianza:** de desconocidos a mejores amigos, con el tiempo juntos y las charlas. Con más confianza se anima a más.
- **Tres modos:** Chill (de fábrica), Sin filtro y Personalizado, donde se ajusta cada rasgo. Se cambian con el juego abierto, desde la config o con `/rocco personalidad`.
- **Imitaciones:** habla como personajes y famosos si se lo pedís. La voz de cada uno se puede elegir en la config.
- **Voz con emociones:** con Fish Audio (modelo s1), la voz cambia de tono según lo que dice.
- **Pantalla de bienvenida:** claves de IA, voz y micrófono, cada una con su botón para probarla, más la tecla para hablar y la personalidad. `/rocco setup` la vuelve a abrir.
- Si al entrar a un mundo Rocco no tiene IA, avisa una vez con un cartelito.

### Cambiado
- Si un proveedor bloquea una respuesta, Rocco lo dice en personaje en vez de mostrar el error. Los problemas de la IA se avisan una sola vez.
- `recordar` y `olvidar` ahora son para la memoria; los lugares siguen con `recordar_lugar` y `olvidar_lugar`.
- Quien tenía la personalidad vieja editada no la pierde: se le ofrece usarla como archivo propio.

## 1.1.0

### Nuevo
- **Configuración por temas:** el menú del juego ahora se divide en General, IA y claves, IA avanzada, Charla, Voz, Micrófono, Movimiento, Vida y rutina, Trabajo y Magia, cada uno con su ícono.
  - Buscador que encuentra cualquier opción por nombre o por lo que hace, sin importar tildes.
  - Nombres en castellano, explicación y valor por defecto al pasar el mouse, y un botón ↺ para volver cada opción a su valor original.
  - Acceso directo a las teclas (la del micrófono incluida).
- **Pesca con boya y cuerda:** al pescar se ve la boya volar desde la punta de la caña, flotar en el agua y hundirse cuando pica, con la estela del pez acercándose. Al recoger, la boya vuelve y Rocco muestra lo que sacó.

### Arreglado
- Mientras pescaba, Rocco giraba hacia el jugador en vez de mirar el agua.
- Al comerciar con Rocco, los aldeanos no subían de nivel. Ahora el trato cuenta igual que uno hecho por el jugador: el aldeano gana experiencia, sube de nivel y recuerda al jugador.

## 1.0.0: primera versión pública

### Nuevo
- **Crafteo real:** Rocco lee la receta del juego, te dice exactamente qué falta, busca los materiales en los cofres cercanos y fabrica el objeto.
- **Huerta sin semillas:** planta, cosecha lo maduro, replanta y guarda la cosecha en su cofre. También puede cuidar la huerta solo.
- **Cocina:** usa el mejor horno disponible (horno, ahumador o alto horno) con el combustible justo.
- **Encantamientos, una vez por día, en dos modos:**
  - *Al azar* ("encantame este pico"): como una mesa de encantamientos a nivel 30.
  - *A pedido* ("encantame el pico con eficiencia 5"): pone **solo** ese encantamiento. Entiende nombres en castellano, ids del juego, números romanos y errores de tipeo. Avisa si el encantamiento no sirve para ese objeto, si es incompatible con otro que ya tiene, si ya lo tiene o si el nivel pedido supera el máximo.
- **Mate:** ceba y se toma unos mates, a pedido o solo cuando estás tranquilo en tu casa.
- **Lugares:** recuerda lugares ("esta es mi casa") y te guía hasta ellos. `/rocco lugares` los lista.
- **Animales, pesca y aldeanos:** cría animales, pesca y comercia con los aldeanos.
- **Cofres:** trae objetos, guarda todo y ordena los cofres.
- **Comer bichos:** si se lo pedís, se come monstruos o animales cercanos ("comete a todos" va por los monstruos de alrededor).
- **Inventario de 36 lugares** (clic derecho sobre Rocco).
- **Comportamientos de reposo:** cuando no tiene nada que hacer, pasea cerca (radio de 8 bloques), mira alrededor y se entretiene.
- **Voz con Fish Audio:** habla en voz alta desde su boca y respeta el volumen "Voz/Habla" del juego.
- **Micrófono con Deepgram:** tecla para hablar configurable (por defecto V), manteniendo la tecla o con detección de voz.
- **Varios proveedores de IA gratuitos** (Groq, Gemini, OpenRouter, Ollama) con cambio automático si uno se queda sin cupo. `/rocco ia` muestra el estado de cada uno.
- **Sin IA también funciona:** frases propias con su personalidad y un intérprete de órdenes en castellano.
- Logo, descripción y enlaces en la lista de mods.

### Arreglado
- Rocco a veces se trababa: no obedecía, no te seguía o no se quedaba quieto. Pasaba cuando la IA respondía sin la acción a ejecutar. Ahora:
  - entiende la acción aunque la IA la escriba con otro formato;
  - si la IA la olvida, usa el intérprete de órdenes;
  - las órdenes claras ("seguime", "quedate quieto") se cumplen al instante aunque la IA esté pensando;
  - si una respuesta de la IA tarda más de 2 minutos, se descarta y Rocco vuelve a escuchar.
- "Estás sentado, levantate" ya no lo hace sentarse. "Levantate" y "seguime" lo paran y lo ponen a seguirte.
- Después de "vení", se queda cerca tuyo un rato en vez de volver enseguida a lo que hacía.
- Sonidos sincronizados con las animaciones (sorbos del mate, masticar, plantar, cosechar, encantar, tapa, ronquidos).
- Teletransporte más confiable cuando quedás lejos o cambiás de dimensión.
- Nombres con tilde ("araña") y animales nombrados en castellano se reconocen bien.
- El micrófono funciona con más modelos de micrófono (prueba varios formatos de audio).
- Ya no impide entrar a servidores que no tienen el mod.

### Limpieza
- Se quitaron opciones de configuración que no hacían nada.
- Se quitaron archivos de la plantilla de Forge y código sin uso.
