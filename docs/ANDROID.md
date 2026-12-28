# App para Android

En pausa: por ahora solo se publica el programa de Windows. La app lleva todavía el nombre anterior, Mobilador USB.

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
