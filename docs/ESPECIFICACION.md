# Mobilador LcZ: especificación y plan

Qué se va a construir, por qué y en qué orden. Cada tarea es una issue de este repo.

- **Punto de partida:** versión 0.3.15.

## 1. Qué es LyXel y qué se puede usar

**LyXel no es de código abierto.** Su repo público solo contiene la página web, imágenes y el README; el programa no está. Su licencia (versión 1.1, 20 de diciembre de 2026) dice que el código es cerrado y prohíbe copiarlo, adaptarlo, descompilarlo o reutilizar sus diseños e imágenes.

La misma licencia reconoce que no tiene exclusividad sobre las funciones genéricas ni sobre lo que otro programe por su cuenta. Entonces:

| Sí | No |
|---|---|
| Ofrecer funciones parecidas, programadas por nosotros | Copiar o descompilar su programa |
| Usar los proyectos abiertos en que se apoya, como scrcpy | Usar sus imágenes, mascota, textos o diseño de pantallas |
| Aprender de lo que su autor explica en público | Decir que Mobilador LcZ es LyXel o viene de ahí |

**Lo que sí es abierto y nos sirve**

| Proyecto | Licencia | Para qué |
|---|---|---|
| scrcpy | Apache 2.0 | Video, sonido y toques. Ya lo usamos |
| QtScrcpy | Apache 2.0 | Referencia de mapeo de teclas y cámara |
| Tango (ya-webadb) | MIT | Referencia para dibujar el video en nuestra ventana. Su versión actual llega a scrcpy 3.3.3 y nosotros usamos la 5.2, así que no entra tal cual |

## 2. Comparación

Lo de LyXel sale de su README y su página; no probé el programa.

| Función | LyXel | Nosotros, 0.3.15 | En el plan |
|---|---|---|---|
| Editor de controles sobre el juego | Sí | Sí | Se mejora (D1) |
| Cámara con X e Y | Sí, de 125 a 1000 Hz | Sí, con tirones por resolver | B3, B4, B5 |
| Importar de BlueStacks y MSI | Sí | No | D2 |
| Controles MOBA | Sí | No | D4 |
| Perfiles de calidad según tu equipo | Sí | Modos fijos | C3 |
| Actualizar desde la app | Sí | No | E2 |
| Wi-Fi | Sí, con asistente | Sí, básico | E1 |
| FPS y datos a la vista | Sí | Sí | C4 |
| App propia para mapear en el celular | No la menciona | Sí | D5 |
| Escribir en el chat del juego | Sí | No | D6 |
| Pantalla dedicada | Sí | No | C5 |
| Rotar y desplazar | Sí | No | D7 |
| Deshacer, rehacer y flechas para afinar | No lo menciona | Sí | Hecho |
| iPhone | Sí | No | Fuera de la 1.0 |
| Linux | Sí | No | Fuera de la 1.0 |

## 3. ¿Reestructurar o empezar de cero?

**Reestructurar por partes, sin empezar de cero.** El problema está en dos piezas concretas; el resto sirve.

**Pieza 1: el motor de teclas y cámara**

- Hoy, cada movimiento del mouse da cuatro saltos: lector del mouse, programa principal, ventana de teclas, otra vez programa principal y cable. Uno de esos pasos es una página web que además está dibujando.
- El motor está escrito dos veces: JavaScript en la PC y C en Android. Cada arreglo se hace dos veces.
- **Cambio:** un solo motor en C para los dos, que en la PC lee el teclado y el mouse y habla directo con el celular. Ya existe la mitad: el de Android, con 34 pruebas.

**Pieza 2: la ventana del juego**

- Hoy son dos ventanas pegadas: el video de scrcpy y, encima, nuestras teclas. De ahí salieron los fallos al mover, agrandar y cambiar de programa.
- **Cambio:** probar el video dentro de nuestra propia ventana y medirlo. Si añade retraso, se quedan las dos ventanas y se ordena el código.

**Lo que se conserva:** el panel, los perfiles, la conexión con el celular, la app de Android, los instaladores y las pruebas.

**Riesgo que hay que decir:** esto quita los retrasos nuestros. No quita los del celular, el cable ni la forma en que Free Fire lee los toques. Por eso la primera tarea es medir en tu celular.

