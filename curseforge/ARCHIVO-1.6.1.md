## Rocco 1.6.1 (Forge 1.20.1)

Changes since 1.6.0.

**New**
- **Your own voice and mic provider:** besides Fish Audio and Deepgram, the Voice and Microphone settings now have "Your own provider", for any service compatible with OpenAI's API. Voice: OpenAI, or a free one on your PC like Kokoro. Microphone: Groq (Whisper, with a free tier), OpenAI or a Whisper on your PC. You set the address, key, model and (for the voice) the voice name. With your own voice provider there are no voice emotions or impression voices.

- **Microphone and voice on servers, with your own key:** on a server that doesn't have Rocco's microphone or voice set up, each player can use their own key in **Mods > Rocco > Config > My keys** (Deepgram for the mic, Fish Audio for the voice). Your PC turns your voice into text and the server only gets the text; Rocco's voice is made on your PC with your key. Keys never leave your PC. If the server has them, everything works as before. The owner can turn this off with `stt.allowClientTranscription` and `voice.allowClientVoice` in `config/rocco-common.toml`.
- **The right message when the mic can't be used:** in your own world it points to the Microphone settings; on a server it tells you to add your key in My keys or ask the owner, or that it's disabled there. Once every 20 seconds at most, in your language, and nothing is recorded. On a server, the config screen shows where the mic and the voice come from ("provided by the server" or "with your key").

**Changed**
- **Fights creepers:** he now attacks them by default, and creepers ignore him: if he hits them they don't turn to chase him, and they never explode because of him. With you, as always in Minecraft.
- **When the voice fails, you know why:** if Fish Audio rejects the key, runs out of credit or can't connect, Rocco says so in yellow with what to do (before it was a gray line that went unnoticed and he just went silent). He says it only once per problem, so the chat doesn't fill up, and `/rocco ia` now also shows the voice and the mic, with their last error.
- **Roco Cola in his free time:** now and then (3% of the times he picks something to do on his own, with at least 10 minutes between one and the next) he has a Roco Cola.
- **"Get me bread" with no amount** makes one batch of food (one bread, 3 wheat) instead of 16. Materials like wood or stone are still 16.
- **When he's missing something and you didn't ask for an amount,** he says what he needs ("I'm missing wheat") instead of an exact number. If you asked for an amount, he still gives the numbers.
- **The mate sounds** (pouring, sips, the straw and the "aaah") are louder.
- **Much faster when the AI gets stuck:** if the model is overloaded or takes over 10 seconds, he right away tries another fast model from the same AI (first the one Rocco ships with) and keeps using it for a while, instead of insisting on the slow one. The AI still answers, but in seconds instead of a minute. A retired model is replaced by the fast default one, and with more than one AI set up he also asks the next one after 3.5 seconds. The connection to the AI, the voice and the mic is also reused between requests.

**Fixed**
- **Didn't load on older Forge 1.20.1** (`NoSuchMethodException: RoccoMod.<init>()`, for example with Forge 47.2.18). It now works from **Forge 47.1.0** (the minimum GeckoLib also needs), and Forge says so clearly if yours is older.
- **The welcome-back gift** sometimes didn't come: if the game closed abruptly (from the launcher, a freeze, turning off the PC) the time you left wasn't saved. Now it's also saved while you play.
- **A tiny boat floating in place** during tortas fritas (also in the asado, the truco and the broken bottle) when Rocco walked around.
- **Messages that weren't orders were taken as orders** and answered with canned lines instead of the AI. "Conseguí pan para nosotros" ("I got bread for us") was read as "get bread" and he answered "I'm missing 48 wheat to make bread". Now anything that tells him something ("yo...", "recién...", "te traje...", "para nosotros"), and the -ir verbs that read the same as an order or as the past ("conseguí", "abrí", "subí"), are answered by the AI when there is one.
- **One of the hearts over his head** could go missing.
- **In truco, drinking the mate** no longer covers the table with pink regeneration particles (you still get regeneration).
- **In the menus, the little Rocco** no longer shows his name and hearts above him.
- **If he already had an enemy targeted while doing something else** (like drinking mate), he sometimes didn't drop it to go fight.
- **If you asked for mate with monsters nearby** he said "Let me get to solid ground". Now he says the monsters have to go first.
- **The thermos in his hand:** when pouring or drinking mate, it sat a bit behind him, going through his arm. Now he holds it by the handle, in front.
- **"Parate"** ("stand up", also in English) now gets him up when he's sitting or asleep; before he only understood "levantate".
- **"Dejemos el truco"** ("let's stop the truco"; also "terminemos", "cortemos", "basta de truco") ends the game. Before, it was read as "play truco" and, since you were already playing, nothing happened; the only way out was standing up from the chair.
- **On horseback** you can see him now: he sat so low that the horse's neck and your body hid him from the side and the front. Now he sits a bit higher and further forward, on the withers. For the rider in first person he's drawn lower, so his head peeks out without blocking the way, and when the horse rears he hugs its neck instead of leaning back onto you.
- **Tortas fritas:** the dough shrinks little by little, each time Rocco takes a piece, and is gone with the last one. Before, it never changed (with 6 wheat or more it always looked full). With little wheat it starts smaller.
- **AI answers cut off mid-sentence** ("Hello, Yen"): when the model ran out of room to answer (the ones that reason, like Gemini 3, spend part of it thinking), Rocco said whatever it had written so far. Now he asks again with more room and says the whole answer; if it still doesn't fit, he says only the complete sentences.
- **"Cociná la carne en el horno"** ("cook the meat in the furnace") started an asado. Now he uses the furnace, as you asked.
- **When he finished looking after the house** with nothing left to put away, he said there was no chest. Not anymore.
- **Flickering backpacks:** the backpack textures (especially the black one) changed from one frame to the next, because several faces sat in the same spot. Now the same one always shows. The thin light line that flickered between his head and body is gone too.

