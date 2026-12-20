# Rocco para Minecraft Bedrock

Complemento (add-on) de Rocco para Bedrock 1.26 o más nuevo: Windows, celular, consolas y servidores.
Es el mismo Rocco del mod de Java. Usa el mismo modelo, las mismas caras, las 159 animaciones, los sonidos, las partículas y las frases propias. Lo que hace está hecho de nuevo con las herramientas de Bedrock.

## Instalar

- **Lo más fácil:** abrí `Rocco-1.0.0.mcaddon` (doble clic en Windows, o "Abrir con Minecraft" en el celular). Se instalan los dos paquetes juntos.
- Creá un mundo (o editá uno), y en **Paquetes de comportamiento** activá **Rocco**. El de recursos se activa solo.
- No hace falta activar ningún experimento.

La primera vez que entrás al mundo, Rocco brota dormido como plantita al lado tuyo. Tocalo para despertarlo.

## Qué hace

- **Te acompaña** a todos lados: caminando, volando a tu lado si planeás con élitros o volás en creativo, flotando con su patito, buceando con antiparras, remando en su barquito, atrás tuyo en el caballo, montado en tu lobo si le das permiso, y al Nether y al End. Si se queda atrás, aparece al lado tuyo.
- **Su cabeza es un cofre:** tocalo y se abre, con la pantalla de cofre del juego. Tiene 27 lugares, y con mochilas llega a 216 (se pasan de a páginas).
- **Pelea** como en Java: espada, hacha, tridente, arco y escudo, con el golpe en el momento justo de la animación y desgaste de lo que usa. Ataca a los monstruos que te atacan y a los que atacás vos. Recibe daño, muestra sus corazones y cambia de cara. Los creepers lo ignoran. Sin arma, a veces rompe una Roco Cola vacía y pelea con la botella rota.
- **Se cuida solo:** si está lastimado come, y si se lo permitís (en **Equipo**) también toma pociones y come manzanas doradas.
- **Trabaja** si se lo pedís: guardar y ordenar cofres, traer o conseguir cosas, talar, cosechar, plantar, arar, craftear, usar el horno, iluminar, pescar, encantar, esquilar, criar animales, cuidar la casa y llevarte a un lugar guardado.
- **Su menú** (agachado y tocándolo): seguir o quedarse, vení acá, lugares, su equipo, guardar, ordenar, cuidar la casa, mate, truco, asado, tortas fritas, Roco Cola, a quién puede atacar, personalidad (Chill o Sin filtro) y ayuda.
- **Charla** con sus frases propias de Java, más de 380 categorías. Entiende las mismas órdenes por texto: "seguime", "quedate", "cebame un mate", "hacé un asado", "jugamos un truco", "bailá", "dame una Roco Cola", "sentate", "a dormir"...
  - Se le habla desde el menú (**Hablar**) o con `/rocco:decir "tu mensaje"`.
- **Mate:** se toma uno solo cada tanto, y si se lo pedís **te ceba**. Te lo ofrece con el brazo estirado: lo agarrás con un toque, lo tomás (da Prisa), se lo devolvés con otro toque, se toma uno él y te ceba de nuevo.
- **Asado:** con carne cruda (vaca, cerdo u oveja) y carbón, que tenga él o que tengas vos, saca la parrilla y asa de a una pieza. Salen asado de tira, bondiola y costillitas.
- **Tortas fritas:** con trigo arma la olla y la mesa y fríe. Un trigo da una torta frita.
- **Truco:** mano a mano contra Rocco, uruguayo (con muestra y piezas) o argentino, a 15 o a 30, con Rocco tranqui, normal o pícaro. Hay truco, retruco, vale cuatro, envido, real envido, falta envido, flor, contraflor, irse al mazo y mate entre manos.
  - Rocco saca la mesa y las sillas con magia y se sienta. Las cartas jugadas quedan boca arriba sobre la mesa.
  - Juega con el mismo motor y la misma forma de pensar que en Java.