**Lo que ya sabemos:** el dueño probó LyXel y su mapeo va fluido. Si fue con el mismo celular, cable y PC, el problema está en nuestro motor y se puede resolver.

**La meta:** en una prueba lado a lado, igual o mejor que LyXel.

## 4. Reglas del proyecto

1. Ningún arreglo de cámara entra sin un número antes y otro después.
2. Un solo motor y un solo formato de perfil.
3. Nada se publica si falla una prueba, incluida la de Windows real.
4. Lo que solo se puede comprobar en un celular lleva la etiqueta prueba-en-celular y lo aprueba el dueño.
5. Pantallas oscuras, limpias, con poco texto y diseño propio.
6. Se avisa de que un juego puede suspender cuentas por usar teclado y mouse. No se añade nada para esconderse de los controles del juego.
7. Sin donaciones, anuncios, redes sociales ni mascotas, en la app ni en el repo.

## 5. Decisiones técnicas

| Decisión | Motivo | Qué se descartó |
|---|---|---|
| Motor en C, compartido | Ya existe y está probado en Android; en la PC no depende de la interfaz | Seguir ajustando el de JavaScript; reescribir los dos |
| Mantener Electron para el panel y el editor | Funciona y no es lo que causa los tirones una vez que el motor sale de ahí | Rehacer toda la app en .NET |
| Mantener scrcpy sin modificar | Pasar a una versión nueva es sencillo y su licencia es clara | Mantener una versión propia de scrcpy |
| Video en nuestra ventana solo si la medición lo permite | Puede quitar fallos de ventana, pero podría añadir retraso | Decidirlo sin medir |

## 6. Etapas y tareas

28 tareas en 5 etapas. Cada etapa termina con una versión que puedes probar.

### M1 · Base ordenada

Medir en un celular real y preparar el terreno, sin cambiar lo que ya funciona.

| Tarea | Qué es | Espera a |
|---|---|---|
| A1 | Medir la cámara en Free Fire con un celular real | Nada |
| A2 | Elegir el nombre definitivo y pasar los datos | A5 |
| A3 | Dividir main.js en módulos con una sola tarea | Nada |
| A4 | Guardar en el repo las pruebas de la app completa | Nada |
| A5 | Identidad propia: logo LZ y colores | Nada |

### M2 · Motor único

Teclado, mouse y cámara en un solo motor, el mismo para PC y Android.

| Tarea | Qué es | Espera a |
|---|---|---|
| B1 | Extraer el núcleo de toques en C, sin nada de Android | A4 |
| B2 | Llevar al núcleo los controles que solo tiene la PC | B1 |
| B3 | Motor nativo para Windows | B1 |
| B4 | La PC usa el motor nuevo y la capa solo dibuja | A3, B2, B3 |
| B5 | Afinar la cámara con el motor nuevo | A1, B4 |
| B6 | Cursor fluido en el modo App de teclas | A1 |

### M3 · Ventana de juego

Un juego que se comporta como una sola ventana, nítida y sin tirones.

| Tarea | Qué es | Espera a |
|---|---|---|
| C1 | Prueba: video y teclas en la misma ventana | A4 |
| C2 | Ventana de juego definitiva | A3, C1 |
| C3 | Calidad según el celular y la pantalla | A3 |
| C4 | Datos de la partida e informe | B4 |
| C5 | Jugar en una pantalla aparte del celular | A3 |

### M4 · Editor y perfiles

Configurar tan fácil como en un emulador, con diseño propio.

| Tarea | Qué es | Espera a |
|---|---|---|
| D1 | Editor de controles sobre el motor nuevo | B4, C2 |
| D2 | Importar esquemas de BlueStacks y MSI | B2 |
| D3 | Perfiles por juego | B2 |
| D4 | Controles para juegos MOBA | D1 |
| D5 | App de Android con el editor nuevo | B2, D1 |
| D6 | Escribir en el chat sin salir del juego | B4 |
| D7 | Controles Rotar y Desplazar | D1 |

### M5 · Versión 1.0

Conexión guiada, actualización, firma y publicación estable.