---

## Rocco 1.6.1 (Forge 1.20.1, español)

Cambios desde la 1.6.0.

**Nuevo**
- **Voz y micrófono con proveedor propio:** además de Fish Audio y Deepgram, en la configuración de Voz y de Micrófono está "Proveedor propio", para cualquier servicio compatible con la API de OpenAI. Voz: OpenAI, o uno gratis en tu PC como Kokoro. Micrófono: Groq (Whisper, con capa gratis), OpenAI o un Whisper en tu PC. Se completa la dirección, la clave, el modelo y (en la voz) el nombre de la voz. Con voz propia no hay emociones en la voz ni voces de imitación.

- **Micrófono y voz en servidores, con tu propia clave:** en un servidor que no tiene configurado el micrófono o la voz de Rocco, cada jugador puede usar su clave en **Mods > Rocco > Config > Mis claves** (Deepgram para el micrófono, Fish Audio para la voz). Tu PC pasa tu voz a texto y al servidor le llega solo el texto; la voz de Rocco se genera en tu PC con tu clave. Las claves nunca salen de tu PC. Si el servidor las tiene, todo sigue como antes. El dueño lo puede apagar con `stt.allowClientTranscription` y `voice.allowClientVoice` en `config/rocco-common.toml`.
- **El aviso correcto cuando no se puede usar el micrófono:** en tu mundo te manda a la config del Micrófono; en un servidor te dice que pongas tu clave en Mis claves o se lo pidas al dueño, o que ahí está desactivado. Como mucho uno cada 20 segundos, en tu idioma, y sin grabar nada. En un servidor, la pantalla de config muestra de dónde sale el micrófono y la voz ("lo da el servidor" o "con tu clave").

**Cambiado**
- **Pelea con los creepers:** ahora los ataca de fábrica, y los creepers lo ignoran: si les pega no se dan vuelta a perseguirlo y nunca explotan por él. Con vos, como siempre en Minecraft.
- **Cuando la voz falla, se entiende por qué:** si Fish Audio rechaza la clave, se queda sin crédito o sin conexión, Rocco lo avisa en amarillo con qué hacer (antes era una línea gris que pasaba de largo y se quedaba mudo sin explicación). Avisa una sola vez por problema, para no llenar el chat, y `/rocco ia` ahora muestra también la voz y el micrófono, con su último error.
- **La Roco Cola en su rato libre:** cada tanto (el 3 % de las veces que elige algo para hacer solo, con 10 minutos como mínimo entre una y otra) se toma una Roco Cola.
- **"Conseguime pan" sin cantidad** hace una tanda de comida (un pan, 3 de trigo) en vez de 16. Los materiales como madera o piedra siguen siendo 16.
- **Cuando le falta algo y no le pediste una cantidad,** dice qué le falta ("me falta trigo") en vez de un número exacto. Si le pediste una cantidad, sigue diciendo los números.
- **Los sonidos del mate** (cebar, los sorbos, la bombilla y el "aaah") se escuchan más fuerte.
- **Contesta mucho más rápido cuando la IA se traba:** si el modelo está saturado o tarda más de 10 segundos, prueba enseguida otro modelo rápido de la misma IA (primero el que trae Rocco de fábrica) y sigue con ese un rato, en vez de insistir con el lento. Contesta igual la IA, pero en segundos y no en un minuto. Un modelo retirado se reemplaza por el rápido de fábrica, y con más de una IA configurada le pregunta también a la siguiente a los 3,5 segundos. Además, la conexión con la IA, la voz y el micrófono se reutiliza entre pedidos.

