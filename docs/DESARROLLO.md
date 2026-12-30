# Desarrollo

Electron para la interfaz y un motor propio en C para el mouse, el teclado y los toques. El video lo pone
[scrcpy](https://github.com/Genymobile/scrcpy). El plan del proyecto está en [ESPECIFICACION.md](ESPECIFICACION.md).

## Empezar

```bash
npm install
npm run scrcpy      # descarga scrcpy oficial y comprueba su huella SHA-256
npm run motor       # compila el motor de Windows (necesita MinGW-w64)
npm run receptor    # compila el receptor de toques del celular (necesita Java)
npm test
npm start
npm run instalador  # genera en dist/ los dos instaladores, también desde Linux
```

Sin el motor compilado la app funciona igual: la capa del juego envía los toques.

## Cómo está hecho

| Archivo | Para qué |
|---|---|
| `electron/main.js` | Ventanas, partida y órdenes de la interfaz |
| `electron/adb.js` | Comandos al celular y lectura de sus respuestas |
| `electron/scrcpy.js` | Ajustes convertidos en argumentos de scrcpy |
| `receptor/` | Programa que corre en el celular mientras se juega: recibe los toques y reparte los de la cámara a ritmo parejo |
| `electron/control.js` | Canal de toques: arranca el receptor y, si el celular no lo admite, el servidor de scrcpy sin video ni audio |
| `electron/motor.js`, `electron/lector.js` | Arrancan el motor y el lector del mouse, y les pasan el perfil |
| `electron/ajustes.js` | Valores por defecto, modos y saneado |
| `motor/nucleo.c` | Lógica del mapeo: de teclas y mouse a toques. Sin nada de Windows, se prueba en cualquier sistema |
| `motor/motor.c` | Programa que habla con el celular |
| `motor/lector.c` | DLL que lee el mouse desde la propia app |
| `web/` | Panel (`index.html`) y capa sobre el juego (`juego.html`) |
| `web/editor.js` | Editor de teclas, en vivo sobre el juego |

## Lo que importa saber

- **La cámara la reparte el celular.** El cable entrega los toques a destiempo y Android convierte eso en cambios de
  velocidad. El receptor los guarda unos milisegundos y los suelta a su ritmo.
- **El mouse se lee desde la app, no desde el motor.** Windows entrega el movimiento completo solo al programa que está
  delante; a otro le llega cada 8 ms.
- **El dedo de la cámara no se levanta mientras se apunta**, ni quieto ni en el borde. Cada vez que se apoya de nuevo, el
  juego ignora el principio del movimiento.
- **La pantalla completa es la misma ventana agrandada.** Con el modo exclusivo y la capa encima, los FPS caían a la mitad.
- **scrcpy se lanza a través de `cmd` oculto.** Lanzarlo oculto directamente escondería también la ventana del juego.

## Pruebas

`npm test` prueba la lógica y el motor. GitHub Actions repite las pruebas en Windows, con mouse y teclado simulados
(`test/windows/`), y mide cada cuánto sale un toque.

## Publicar una versión

Subir el número en `package.json` y hacer push. Si las pruebas en Windows pasan, GitHub Actions publica los dos
instaladores. Una versión publicada no se regenera: el liviano lleva anotada la huella SHA-256 del completo.

## Seguridad

La interfaz corre aislada, sin Node y con CSP. `main.js` valida todas las órdenes. scrcpy no se guarda en el repositorio:
se descarga del sitio oficial con huella fija.