| Tarea | Qué es | Espera a |
|---|---|---|
| E1 | Inicio guiado y conexión | A3 |
| E2 | Actualizar desde la app | A2 |
| E3 | Firmar el programa y el APK | A2 |
| E4 | Licencia, avisos y documentación | A2 |
| E5 | Prueba final y versión 1.0 | B5, C2, C3, D1, D3, E1, E2 |

## 7. Fuera de la 1.0

- **iPhone:** necesita otra tecnología y piezas con licencia GPL, que obligarían a decidir antes la licencia de tu código.
- **Linux y varios idiomas:** después de que Windows quede estable.
- **Inclinación del celular:** no se puede simular con toques.

## 8. Etiquetas

| Etiqueta | Para qué |
|---|---|
| especificacion | Documento padre: agrupa tareas |
| ready-for-agent | Definida: se puede programar ya |
| ready-for-human | La tiene que hacer una persona |
| needs-info | Falta un dato para empezar |
| bloqueado | Espera a otra tarea |
| area:motor | Teclado, mouse, cámara y toques |
| area:video | Imagen y ventana del juego |
| area:editor | Editor de controles y perfiles |
| area:interfaz | Panel de la PC |
| area:android | App del celular |
| area:publicacion | Pruebas, instaladores y versiones |
| prioridad:alta | Va primero |
| prioridad:media | Va después |
| prueba-en-celular | Solo vale si se prueba en un celular real |

## 9. Pendiente de decidir

1. **Mediciones** de los tres giros con un celular real (A1).
2. **Licencia** del código: abierto o todos los derechos reservados (E4).
3. **Archivos .cfg de ejemplo** para importar esquemas de un emulador (D2).

## 10. Detalle de cada tarea

### A1. Medir la cámara en Free Fire con un celular real

Saber con números qué giro lleva mejor el juego antes de reescribir nada.

Etiquetas: ready-for-human, area:motor, prioridad:alta, prueba-en-celular

**Qué entra**

- Probar los tres giros (F3) de la 0.3.15 en el campo de entrenamiento
- Copiar el diagnóstico de cada uno
- Probar el mouse a 125 Hz y a su valor normal

**Listo cuando**

- Está confirmado si LyXel se probó con el mismo celular, cable y PC
- Hay tres diagnósticos pegados en esta tarea
- Está anotado qué giro fue mejor y con qué celular

### A2. Elegir el nombre definitivo y pasar los datos

Pasar de Mobilador USB a Mobilador LcZ sin que nadie pierda sus teclas.

Etiquetas: ready-for-agent, area:interfaz, prioridad:alta

**Qué entra**

- Nombre en ventana, instalador, APK e iconos
- Copiar los ajustes de la carpeta anterior la primera vez
- Conservar el identificador interno para que se actualice encima

**Listo cuando**

- Una instalación con la 0.3.15 se actualiza y conserva perfiles y atajos
- No queda el nombre viejo a la vista

### A3. Dividir main.js en módulos con una sola tarea

Hoy un archivo de 741 líneas maneja ventanas, partida, video, celular y órdenes. Un arreglo en una parte rompe otra.

Etiquetas: ready-for-agent, area:motor, prioridad:alta

**Qué entra**

- Partida con estados claros: detenida, conectando, jugando, editando, en pausa, cerrando
- Módulos separados: partida, ventana del juego, celular, órdenes, diagnóstico
- Ningún cambio visible

**Listo cuando**

- Las pruebas actuales pasan sin tocarlas
- Ningún módulo pasa de 250 líneas
- Cada cambio de estado tiene su prueba

### A4. Guardar en el repo las pruebas de la app completa

Las pruebas con celular simulado viven fuera del repo. Hay que tenerlas dentro para que nada se rompa sin aviso.

Etiquetas: ready-for-agent, area:publicacion, prioridad:alta

**Qué entra**

- Celular y scrcpy simulados en test/
- Pruebas de partida, cámara, editor, calidad y cursor
- Que corran en cada cambio, en Linux y en Windows

**Listo cuando**

- GitHub las corre en cada subida
- Si una falla, no se publica nada

### A5. Identidad propia: logo LZ y colores