- **Equipo:** la armadura, las armas, el escudo y la mochila se ponen y se sacan en la pantalla **Equipo** de su menú, y se ven en el modelo.
- **Darle de comer:** tocalo con comida en la mano.
- **Si lo derrotan** suelta lo que llevaba y a los 15 segundos queda enterradito cerca tuyo. Su dueño toca el montículo y lo desentierra. Si se comió un cofre de ender, no pierde nada.
- **Regalo al volver:** si estuviste más de una hora sin jugar, te junta cosas. Cuanto más tiempo, más cosas.
- **Rato libre:** toma mate, cada tanto una Roco Cola (3 %), saluda, charla solo cada unos minutos y se duerme cuando vos dormís.

## Comandos

- `/r cebame un mate` (o `/rocco:decir ...`): le hablás. Sin comillas, hasta 8 palabras; entre comillas, lo que quieras.
- `/rocco:menu`: abre su menú.
- `/rocco:ia`: muestra si el cerebro, la voz y el micrófono están conectados, y su último error.
- `/rocco:brotar`: hace brotar un Rocco al lado tuyo si no tenés. Es solo para operadores.

## Lo que en Bedrock no se puede (y por qué)

Bedrock solo deja que los complementos hagan lo que su API permite. Comparado con Java:

- **Voz, micrófono e IA:** un complemento no puede salir a internet, reproducir audio de afuera ni grabar el micrófono. Por eso existe la app **Rocco Voz e IA** para Windows, explicada abajo. En celular y consola Rocco habla por escrito, con sus sonidos, gestos y frases propias, igual que Java sin clave.
- **Música por link:** no está en Bedrock.
- **Hablarle en el chat común:** Bedrock no deja que un complemento lo lea. Con la app conectada (o con el paquete Rocco IA en un servidor) sí se le habla por el chat. Si no, desde el menú o con `/r`.
- **Craftear:** Bedrock no le muestra las recetas del juego a un complemento. Rocco sabe las de uso diario, no todas.
- **Truco de a muchos:** en Bedrock es mano a mano contra Rocco.
- **Páginas de la mochila:** la pantalla de cofre de Bedrock muestra 27 lugares, así que con mochila se cambia de página desde su menú.

## Rocco Voz e IA (la app para Windows)

Le presta a Rocco el cerebro, la voz y los oídos, con las mismas claves y la misma personalidad que en Java:

- **Cerebro:** Gemini, Groq, OpenRouter, Ollama o cualquier servicio compatible con OpenAI. Con más de una clave, si una tarda o se queda sin cupo usa la otra.
- **Voz:** Fish Audio (con emociones) o un servicio propio. Se oye más fuerte cuanto más cerca está y del lado en que está, y mueve la boca mientras habla.
- **Micrófono:** Deepgram, o un Whisper compatible con OpenAI. Manteniendo la tecla V, o en modo manos libres.

Cómo se usa:

1. Abrí `Rocco Voz e IA.exe`. No se instala nada. Si Windows avisa que no la conoce: **Más información > Ejecutar de todas formas** (no está firmada; el código está en `rocco-bedrock/app`).
2. Poné tus claves en Cerebro, Voz y Micrófono. Con una de Cerebro ya charla.
3. Una sola vez, con el juego cerrado, apretá **Preparar Minecraft**.
4. En tu mundo, escribí en el chat `/connect localhost:19141` y elegí **Confío en este servidor**. Es cada vez que entrás a un mundo: Minecraft no deja que sea automático.

Desde ahí le hablás por el chat, sin comandos, o por el micrófono. En el menú de Rocco, **Voz e IA** muestra cómo anda todo, prende y apaga la voz y el micrófono, cambia el volumen y abre la app.

Las claves quedan cifradas en tu PC con tu usuario de Windows y solo viajan a cada servicio. Nunca pasan por el juego. La app solo escucha conexiones de la misma PC.

