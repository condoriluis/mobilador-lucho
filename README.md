# Mobilador LcZ

El plan del proyecto está en [docs/ESPECIFICACION.md](docs/ESPECIFICACION.md). El instalador y la app de Android todavía
llevan el nombre anterior, Mobilador USB.

Juega en tu PC con Windows los juegos de tu celular Android, con teclado, mouse o mando.
Mobilador USB, de luchodev, es un panel de control sencillo: por dentro usa [scrcpy](https://github.com/Genymobile/scrcpy) y ADB.

## Qué hace

- **Jugar**: en una sola pantalla se elige cómo controlar el juego y la calidad, y se pulsa Jugar. Abre el juego en su propia ventana. Muestra FPS, temperatura y batería, y permite capturar, grabar y usar los botones del celular.
- **Teclas y mouse**, de tres maneras:
  - **App de teclas** (por defecto): el celular ve un teclado y un mouse reales, para K2er o GG Mouse Pro.
  - **Mapeo propio**: la app convierte teclas y mouse en toques. Perfiles y botones sin límite, palanca de
    movimiento, mira con el mouse y macros (una tecla que toca varios puntos, a la vez o uno tras otro, con
    repetición opcional). Las teclas se editan sobre una captura o en vivo encima del juego.
  - **Directo**: el mouse toca la pantalla y el teclado escribe.
- **Ajustes**: en una sola página, imagen, ventana del juego, sonido, celular, color de la app y atajos.
- **Atajos**: las teclas para mostrar las teclas, volver al juego, terminar y soltar el cursor se pueden cambiar.
- **Celulares**: elegir celular, pasar de USB a Wi-Fi y guía para activar la depuración USB.

## Desarrollo

```bash
npm install
npm run scrcpy      # descarga scrcpy oficial y comprueba su huella SHA-256
npm test
npm start
npm run instalador  # genera en dist/ los dos instaladores de Windows (también desde Linux)
```

## Instaladores

`npm run instalador` genera dos archivos, y GitHub Actions los publica juntos en cada versión:

- `Mobilador-USB-Instalador-<versión>.exe`: liviano (unos 180 KB). Al abrirlo descarga el instalador completo de esa
  misma versión, comprueba su huella SHA-256 y lo instala. Necesita internet.
- `Mobilador-USB-Completo-<versión>.exe`: lleva todo dentro. Sirve sin internet.

Una versión publicada no se regenera: el liviano lleva anotada la huella del completo. Para publicar cambios hay que
subir el número de versión en `package.json`.

## App para Android

En `android/` está **Mobilador USB para Android**: una app de teclas para el celular, al estilo de K2er o GG Mouse Pro.
Convierte el teclado y el mouse en toques sobre el juego, con botón flotante, teclas a la vista y editor encima del juego
(botones, palanca, mira con sensibilidad y macros).

1. Instala el `.apk` en el celular y ábrelo una vez. Dale el permiso de «Mostrar sobre otras apps».
2. Conecta el celular a la PC por USB (con la depuración USB encendida) y, en Mobilador USB para PC, entra a
   **Teclas y mouse › App de teclas** y pulsa **Activar en el celular**. Hay que repetirlo cada vez que el celular se reinicia.
   En Xiaomi, Redmi y POCO activa también «Depuración USB (ajustes de seguridad)».
   **Sin PC** (Android 11 o superior): instala [Shizuku](https://shizuku.rikka.app/), inícialo con la depuración
   inalámbrica y, en la app, pulsa **Activar sin PC**.
3. En el celular, pulsa **Iniciar el botón flotante**, abre el juego y, desde el botón, **Editar teclas** y **Activar teclas**.

Con las teclas activas, el mouse mueve un cursor propio que se comporta como un dedo (clic para tocar, arrastrar para
deslizar). Tres teclas maestras, que se cambian en la pantalla principal: **cursor o mira** (Bloq Mayús; un toque cambia y, mantenida, cambia un momento),
**activar / pausar** (F10) y **ver / ocultar** las teclas (F9). Al actualizar la app hay que activar el servicio de nuevo.

El teclado y el mouse pueden ser los de la PC (con Mobilador USB en modo «App de teclas») o estar conectados al celular
por cable OTG o Bluetooth.

Por dentro son dos piezas: la app (`android/app`, Java; su única biblioteca externa es la de Shizuku) y un servicio en C (`android/nativo`) que
lee `/dev/input`, aplica el perfil y envía los toques a `scrcpy-server`. El servicio corre con los permisos de `adb shell`,
por eso se activa desde la PC. Su lógica se prueba en cualquier Linux: `sh android/nativo/compilar.sh` la prueba y compila
(necesita el NDK), y `cd android && ./gradlew assembleRelease` genera el APK. El APK sale firmado con una llave de pruebas
que está en el repositorio; para distribuirlo en serio hay que firmarlo con una llave privada.

## Cómo está hecho

| Archivo | Para qué |
|---|---|
| `electron/main.js` | Ventanas, partida y órdenes de la interfaz |
| `electron/adb.js` | Comandos al celular y lectura de sus respuestas |
| `electron/scrcpy.js` | Ajustes convertidos en argumentos de scrcpy; mensaje de toque |
| `electron/control.js` | Canal de toques del mapeo propio |
| `electron/ajustes.js` | Valores por defecto, modos y saneado |
| `web/` | Panel (`index.html`) y capa de teclas sobre el juego (`juego.html`) |
| `web/editor.js` | Editor de teclas, compartido por el panel y por la edición en vivo |

Detalles que importan en Windows:

- scrcpy se lanza a través de `cmd` oculto, igual que su lanzador oficial sin consola. Lanzarlo oculto
  directamente escondería también la ventana del juego.
- Con mapeo propio, una capa transparente sobre el juego recoge teclado y mouse y los envía como toques por un
  segundo servidor de scrcpy (sin video ni audio). En Windows la pantalla completa es la misma ventana agrandada; la ventana es siempre horizontal y,
  si el celular está en vertical, su imagen sale centrada y sin teclas.
- Con mapeo propio el juego se ve como una ventana normal: la capa dibuja una barra de título (mover, achicar,
  agrandar, maximizar, pantalla completa y cerrar) encima del video de scrcpy, que va sin bordes. Al moverla o
  cambiarle el tamaño, el video se reabre en el sitio nuevo.
- El botón «Teclas» de esa barra (o F2) abre el editor en vivo: una paleta de controles (toque, palanca, mira y
  macro) que se arrastran al juego, y los datos del control elegido. Cada control
  acepta cualquier tecla, botón del mouse o la rueda.
- Durante una partida con mapeo propio, por defecto: F1 muestra u oculta las teclas, F2 abre el editor en vivo
  (doble clic pone un botón y espera su tecla; otra vez F2 guarda), F8 devuelve el control al juego y F10 termina. Se cambian en Atajos.

Seguridad: la interfaz corre aislada (sin Node, con CSP), todas las órdenes se validan en `main.js` y los
comandos se lanzan sin shell. scrcpy no se guarda en el repo: se descarga del sitio oficial con huella fija.

Los programas de terceros y sus licencias están en `AVISOS.md`.