Que se reconozca de un vistazo y se vea profesional.

Etiquetas: ready-for-agent, area:interfaz, area:android, prioridad:alta

**Qué entra**

- Logo LZ en ventana, instalador, APK e iconos
- Grafito azulado con un solo acento que se elige: cian, violeta, rojo o verde
- Barra superior con cuatro secciones y Jugar siempre a la vista. Ya hecho en la PC
- Sin donaciones, anuncios, redes sociales ni mascotas

**Listo cuando**

- Los mismos colores y el mismo nombre en PC y Android
- El icono se lee a 16 píxeles
- Ningún enlace de donación o red social en la app ni en el repo

### B1. Extraer el núcleo de toques en C, sin nada de Android

El motor existe dos veces: en JavaScript (PC) y en C (Android). Cada arreglo se hace dos veces y se comportan distinto.

Etiquetas: ready-for-agent, area:motor, prioridad:alta

**Qué entra**

- Separar en nucleo.c: perfil, teclas, palanca, mira, macros y dedos
- Entra tecla o movimiento con su hora; sale una lista de toques
- Sin archivos, red ni reloj propio: todo se puede probar

**Listo cuando**

- Las 34 pruebas actuales pasan sobre el núcleo
- El APK usa el núcleo nuevo y se comporta igual

### B2. Llevar al núcleo los controles que solo tiene la PC

Repetir, mirar libre, deslizar y zoom solo existen en la PC.

Etiquetas: ready-for-agent, area:motor, area:android, prioridad:media

**Qué entra**

- Los ocho tipos de control en el núcleo
- Los tres giros de cámara
- Un solo formato de perfil para PC y celular

**Listo cuando**

- Las mismas pruebas pasan con el motor viejo y el nuevo
- Un perfil de la PC abre en el celular y al revés

### B3. Motor nativo para Windows

Hoy cada movimiento pasa por cuatro saltos entre procesos: lector del mouse, programa principal, ventana de teclas, programa principal y cable. Con esto pasa directo.

Etiquetas: ready-for-agent, area:motor, prioridad:alta

**Qué entra**

- Programa pequeño que lee teclado y mouse de Windows y escribe los toques en la conexión del celular
- Hilo propio, con prioridad, sin depender de lo que dibuja la interfaz
- Si se cierra o pierde la conexión, levanta todos los dedos
- Se compila en GitHub desde este mismo repo

**Listo cuando**

- En Windows real no se pierde ningún movimiento a 125, 500 y 1000 Hz
- Del aviso del mouse al envío: menos de 2 ms en el 99 % de los casos
- Con la interfaz ocupada a propósito, el ritmo no cambia

### B4. La PC usa el motor nuevo y la capa solo dibuja

Retirar el motor de JavaScript. La capa muestra teclas, datos y editor, y nada más.

Etiquetas: ready-for-agent, area:motor, prioridad:alta

**Qué entra**

- Conectar la partida con el motor
- Quitar de juego.js toda la lógica de toques
- El motor anterior queda una versión como respaldo y luego se borra

**Listo cuando**

- Todas las pruebas de cámara, palanca y macros pasan
- No quedan dos motores en el código

### B5. Afinar la cámara con el motor nuevo

Dejar un solo giro como normal, elegido por la prueba en el juego.

Etiquetas: ready-for-human, area:motor, prioridad:alta, prueba-en-celular

**Qué entra**

- Sensibilidad X e Y sin aceleración, igual en cualquier tamaño de ventana
- Frecuencia de envío: 125, 250, 500 o 1000 Hz
- El dedo vuelve siempre al mismo punto
- Disparar no frena la mira

**Listo cuando**

- Diez giros completos seguidos sin salto visible en el video grabado
- Misma distancia de mouse, mismo giro, en ventana y en pantalla completa
- Lado a lado con LyXel, en el mismo celular y PC, va igual o mejor según el dueño

### B6. Cursor fluido en el modo App de teclas

Con GG Mouse el cursor va lento y a veces se pone peor.

Etiquetas: needs-info, area:motor, prioridad:media, prueba-en-celular

**Qué entra**