## Rocco IA (opcional, solo servidores dedicados)

`Rocco-IA-servidor-1.0.0.mcpack` le da IA usando la misma personalidad de Java. Sirve con Gemini, Groq, OpenRouter, OpenAI o cualquier servicio compatible.

1. Instalá Rocco en el servidor y sumá el paquete **Rocco IA** a los paquetes de comportamiento del mundo.
2. En el mundo, activá el experimento **APIs beta** (Beta APIs).
3. En `config/default/permissions.json` del servidor, sumá `@minecraft/server-net` y `@minecraft/server-admin` a `allowed_modules`.
4. Creá `config/default/variables.json`:
   ```json
   { "proveedor": "gemini", "modelo": "gemma-4-26b-a4b-it" }
   ```
   `proveedor` puede ser `gemini`, `groq`, `openrouter`, `openai` o `propio`. Con `propio` se agrega `"url": "https://..."`. Con `"modelo": "auto"`, Groq y los compatibles eligen solos.
5. Creá `config/default/secrets.json` con tu clave. **No la pongas en el paquete ni en el mundo.**
   - Gemini: `{ "clave": "AIza..." }`
   - Groq, OpenRouter, OpenAI y compatibles (con "Bearer " adelante): `{ "clave": "Bearer gsk_..." }`
6. Reiniciá el servidor. `/rocco:ia` tiene que decir "IA conectada".

Las APIs beta cambian con cada versión de Minecraft. Si el servidor se actualiza y el paquete IA deja de cargar, hay que volver a armarlo para esa versión: en `src/Rocco_IA_BP/manifest.json` va la versión beta nueva. El paquete principal no depende de eso y sigue andando.

## Para armarlo (desarrolladores)

Los recursos salen del mod de Java (`rocco-neoforge-1.21.1`): modelo, animaciones, texturas, sonidos, partículas, frases y personalidad. Así hay una sola fuente. Necesita Python 3 con Pillow, y Node para las pruebas.

```
python rocco-bedrock/tools/build.py            # arma build/ y los .mcaddon/.mcpack
python rocco-bedrock/tools/build.py --test     # además corre la simulación (test/sim.mjs)
python rocco-bedrock/tools/build.py --install  # además lo copia a las carpetas de desarrollo de Bedrock
python rocco-bedrock/tools/app_build.py        # arma la app de voz e IA (con el compilador que trae Windows)
node rocco-bedrock/test/truco_sim.mjs          # 240 partidas de truco para probar el motor
python rocco-bedrock/test/bds/probar.py --bds <carpeta del servidor> [--ia] [--mock]
```

La última prueba corre en el **servidor oficial de Bedrock** (Bedrock Dedicated Server, de minecraft.net, de la misma versión que las APIs beta de los manifiestos) con un **jugador simulado**. El jugador hace brotar a Rocco y lo despierta. Después habla con él, lo hace seguirlo y quedarse, y le pide el asado, las tortas fritas, que le cebe mate (y lo toma de verdad) y una Roco Cola. También pelea con un zombi, le da una pechera y comida, lo manda a la tumba y lo desentierra, y prueba los muebles del truco. Con `--ia` suma el paquete de la IA, y con `--mock` le contesta un proveedor de IA de prueba en esta misma PC, así se prueba la vuelta entera sin claves.

- `tools/build.py` convierte el modelo y las animaciones al formato de Bedrock. También arma las partículas desde los valores de Java y genera el controlador de animaciones, los controladores de dibujo (caras, accesorios, armadura, armas), las entidades, los items, las recetas y los textos en tres idiomas.
- `tools/verify.py` revisa que cada sonido, animación, partícula, frase y texto que nombran los scripts exista de verdad.
- `test/` tiene una imitación de la API del juego para correr los scripts reales de punta a punta sin abrir Minecraft.
