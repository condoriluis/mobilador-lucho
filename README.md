# luchodev

Juega en tu PC con Windows los juegos de tu celular Android, con teclado, mouse o mando.
luchodev es un panel de control sencillo: por dentro usa [scrcpy](https://github.com/Genymobile/scrcpy) y ADB.

## Qué hace

- **Jugar**: abre el juego en su propia ventana. Muestra FPS, temperatura y batería, y permite capturar, grabar y usar los botones del celular.
- **Teclas y mouse**, de tres maneras:
  - **App de teclas** (por defecto): el celular ve un teclado y un mouse reales, para K2er o GG Mouse Pro.
  - **Mapeo propio**: luchodev convierte teclas y mouse en toques. Perfiles y botones sin límite, palanca de movimiento y mira con el mouse.
  - **Directo**: el mouse toca la pantalla y el teclado escribe.
- **Video, Rendimiento y Audio**: resolución, FPS, códec, calidad, latencia, pantalla del celular apagada y aviso de temperatura.
- **Celulares**: elegir celular, pasar de USB a Wi-Fi y guía para activar la depuración USB.

## Desarrollo

```bash
npm install
npm run scrcpy      # descarga scrcpy oficial y comprueba su huella SHA-256
npm test
npm start
npm run instalador  # genera dist/luchodev-Instalador-<versión>.exe (también desde Linux)
```

## Cómo está hecho

| Archivo | Para qué |
|---|---|
| `electron/main.js` | Ventanas, partida y órdenes de la interfaz |
| `electron/adb.js` | Comandos al celular y lectura de sus respuestas |
| `electron/scrcpy.js` | Ajustes convertidos en argumentos de scrcpy; mensaje de toque |
| `electron/control.js` | Canal de toques del mapeo propio |
| `electron/ajustes.js` | Valores por defecto, modos y saneado |
| `web/` | Panel (`index.html`) y capa de teclas sobre el juego (`juego.html`) |

Detalles que importan en Windows:

- scrcpy se lanza a través de `cmd` oculto, igual que su lanzador oficial sin consola. Lanzarlo oculto
  directamente escondería también la ventana del juego.
- Con mapeo propio, una capa transparente sobre el juego recoge teclado y mouse y los envía como toques por un
  segundo servidor de scrcpy (sin video ni audio). A pantalla completa scrcpy no cambia de tamaño; en ventana,
  al girar el celular se reabre el video con la forma nueva.
- Durante una partida con mapeo propio: F1 muestra u oculta las teclas, F8 devuelve el control al juego y F10 termina.

Seguridad: la interfaz corre aislada (sin Node, con CSP), todas las órdenes se validan en `main.js` y los
comandos se lanzan sin shell. scrcpy no se guarda en el repo: se descarga del sitio oficial con huella fija.

Los programas de terceros y sus licencias están en `AVISOS.md`.