- Comprobar si scrcpy descarta avisos con mouse de muchos Hz
- Si es eso, juntar los movimientos antes de enviarlos

**Listo cuando**

- Con el mouse a 1000 Hz el cursor recorre lo mismo que a 125 Hz
- No empeora tras 20 minutos de uso

### C1. Prueba: video y teclas en la misma ventana

Hoy son dos ventanas pegadas: el video y las teclas. De ahí salen los fallos al mover, agrandar o cambiar de programa. Esta prueba decide si se pueden unir.

Etiquetas: ready-for-agent, area:video, prioridad:alta

**Qué entra**

- Recibir el video del celular y dibujarlo en nuestra ventana con la tarjeta gráfica
- Medir retraso y cuadros perdidos contra la ventana de scrcpy
- Escribir la decisión con los números

**Listo cuando**

- Hay una tabla con las dos formas a 1080p y 60 FPS
- Se une solo si añade menos de 8 ms y no pierde más cuadros

### C2. Ventana de juego definitiva

Mover, agrandar y usar pantalla completa como cualquier programa.

Etiquetas: ready-for-agent, area:video, prioridad:alta

**Qué entra**

- Aplicar lo decidido en la prueba de video
- Mover, tamaño, minimizar, pantalla completa y varios monitores
- Escalas de Windows de 100 a 200 %

**Listo cuando**

- Nada queda encima de otros programas
- Cambiar de tamaño no corta el video
- Pruebas en Windows real

### C3. Calidad según el celular y la pantalla

Que se vea nítido sin tener que saber de Mbps.

Etiquetas: ready-for-agent, area:video, prioridad:media

**Qué entra**

- Leer resolución, Hz y códecs del celular, y tamaño del monitor
- Proponer Equilibrado, Fluido o Nítido con sus valores
- Cambiar a H.264 si el celular no puede con el códec elegido

**Listo cuando**

- En una pantalla de 2560 no se usa menos de 1920 salvo que se pida menos calor
- Un códec no compatible nunca deja la pantalla negra

### C4. Datos de la partida e informe

FPS, ping, temperatura y batería a la vista, y un informe para saber qué falló.

Etiquetas: ready-for-agent, area:video, prioridad:media

**Qué entra**

- Barra discreta que se puede ocultar
- Retraso medido del motor
- Copiar diagnóstico sin datos personales

**Listo cuando**

- El informe distingue si el tirón es del video, del motor o del celular

### D1. Editor de controles sobre el motor nuevo

Poner una tecla en dos pasos: arrastrar y pulsar.

Etiquetas: ready-for-agent, area:editor, prioridad:alta

**Qué entra**

- Panel de controles fuera del juego
- Doble clic, arrastrar, tamaño, X e Y
- Deshacer, rehacer, duplicar, clic derecho y flechas para afinar. Ya hecho en la PC
- Diseño propio: colores e iconos nuestros

**Listo cuando**

- Un usuario nuevo pone caminar, apuntar y disparar en menos de dos minutos
- Todo cabe en una ventana de 380 píxeles de alto

### D2. Importar esquemas de BlueStacks y MSI

Traer tus teclas del emulador sin volver a ponerlas.

Etiquetas: needs-info, area:editor, prioridad:media

**Qué entra**

- Leer el archivo .cfg que tú exportas de tu emulador
- Convertir toque, D-pad, apuntar, deslizar, zoom y repetir
- Decir qué controles no se pudieron convertir

**Listo cuando**

- Tres esquemas reales de Free Fire quedan bien colocados
- Un archivo dañado se rechaza sin romper nada

### D3. Perfiles por juego

Que cada juego abra con sus teclas.

Etiquetas: ready-for-agent, area:editor, prioridad:media

**Qué entra**

- Perfil ligado al juego abierto
- Perfil inicial de Free Fire
- Importar, exportar, duplicar y copia de seguridad automática

**Listo cuando**

- Al cambiar de juego cambia el perfil
- Un perfil borrado por error se recupera

### D4. Controles para juegos MOBA

Palanca con clic derecho y habilidades que se apuntan con el mouse.

Etiquetas: ready-for-agent, area:editor, prioridad:media

**Qué entra**

- Dos controles nuevos en el núcleo y en el editor