**Arreglado**
- **No cargaba con Forge 1.20.1 más viejos** (`NoSuchMethodException: RoccoMod.<init>()`, por ejemplo con Forge 47.2.18). Ahora anda desde **Forge 47.1.0** (lo mínimo que pide también GeckoLib), y si tu Forge es más viejo, Forge lo avisa claro.
- **El regalo al volver** a veces no llegaba: si el juego se cerraba de golpe (desde el launcher, un cuelgue, apagar la PC) no quedaba anotado cuándo te fuiste. Ahora se anota también mientras jugás.
- **Un barquito en miniatura flotando quieto** durante las tortas fritas (también en el asado, el truco y la botella rota) cuando Rocco caminaba.
- **Mensajes que no eran órdenes se tomaban como órdenes** y se contestaban con frases predeterminadas en vez de la IA. "Conseguí pan para nosotros" se entendía como "conseguí pan" y respondía "Me faltan 48 de trigo para hacer pan". Ahora lo que le contás ("yo...", "recién...", "te traje...", "para nosotros") y los verbos en -ir que se escriben igual como orden o como pasado ("conseguí", "abrí", "subí") los contesta la IA, si hay una.
- **Uno de los corazones sobre su cabeza** podía no dibujarse.
- **En el truco, al tomar el mate** ya no te tapan la mesa las partículas rosas de la regeneración (la regeneración sigue igual).
- **En los menús, el Rocco chiquito** ya no muestra su nombre ni sus corazones encima.
- **Si ya tenía un enemigo marcado mientras hacía otra cosa** (por ejemplo, tomando mate), a veces no lo dejaba para ir a pelear.
- **Si le pedías mate con monstruos cerca** te decía "Dejame llegar a tierra firme". Ahora te dice que primero hay que sacar a los bichos.
- **El termo en la mano:** cuando ceba o toma mate, le quedaba un poco atrás, atravesándole el brazo. Ahora lo agarra de la manija, adelante.
- **"Parate"** (y "ponete de pie") ahora lo levanta cuando está sentado o dormido; antes solo entendía "levantate".
- **"Dejemos el truco"** (o "terminemos", "cortemos", "basta de truco") deja la partida. Antes lo tomaba como "jugar al truco" y, como ya estaban jugando, no hacía nada; la única forma de dejarla era levantarse de la silla.
- **A caballo** se lo ve: iba sentado tan abajo que de costado y de frente lo tapaban el cuello del caballo y tu cuerpo. Ahora va un poco más alto y adelante, sobre la cruz. Al que lo monta en primera persona se le dibuja más abajo, para que le asome la cabeza sin taparle el camino, y en el salto se abraza al cuello en vez de echarse encima tuyo.
- **Las tortas fritas:** la masa se achica de a poco, cada vez que Rocco agarra un pedazo, y se termina con el último. Antes no cambiaba (con 6 de trigo o más quedaba siempre grande). Con poco trigo arranca más chica.
- **Respuestas de la IA cortadas a mitad de frase** ("Hola, Yen"): si el modelo se quedaba sin lugar para contestar (los que razonan, como los Gemini 3, gastan parte pensando), Rocco decía lo que alcanzó a escribir. Ahora le vuelve a preguntar con más lugar y dice la respuesta entera; si igual no alcanza, dice solo las frases completas.
- **"Cociná la carne en el horno"** iba al asado. Ahora usa el horno, como le pediste.
- **Cuando terminaba de cuidar la casa** y no le quedaba nada por guardar, decía que no había cofre. Ya no.
- **Las mochilas parpadeaban:** las texturas de la mochila (sobre todo la negra) cambiaban de un cuadro a otro, porque varias caras quedaban en el mismo lugar. Ahora siempre se ve la misma. Tampoco aparece más la rayita clara que titilaba entre la cabeza y el cuerpo.