**Listo cuando**

- Funcionan juntos caminar y lanzar una habilidad apuntada

### D5. App de Android con el editor nuevo

El celular sigue con el editor anterior.

Etiquetas: ready-for-agent, area:android, area:editor, prioridad:media, prueba-en-celular

**Qué entra**

- Mismos controles y mismo formato que la PC
- X e Y sobre la mira
- Textos cortos y botones cómodos para el dedo

**Listo cuando**

- Se ve completo en 320, 360 y 640 dp
- Un perfil hecho en la PC se edita en el celular

### C5. Jugar en una pantalla aparte del celular

Abrir el juego en una pantalla virtual con la forma y resolución de la PC, donde el celular lo permita.

Etiquetas: ready-for-agent, area:video, prioridad:media, prueba-en-celular

**Qué entra**

- Elegir juego, resolución y DPI
- Usar la pantalla virtual que ya trae scrcpy
- Volver a la pantalla normal si el celular no puede

**Listo cuando**

- Free Fire abre a 16:9 en un celular compatible
- En uno que no puede, se explica y se juega normal

### D6. Escribir en el chat sin salir del juego

Con el mapeo activo no se puede escribir: las teclas son botones.

Etiquetas: ready-for-agent, area:motor, area:editor, prioridad:media

**Qué entra**

- Una tecla, Enter por defecto, pausa el mapeo y deja escribir
- La misma tecla envía y vuelve a la mira

**Listo cuando**

- Se escribe con eñes y tildes
- Al volver no queda ninguna tecla pegada

### D7. Controles Rotar y Desplazar

Dos controles que tienen los emuladores y aquí faltan.

Etiquetas: ready-for-agent, area:editor, prioridad:media

**Qué entra**

- Rotar: dos dedos que giran
- Desplazar: la rueda mueve una lista

**Listo cuando**

- Funcionan en un mapa y en una lista de Android

### E1. Inicio guiado y conexión

Que cualquiera conecte su celular sin ayuda.

Etiquetas: ready-for-agent, area:interfaz, prioridad:media

**Qué entra**

- Pasos con imagen para la depuración USB y el caso de Xiaomi
- Pasar a Wi-Fi y volver a conectar con un clic
- Un mensaje claro por cada fallo, con su solución

**Listo cuando**

- Cada error conocido tiene su prueba y su texto

### E2. Actualizar desde la app

Avisar de la versión nueva e instalarla sin ir a GitHub.

Etiquetas: ready-for-agent, area:publicacion, prioridad:media

**Qué entra**

- Canales Estable y Prueba
- Comprobar la huella antes de instalar

**Listo cuando**

- Un archivo alterado no se instala
- Actualizar conserva los perfiles

### E3. Firmar el programa y el APK

Windows avisa de editor desconocido, y el APK va firmado con una llave de pruebas que está publicada en el repo: cualquiera podría firmar otro igual.

Etiquetas: ready-for-human, area:publicacion, prioridad:media

**Qué entra**

- Certificado de Windows, si decides comprarlo
- Llave privada nueva para el APK, guardada fuera del repo
- Aviso: cambiar la llave obliga a desinstalar el APK anterior una vez

**Listo cuando**

- Ninguna llave privada en el repo
- El APK sale firmado con la llave nueva

### E4. Licencia, avisos y documentación

El repo es público y no dice qué puede hacer la gente con el código.

Etiquetas: needs-info, area:publicacion, prioridad:media

**Qué entra**

- Elegir: código abierto o todos los derechos reservados
- Avisos de scrcpy, QtScrcpy y las demás piezas
- Guía corta de uso con capturas

**Listo cuando**

- Hay archivo LICENSE
- Cada pieza de otros tiene su aviso

### E5. Prueba final y versión 1.0

Publicar estable solo si aguanta una partida larga.

Etiquetas: ready-for-human, area:publicacion, prioridad:alta, prueba-en-celular

**Qué entra**

- Una hora de Free Fire en Windows real
- Sin tirones propios, sin teclas pegadas y sin cierres
- Comparación final con LyXel

**Listo cuando**

- Lista de prueba completa y firmada por el dueño
- Versión marcada como estable

