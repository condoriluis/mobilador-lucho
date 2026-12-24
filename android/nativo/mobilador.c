// Servicio de Mobilador USB para Android.
//
// Lee el teclado y el mouse conectados al celular (por cable OTG, Bluetooth o los que crea scrcpy desde la PC) y los
// convierte en toques según el perfil que le envía la app. Los toques salen por el canal de control de scrcpy-server,
// que es quien tiene permiso para simularlos: por eso el servicio se arranca desde `adb shell` (ver activar.sh).
// El servicio queda de fondo aunque se desconecte el cable, y arranca y vigila él mismo a scrcpy-server.
//
// Mientras está activo, teclado y mouse quedan reservados para el servicio. El mouse tiene dos modos, que se alternan
// con una tecla maestra: la mira (mueve la cámara del juego) y el cursor propio, que se comporta como un dedo: el clic
// izquierdo toca donde está el cursor y se puede arrastrar. El dibujo del cursor lo pone la app.
//
// Modo de prueba (-DPRUEBA, en Linux): las entradas y las órdenes llegan por la entrada estándar y los toques salen
// por la salida estándar en hexadecimal. Así se prueba toda la lógica sin celular.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <arpa/inet.h>
#include <linux/input.h>

#define VERSION "4"             // súbela si cambian las órdenes: la app pide activar de nuevo un servicio viejo
#ifndef APP_PROCESS
#define APP_PROCESS "/system/bin/app_process"
#endif
#ifndef VERSION_SCRCPY
#define VERSION_SCRCPY "5.2"   // debe ser la del scrcpy-server que va en la app
#endif
#define MAX_CONTROLES 400
#define MAX_PUNTOS 31
#define MAX_DEDOS 10          // los que admite scrcpy-server a la vez
#define MAX_TAREAS 256
#define MAX_ENTRADAS 16
#define MAX_CLIENTES 4
#define MAX_TECLA 0x300
#define RUEDA_ARRIBA 0x2f0    // códigos propios para la rueda del mouse
#define RUEDA_ABAJO 0x2f1
#define DEDOS_POR_CONTROL 40
#define ABAJO 0
#define ARRIBA 1
#define MOVER 2

enum { TOQUE = 1, PALANCA, MIRA, MACRO };
enum { T_PALANCA = 1, T_MACRO, T_MIRA, T_PULSO, T_ENVIO, T_REPOSO, T_PUNTERO, T_SALIDA };
#define CUADRO_MS 24          // un cuadro del juego, con margen para los que van a 45 o 60 FPS
#define MAESTRA_MS 300
#define DEDO_CURSOR 1         // los de los controles empiezan en 40

typedef struct {
  int tipo, tecla, arriba, abajo, izquierda, derecha;
  double x, y, radio, sx, sy;           // posiciones de 0 a 1 sobre la pantalla; radio sobre el alto
  int invertir, secuencia, pausa, repetir, npuntos;
  double px[MAX_PUNTOS], py[MAX_PUNTOS];
  // estado
  int saliendo, pulsado, activa, lista, turno, corriendo, viva;
  double ax, ay, ox, oy;                // dónde está el dedo y adónde va
} Control;

typedef struct { int64_t cuando; int tipo, control, paso, turno; } Tarea;
typedef struct { uint64_t id; double x, y; } Dedo;

static Control controles[MAX_CONTROLES];
static int ncontroles, indice_mira = -1;
static Tarea tareas[MAX_TAREAS];
static int ntareas;
static Dedo dedos[MAX_DEDOS];
static int ndedos;
static unsigned char pulsadas[MAX_TECLA / 8 + 1];
static unsigned orden_de[MAX_TECLA], ordenes; // cuál se pulsó después
static int ancho = 2400, alto = 1080;   // pantalla tal como está girada
static int tecla_mira = KEY_CAPSLOCK, tecla_mapeo, tecla_ver; // teclas maestras (0: ninguna)
static int activo, apuntando, capturando, recentrando;
static double pend_x, pend_y;
static int canal = -1, canal_roto;      // canal de control de scrcpy-server
static volatile sig_atomic_t salir;

static int64_t ahora(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000; }
static int esta(int c) { return c >= 0 && c < MAX_TECLA && (pulsadas[c / 8] >> (c % 8)) & 1; }
static void pon(int c, int v) { if (c < 0 || c >= MAX_TECLA) return; if (v) { pulsadas[c / 8] |= 1 << (c % 8); orden_de[c] = ++ordenes; } else pulsadas[c / 8] &= ~(1 << (c % 8)); }
static double limite(double v, double a, double b) { return v < a ? a : v > b ? b : v; }

// ---------- avisos a la app ----------
static int clientes[MAX_CLIENTES], autorizado[MAX_CLIENTES];
static char entrada_cliente[MAX_CLIENTES][8192];
static int largo_cliente[MAX_CLIENTES];
static void decir(const char *formato, ...) {
  char t[256]; va_list a; va_start(a, formato); int n = vsnprintf(t, sizeof t, formato, a); va_end(a);
#ifdef PRUEBA
  printf("# %s", t); (void)n;
#else
  for (int i = 0; i < MAX_CLIENTES; i++) if (clientes[i] > 0 && autorizado[i]) (void)!send(clientes[i], t, n, MSG_NOSIGNAL);
#endif
}

// ---------- toques ----------
// Guardián: al celular solo llegan secuencias con sentido (apoyar, mover, levantar). Un «levantar» de un dedo que no
// estaba apoyado se tomaría como un dedo nuevo y dejaría el control táctil corrupto.
static int busca_dedo(uint64_t id) { for (int i = 0; i < ndedos; i++) if (dedos[i].id == id) return i; return -1; }
static void emitir(const unsigned char *b, size_t n) {
#ifdef PRUEBA
  for (size_t i = 0; i < n; i++) printf("%02x", b[i]);
  printf("\n");
#else
  if (canal >= 0 && !canal_roto && send(canal, b, n, MSG_NOSIGNAL) != (ssize_t)n) canal_roto = 1; // se reabrirá
#endif
}
static void enviar(int accion, uint64_t id, double x, double y) {
  unsigned char b[32] = {0};
  int px = (int)(limite(x * ancho, 0, ancho - 1) + 0.5), py = (int)(limite(y * alto, 0, alto - 1) + 0.5);
  b[0] = 2; b[1] = (unsigned char)accion;
  for (int i = 0; i < 8; i++) b[2 + i] = (unsigned char)(id >> (56 - 8 * i));
  for (int i = 0; i < 4; i++) { b[10 + i] = (unsigned char)(px >> (24 - 8 * i)); b[14 + i] = (unsigned char)(py >> (24 - 8 * i)); }
  b[18] = (unsigned char)(ancho >> 8); b[19] = (unsigned char)ancho; b[20] = (unsigned char)(alto >> 8); b[21] = (unsigned char)alto;
  if (accion != ARRIBA) { b[22] = 0xff; b[23] = 0xff; }
  emitir(b, sizeof b);
}
static void tocar(int accion, uint64_t id, double x, double y) {
  int i = busca_dedo(id);
  if (accion == ARRIBA) { if (i < 0) return; x = dedos[i].x; y = dedos[i].y; dedos[i] = dedos[--ndedos]; enviar(ARRIBA, id, x, y); return; }
  if (accion == MOVER) { if (i < 0) return; dedos[i].x = x; dedos[i].y = y; enviar(MOVER, id, x, y); return; }
  if (i >= 0) { dedos[i].x = x; dedos[i].y = y; enviar(MOVER, id, x, y); return; }
  if (ndedos >= MAX_DEDOS) return;
  dedos[ndedos].id = id; dedos[ndedos].x = x; dedos[ndedos].y = y; ndedos++;
  enviar(ABAJO, id, x, y);
}
static uint64_t dedo_de(int c, int punto) { return (uint64_t)(c + 1) * DEDOS_POR_CONTROL + punto; }

// ---------- tareas con retraso (arranque de la palanca, macros, vuelta de la mira, pulsos) ----------
static void luego(int ms, int tipo, int control, int paso, int turno) {
  if (ntareas >= MAX_TAREAS) return;
  tareas[ntareas++] = (Tarea){ ahora() + ms, tipo, control, paso, turno };
}

// ---------- palanca ----------
// El dedo se apoya en el centro y espera ahí un cuadro del juego antes de salir: si apoyarlo y llevarlo al borde caen en el
// mismo cuadro, el juego toma el borde como centro y el personaje no se mueve. Al soltar vuelve al centro y se levanta un
// poco después: si se pulsa otra dirección enseguida, sale desde ahí sin apoyarse de nuevo.
static const double RAMPA[] = { 0.6, 1.0 };
#define RAMPA_MS 8
#define SALIDA_MS 90
static void soltar_palanca(int c) {
  Control *p = &controles[c];
  p->saliendo = 0;
  if (!p->activa) return;
  p->activa = 0; p->lista = 0;
  tocar(ARRIBA, dedo_de(c, 0), p->ax, p->ay);
}
static void ir_palanca(int c, double x, double y) {
  Control *p = &controles[c];
  p->ox = x; p->oy = y;
  if (p->lista) { p->ax = x; p->ay = y; tocar(MOVER, dedo_de(c, 0), x, y); } // si aún arranca, ya va hacia el sitio nuevo
}
/** De dos direcciones contrarias manda la última pulsada. */
static int gana(int una, int otra) { int a = esta(una), b = esta(otra); return a != b ? a - b : !a ? 0 : orden_de[una] > orden_de[otra] ? 1 : -1; }
static void mover_palancas(void) {
  for (int c = 0; c < ncontroles; c++) {
    Control *p = &controles[c];
    if (p->tipo != PALANCA) continue;
    int dx = gana(p->derecha, p->izquierda), dy = gana(p->abajo, p->arriba);
    if (!dx && !dy) {
      if (!p->activa || p->saliendo) continue;
      static int salidas;
      ir_palanca(c, p->x, p->y);
      p->saliendo = ++salidas;
      luego(SALIDA_MS, T_SALIDA, c, 0, p->saliendo);
      continue;
    }
    p->saliendo = 0;
    double largo = dx && dy ? 1.41421356 : 1.0, proporcion = (double)alto / ancho;
    double x = p->x + dx / largo * p->radio * proporcion, y = p->y + dy / largo * p->radio;
    if (p->activa && p->ox == x && p->oy == y) continue;
    if (p->activa) { ir_palanca(c, x, y); continue; }
    p->ox = x; p->oy = y; p->activa = 1; p->lista = 0; p->ax = p->x; p->ay = p->y; p->turno++;
    tocar(ABAJO, dedo_de(c, 0), p->x, p->y);
    luego(CUADRO_MS, T_PALANCA, c, 0, p->turno);
  }
}
static void paso_palanca(Tarea *t) {
  Control *p = &controles[t->control];
  if (!p->activa || p->turno != t->turno) return;
  double f = RAMPA[t->paso];
  p->ax = p->x + (p->ox - p->x) * f; p->ay = p->y + (p->oy - p->y) * f;
  tocar(MOVER, dedo_de(t->control, 0), p->ax, p->ay);
  if (t->paso + 1 < 2) luego(RAMPA_MS, T_PALANCA, t->control, t->paso + 1, t->turno); else p->lista = 1;
}

// ---------- botones y macros ----------
#define TOQUE_MS 35
static void punto(Control *b, int n, double *x, double *y) { if (n == 0) { *x = b->x; *y = b->y; } else { *x = b->px[n - 1]; *y = b->py[n - 1]; } }
static int npuntos(Control *b) { return b->tipo == MACRO ? b->npuntos + 1 : 1; }
// Macro «uno tras otro». paso par = apoyar el punto paso/2; paso impar = levantarlo.
static void paso_macro(Tarea *t) {
  int c = t->control; Control *b = &controles[c];
  if (b->turno != t->turno) return;
  int n = t->paso / 2; double x, y; punto(b, n, &x, &y);
  if (t->paso % 2 == 0) {
    if (!b->viva) { b->corriendo = 0; return; }
    tocar(ABAJO, dedo_de(c, n), x, y);
    luego(TOQUE_MS, T_MACRO, c, t->paso + 1, t->turno);
    return;
  }
  tocar(ARRIBA, dedo_de(c, n), x, y);
  if (n + 1 < npuntos(b)) { luego(b->pausa, T_MACRO, c, t->paso + 1, t->turno); return; }
  if (b->viva && b->repetir && b->pulsado) luego(b->pausa, T_MACRO, c, 0, t->turno); else b->corriendo = 0;
}
static void boton(int c, int abajo) {
  Control *b = &controles[c];
  if (b->pulsado == abajo) return;
  b->pulsado = abajo;
  if (b->tipo == MACRO && b->secuencia) {
    if (abajo && !b->corriendo) { b->corriendo = 1; b->viva = 1; b->turno++; luego(0, T_MACRO, c, 0, b->turno); }
    return;
  }
  for (int n = 0; n < npuntos(b); n++) { double x, y; punto(b, n, &x, &y); tocar(abajo ? ABAJO : ARRIBA, dedo_de(c, n), x, y); }
}
static void por_tecla(int tecla, int abajo) {
  for (int c = 0; c < ncontroles; c++) if ((controles[c].tipo == TOQUE || controles[c].tipo == MACRO) && controles[c].tecla == tecla && tecla) boton(c, abajo);
}

// ---------- mira ----------
// Cómo se evitan los tirones:
// - Se envía como mucho un movimiento cada MIRA_CADA_MS, sumando lo que llegó entre medias. Un mouse de juego manda
//   hasta 1000 avisos por segundo; inyectarlos uno a uno atasca a Android y la cámara avanza a saltos.
// - El dedo recorre toda la pantalla antes de tener que volver al centro, y si el mouse se detiene aprovecha para volver
//   en ese momento, cuando no se nota.
// - Al volver, la pausa dura más que un cuadro del juego y el dedo nuevo lleva otro número: así el juego no confunde la
//   vuelta con un arrastre hacia atrás. Lo que se mueva el mouse mientras tanto se guarda y se aplica después.
#define MIRA_CADA_MS 7        // unos 140 por segundo, como una pantalla táctil: más solo le quita cuadros al juego
#define MIRA_PAUSA_MS 20
#define MIRA_ASIENTO_MS 20
#define MIRA_REPARTO 5         // en cuántos envíos se reparte lo que se movió el mouse durante la vuelta
#define MIRA_REPOSO_MS 160
#define MIRA_REPOSO_LEJOS 0.14
#define MIRA_MIN_X 0.03
#define MIRA_MAX_X 0.97
#define MIRA_MIN_Y 0.05
#define MIRA_MAX_Y 0.95
static int64_t mira_enviada;
static int mira_programada, reposo_programado, mira_vez, reparto;
static unsigned semilla = 12345;
static double azar(void) { semilla = semilla * 1103515245u + 12345u; return ((semilla >> 16) & 0x7fff) / 32768.0 - 0.5; }
static uint64_t dedo_mira(void) { return dedo_de(indice_mira, mira_vez); }
/** Apoya el dedo de la mira; con dirección, corrido hacia ella para tener más recorrido, sin caer sobre otro control. */
static void apoyar_mira(int sx, int sy) {
  if (indice_mira < 0) return;
  Control *m = &controles[indice_mira];
  if (m->activa) return;
  double x = m->x, y = m->y, prop = (double)ancho / alto;
  static const double PARTES[] = { 1, 0.66, 0.33 };
  for (int i = 0; (sx || sy) && i < 3; i++) {
    double nx = m->x + sx * 0.14 * PARTES[i], ny = m->y + sy * 0.20 * PARTES[i]; int libre = nx >= (m->x >= 0.5 ? 0.52 : 0.04) && nx <= 0.94 && ny >= 0.10 && ny <= 0.88;
    for (int c = 0; c < ncontroles && libre; c++) if (c != indice_mira) { double lx = (controles[c].x - nx) * prop, ly = controles[c].y - ny, d = 0.09 + controles[c].radio; if (lx * lx + ly * ly < d * d) libre = 0; }
    if (libre) { x = nx; y = ny; break; }
  }
  m->activa = 1; mira_vez = !mira_vez;
  m->ax = limite(x + azar() * 0.006, MIRA_MIN_X, MIRA_MAX_X); m->ay = limite(y + azar() * 0.006, MIRA_MIN_Y, MIRA_MAX_Y); // un punto apenas distinto cada vez
  tocar(ABAJO, dedo_mira(), m->ax, m->ay);
}
static void empezar_mira(void) { apoyar_mira(0, 0); }
static void soltar_mira(void) {
  if (indice_mira < 0) return;
  Control *m = &controles[indice_mira];
  if (!m->activa) return;
  m->activa = 0;
  tocar(ARRIBA, dedo_mira(), m->ax, m->ay);
}
static void recentrar(void) { soltar_mira(); recentrando = 1; luego(MIRA_PAUSA_MS, T_MIRA, 0, 0, 0); }
/** Qué parte de un avance `d` desde `v` cabe sin salirse de [a, b]: de 0 a 1. */
static double cabe(double v, double d, double a, double b) { return v + d > b ? (d > 0 ? limite((b - v) / d, 0, 1) : 1) : v + d < a ? (d < 0 ? limite((a - v) / d, 0, 1) : 1) : 1; }
static void enviar_mira(void) {
  if (indice_mira < 0 || !apuntando || !activo || recentrando || (pend_x == 0 && pend_y == 0)) return;
  int64_t t = ahora();
  if (t - mira_enviada < MIRA_CADA_MS) { // aún es pronto: saldrá sumado en el siguiente envío
    if (!mira_programada) { mira_programada = 1; luego((int)(MIRA_CADA_MS - (t - mira_enviada)), T_ENVIO, 0, 0, 0); }
    return;
  }
  mira_enviada = t;
  Control *m = &controles[indice_mira];
  empezar_mira();
  // 1280 cuentas del mouse recorren la pantalla de lado a lado con la sensibilidad al 50 %.
  double parte = reparto > 1 ? 1.0 / reparto : 1, mx = pend_x * parte, my = pend_y * parte;
  if (reparto) reparto--;
  double dx = mx / 1280.0 * (m->sx / 50.0);
  double dy = my / 1280.0 * ((double)ancho / alto) * (m->sy / 50.0) * (m->invertir ? -1 : 1);
  double fx = cabe(m->ax, dx, MIRA_MIN_X, MIRA_MAX_X), fy = cabe(m->ay, dy, MIRA_MIN_Y, MIRA_MAX_Y), f = fx < fy ? fx : fy;
  m->ax = limite(m->ax + dx * f, MIRA_MIN_X, MIRA_MAX_X); m->ay = limite(m->ay + dy * f, MIRA_MIN_Y, MIRA_MAX_Y);
  if (f > 0) tocar(MOVER, dedo_mira(), m->ax, m->ay);
  if (parte == 1 && f == 1) pend_x = pend_y = 0; else { pend_x -= mx * f; pend_y -= my * f; }
  if (f < 1) { recentrar(); return; } // el resto se aplica después de volver
  if (parte < 1 && !mira_programada) { mira_programada = 1; luego(MIRA_CADA_MS, T_ENVIO, 0, 0, 0); }
  if (!reposo_programado) { reposo_programado = 1; luego(MIRA_REPOSO_MS, T_REPOSO, 0, 0, 0); }
}
/** El mouse lleva un momento quieto: si el dedo quedó lejos, se devuelve al centro ahora. */
static void reposo(void) {
  reposo_programado = 0;
  if (indice_mira < 0 || !apuntando || !activo || recentrando) return;
  Control *m = &controles[indice_mira];
  int falta = (int)(MIRA_REPOSO_MS - (ahora() - mira_enviada));
  if (falta > 0) { reposo_programado = 1; luego(falta, T_REPOSO, 0, 0, 0); return; }
  for (int c = 0; c < ncontroles; c++) if (controles[c].pulsado) { reposo_programado = 1; luego(MIRA_REPOSO_MS, T_REPOSO, 0, 0, 0); return; } // disparando no se levanta
  double lx = m->ax - m->x, ly = m->ay - m->y;
  if (m->activa && lx * lx + ly * ly > MIRA_REPOSO_LEJOS * MIRA_REPOSO_LEJOS) recentrar();
}

// ---------- cursor propio ----------
#define CURSOR_CADA_MS 8
static double cur_x = 0.5, cur_y = 0.5, cur_vel = 50; // posición de 0 a 1
static int cur_abajo, cur_sucio, cur_programado;
static int64_t cur_enviado;
static void contar_cursor(void) { decir("PUNTERO %d %d %d\n", (int)(cur_x * 10000 + 0.5), (int)(cur_y * 10000 + 0.5), !activo || apuntando ? 0 : cur_abajo ? 2 : 1); }
static void enviar_cursor(int ya) {
  if (!cur_sucio || !activo || apuntando) return;
  int64_t t = ahora();
  if (!ya && t - cur_enviado < CURSOR_CADA_MS) {
    if (!cur_programado) { cur_programado = 1; luego((int)(CURSOR_CADA_MS - (t - cur_enviado)), T_PUNTERO, 0, 0, 0); }
    return;
  }
  cur_enviado = t; cur_sucio = 0;
  if (cur_abajo) tocar(MOVER, DEDO_CURSOR, cur_x, cur_y);
  contar_cursor();
}
static void clic_cursor(int abajo) {
  if (cur_abajo == abajo) return;
  enviar_cursor(1); // el toque cae justo donde se ve el cursor
  cur_abajo = abajo;
  tocar(abajo ? ABAJO : ARRIBA, DEDO_CURSOR, cur_x, cur_y);
  contar_cursor();
}
/** Movimiento del mouse: va a la cámara o al cursor, según el modo. */
static void mover_raton(int dx, int dy) {
  if (!activo) return;
  if (apuntando) { pend_x += dx; pend_y += dy; return; }
  // Con la velocidad al 50 %, 1280 cuentas recorren el lado largo de la pantalla.
  double px = (ancho > alto ? ancho : alto) / 1280.0 * (cur_vel / 50.0);
  cur_x = limite(cur_x + dx * px / ancho, 0, 1); cur_y = limite(cur_y + dy * px / alto, 0, 1); cur_sucio = 1;
}
static void enviar_raton(void) { enviar_mira(); enviar_cursor(0); }
static void desplazar(int direccion) {
  unsigned char b[21] = {0};
  int px = (int)(cur_x * (ancho - 1) + 0.5), py = (int)(cur_y * (alto - 1) + 0.5), v = direccion > 0 ? 2048 : -2048; // 2048: un paso de rueda
  b[0] = 3;
  for (int i = 0; i < 4; i++) { b[1 + i] = (unsigned char)(px >> (24 - 8 * i)); b[5 + i] = (unsigned char)(py >> (24 - 8 * i)); }
  b[9] = (unsigned char)(ancho >> 8); b[10] = (unsigned char)ancho; b[11] = (unsigned char)(alto >> 8); b[12] = (unsigned char)alto;
  b[15] = (unsigned char)((v >> 8) & 0xff); b[16] = (unsigned char)(v & 0xff);
  emitir(b, sizeof b);
}

// ---------- estado general ----------
static void reservas(void);
static void soltar_todo(void) {
  for (int c = 0; c < ncontroles; c++) { controles[c].viva = 0; controles[c].corriendo = 0; controles[c].pulsado = 0; controles[c].activa = 0; controles[c].lista = 0; controles[c].saliendo = 0; controles[c].turno++; }
  while (ndedos > 0) tocar(ARRIBA, dedos[0].id, 0, 0);
  ntareas = 0; recentrando = 0; pend_x = pend_y = 0; mira_programada = reposo_programado = cur_programado = cur_abajo = reparto = 0;
  memset(pulsadas, 0, sizeof pulsadas);
}
static void poner_mira(int si) {
  if (!activo) si = 0; // sin mira en el perfil también vale: apaga el cursor y deja los botones del mouse como teclas
  if (apuntando == si) return;
  if (si && cur_abajo) { cur_abajo = 0; tocar(ARRIBA, DEDO_CURSOR, 0, 0); } // el dedo del cursor no se queda apoyado
  apuntando = si;
  if (si) { pend_x = pend_y = 0; empezar_mira(); }
  else { soltar_mira(); for (int c = BTN_MOUSE; c < BTN_MOUSE + 8; c++) { por_tecla(c, 0); pon(c, 0); } }
  recentrando = 0;
  decir("MIRA %d\n", si);
  contar_cursor();
}

/** Una tecla o un botón del mouse. `valor`: 1 pulsada, 0 soltada. */
static void tecla(int codigo, int valor, int del_mouse) {
  if (codigo <= 0 || codigo >= MAX_TECLA) return;
  if (capturando) { // el clic izquierdo no se captura: hace falta para manejar el editor
    if (valor == 1 && codigo != BTN_LEFT) { capturando = 0; reservas(); decir("TECLA %d\n", codigo); }
    return;
  }
  // Teclas maestras. Las de activar y mostrar las atiende la app, y valen también con el mapeo en pausa.
  if (codigo == tecla_mapeo || codigo == tecla_ver) { if (valor == 1) decir("PEDIDO %s\n", codigo == tecla_mapeo ? "MAPEO" : "VER"); return; }
  if (!activo) return;
  if (codigo == tecla_mira) { // un toque cambia entre cursor y mira; mantenida, cambia solo mientras está pulsada
    static int64_t desde;
    if (valor == 1 && !esta(codigo)) { desde = ahora(); poner_mira(!apuntando); }
    else if (valor == 0 && esta(codigo) && ahora() - desde > MAESTRA_MS) poner_mira(!apuntando);
    pon(codigo, valor);
    return;
  }
  if (del_mouse && !apuntando) { if (codigo == BTN_LEFT) clic_cursor(valor); return; } // con el cursor, el clic es un dedo
  if (valor == esta(codigo)) return;
  pon(codigo, valor);
  por_tecla(codigo, valor);
  mover_palancas();
}
static void rueda(int direccion) {
  int codigo = direccion > 0 ? RUEDA_ARRIBA : RUEDA_ABAJO;
  if (capturando) { capturando = 0; reservas(); decir("TECLA %d\n", codigo); return; }
  // Una maestra también puede ir en la rueda.
  if (codigo == tecla_mapeo || codigo == tecla_ver) { decir("PEDIDO %s\n", codigo == tecla_mapeo ? "MAPEO" : "VER"); return; }
  if (!activo) return;
  if (codigo == tecla_mira) { poner_mira(!apuntando); return; }
  if (!apuntando) { enviar_cursor(1); desplazar(direccion); return; }
  for (int c = 0; c < ncontroles; c++) if ((controles[c].tipo == TOQUE || controles[c].tipo == MACRO) && controles[c].tecla == codigo && !controles[c].pulsado) { boton(c, 1); luego(50, T_PULSO, c, 0, controles[c].turno); }
}
static void correr_tareas(void) {
  int64_t t = ahora();
  for (int i = 0; i < ntareas;) {
    if (tareas[i].cuando > t) { i++; continue; }
    Tarea x = tareas[i]; tareas[i] = tareas[--ntareas];
    if (x.tipo == T_PALANCA) paso_palanca(&x);
    else if (x.tipo == T_SALIDA) { if (controles[x.control].saliendo == x.turno) soltar_palanca(x.control); }
    else if (x.tipo == T_MACRO) paso_macro(&x);
    else if (x.tipo == T_MIRA) { // paso 0: el dedo vuelve a apoyarse; paso 1: ya asentado, sigue el movimiento
      if (!recentrando) { /* se canceló */ }
      else if (!apuntando || !activo) recentrando = 0;
      else if (x.paso == 0) {
        double h = pend_x < 0 ? -pend_x : pend_x, v = pend_y < 0 ? -pend_y : pend_y; int inv = indice_mira >= 0 && controles[indice_mira].invertir ? -1 : 1;
        apoyar_mira(h > 2 && h > v * 0.4 ? (pend_x > 0 ? -1 : 1) : 0, v > 2 && v > h * 0.4 ? (pend_y > 0 ? -1 : 1) * inv : 0);
        luego(MIRA_ASIENTO_MS, T_MIRA, 0, 1, 0); }
      else { recentrando = 0; reparto = MIRA_REPARTO; enviar_mira(); }
    }
    else if (x.tipo == T_ENVIO) { mira_programada = 0; enviar_mira(); }
    else if (x.tipo == T_REPOSO) reposo();
    else if (x.tipo == T_PUNTERO) { cur_programado = 0; enviar_cursor(0); }
    else if (x.tipo == T_PULSO && controles[x.control].turno == x.turno) boton(x.control, 0);
    i = 0; // una tarea puede haber añadido o quitado otras
  }
}
static int espera(void) {
  int64_t t = ahora(), m = 1000;
  for (int i = 0; i < ntareas; i++) if (tareas[i].cuando - t < m) m = tareas[i].cuando - t;
  return m < 0 ? 0 : (int)m;
}

// ---------- órdenes de la app ----------
static void activar(int si);
static Control nuevo[MAX_CONTROLES];
static int nnuevos, esperados = -1;
static void aplicar_perfil(void) {
  poner_mira(0); soltar_todo();
  memcpy(controles, nuevo, sizeof(Control) * nnuevos); ncontroles = nnuevos; indice_mira = -1;
  for (int c = 0; c < ncontroles; c++) if (controles[c].tipo == MIRA && indice_mira < 0) indice_mira = c;
  decir("PERFIL %d\n", ncontroles);
}
/** Lee una orden. Devuelve 0 si pide salir. */
static int orden(char *l) {
  double a[8]; int n[8];
  if (esperados > 0) { // líneas de un perfil: T x y tecla | P x y radio arriba abajo izq der | M x y sx sy invertir | C x y tecla secuencia pausa repetir n x1 y1 …
    Control *c = &nuevo[nnuevos]; memset(c, 0, sizeof *c);
    char tipo = l[0]; int leido = 0, ok = 0;
    if (tipo == 'T' && sscanf(l + 1, "%lf %lf %d", &a[0], &a[1], &n[0]) == 3) { c->tipo = TOQUE; c->tecla = n[0]; ok = 1; }
    else if (tipo == 'P' && sscanf(l + 1, "%lf %lf %lf %d %d %d %d", &a[0], &a[1], &a[2], &n[0], &n[1], &n[2], &n[3]) == 7) { c->tipo = PALANCA; c->radio = limite(a[2], 0.02, 0.4); c->arriba = n[0]; c->abajo = n[1]; c->izquierda = n[2]; c->derecha = n[3]; ok = 1; }
    else if (tipo == 'M' && sscanf(l + 1, "%lf %lf %lf %lf %d", &a[0], &a[1], &a[2], &a[3], &n[0]) == 5) { c->tipo = MIRA; c->sx = limite(a[2], 1, 400); c->sy = limite(a[3], 1, 400); c->invertir = n[0] != 0; ok = 1; }
    else if (tipo == 'C' && sscanf(l + 1, "%lf %lf %d %d %d %d %d%n", &a[0], &a[1], &n[0], &n[1], &n[2], &n[3], &n[4], &leido) == 7) {
      c->tipo = MACRO; c->tecla = n[0]; c->secuencia = n[1] != 0; c->pausa = (int)limite(n[2], 20, 2000); c->repetir = n[3] != 0;
      char *p = l + 1 + leido; int total = n[4] < 0 ? 0 : n[4] > MAX_PUNTOS ? MAX_PUNTOS : n[4];
      for (int i = 0; i < total; i++) { int mas = 0; if (sscanf(p, "%lf %lf%n", &a[2], &a[3], &mas) != 2) break; c->px[c->npuntos] = limite(a[2], 0, 1); c->py[c->npuntos] = limite(a[3], 0, 1); c->npuntos++; p += mas; }
      ok = 1;
    }
    if (ok) { c->x = limite(a[0], 0, 1); c->y = limite(a[1], 0, 1); if (nnuevos < MAX_CONTROLES - 1) nnuevos++; }
    if (--esperados == 0) { esperados = -1; aplicar_perfil(); }
    return 1;
  }
  if (sscanf(l, "PERFIL %d", &n[0]) == 1) { nnuevos = 0; esperados = n[0] < 0 ? 0 : n[0] > MAX_CONTROLES ? MAX_CONTROLES : n[0]; if (esperados == 0) { esperados = -1; aplicar_perfil(); } }
  else if (sscanf(l, "PANTALLA %d %d", &n[0], &n[1]) == 2 && n[0] > 0 && n[1] > 0 && n[0] < 20000 && n[1] < 20000) { if (n[0] != ancho || n[1] != alto) { poner_mira(0); soltar_todo(); ancho = n[0]; alto = n[1]; } }
  else if (sscanf(l, "MAESTRAS %d %d %d", &n[0], &n[1], &n[2]) == 3) { tecla_mira = n[0]; tecla_mapeo = n[1]; tecla_ver = n[2]; }
  else if (sscanf(l, "VELOCIDAD %d", &n[0]) == 1) cur_vel = limite(n[0], 5, 300);
  else if (sscanf(l, "ACTIVO %d", &n[0]) == 1) activar(n[0] != 0);
  else if (!strncmp(l, "CAPTURA", 7)) { capturando = 1; reservas(); }
  else if (!strncmp(l, "NOCAPTURA", 9)) { capturando = 0; reservas(); }
  else if (!strncmp(l, "MIRA", 4) && sscanf(l, "MIRA %d", &n[0]) == 1) poner_mira(n[0] != 0);
  else if (!strncmp(l, "SALIR", 5)) return 0;
  return 1;
}

#ifdef PRUEBA
// ======================= modo de prueba =======================
static void reservas(void) {}
static void activar(int si) { if (activo == si) return; if (!si) { poner_mira(0); soltar_todo(); } activo = si; printf("# ACTIVO %d\n", si); contar_cursor(); }
static void durante(int ms) { int64_t fin = ahora() + ms; while (ahora() < fin) { correr_tareas(); usleep(500); } correr_tareas(); }
int main(void) {
  char l[4096]; int a, b;
  setvbuf(stdout, NULL, _IOLBF, 0);
  while (fgets(l, sizeof l, stdin)) {
    if (esperados > 0) { orden(l); continue; }
    if (sscanf(l, "K %d %d", &a, &b) == 2) tecla(a, b, a >= BTN_MOUSE && a < BTN_MOUSE + 8);
    else if (sscanf(l, "R %d %d", &a, &b) == 2) { mover_raton(a, b); enviar_raton(); }
    else if (sscanf(l, "W %d", &a) == 1) rueda(a);
    else if (sscanf(l, "D %d", &a) == 1) durante(a);
    else if (!orden(l)) break;
    correr_tareas();
  }
  activar(0);
  return 0;
}
#else
// ======================= en el celular =======================
#include <sys/prctl.h>
#include <sys/wait.h>
typedef struct { int fd, teclado, mouse, reservado; char ruta[40]; } Entrada;
static Entrada entradas[MAX_ENTRADAS];
static int nentradas;
static char llave[128];

static int bit(const unsigned char *b, int n) { return (b[n / 8] >> (n % 8)) & 1; }
static void reservar(Entrada *e, int si) { if (e->reservado == si) return; if (ioctl(e->fd, EVIOCGRAB, si ? 1 : 0) == 0) e->reservado = si; }
/** Con el mapeo activo, teclado y mouse son del servicio. Al esperar una tecla solo el teclado: el mouse sigue moviendo el editor. */
static void reservas(void) { for (int i = 0; i < nentradas; i++) reservar(&entradas[i], activo || (capturando && !entradas[i].mouse)); }
static void avisar_entradas(void) { int t = 0, m = 0; for (int i = 0; i < nentradas; i++) { t += entradas[i].teclado; m += entradas[i].mouse; } decir("ENTRADAS %d %d\n", t, m); }
static void activar(int si) {
  if (activo == si) return;
  if (!si) { poner_mira(0); soltar_todo(); }
  activo = si;
  reservas();
  decir("ACTIVO %d\n", si);
  contar_cursor();
}
/** Busca teclados y mouses nuevos en /dev/input. */
#include <sys/stat.h>
// Lo que ya se miró y no es teclado ni mouse no se vuelve a abrir: abrir cada dos segundos la pantalla táctil o los
// sensores del celular puede costar varios milisegundos y se notaría como un tirón.
static struct { ino_t nodo; time_t cuando; long nano; } descartada[64];
static void buscar_entradas(void) {
  int cambio = 0;
  for (int n = 0; n < 64 && nentradas < MAX_ENTRADAS; n++) {
    char ruta[40]; snprintf(ruta, sizeof ruta, "/dev/input/event%d", n);
    int ya = 0; for (int i = 0; i < nentradas; i++) if (!strcmp(entradas[i].ruta, ruta)) ya = 1;
    if (ya) continue;
    struct stat st;
    if (stat(ruta, &st)) { descartada[n].nodo = 0; continue; }
    if (descartada[n].nodo == st.st_ino && descartada[n].cuando == st.st_ctim.tv_sec && descartada[n].nano == st.st_ctim.tv_nsec) continue;
    int fd = open(ruta, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) continue;
    unsigned char ev[EV_MAX / 8 + 1] = {0}, teclas[KEY_MAX / 8 + 1] = {0}, rel[REL_MAX / 8 + 1] = {0}, ab[ABS_MAX / 8 + 1] = {0};
    ioctl(fd, EVIOCGBIT(0, sizeof ev), ev);
    if (bit(ev, EV_KEY)) ioctl(fd, EVIOCGBIT(EV_KEY, sizeof teclas), teclas);
    if (bit(ev, EV_REL)) ioctl(fd, EVIOCGBIT(EV_REL, sizeof rel), rel);
    if (bit(ev, EV_ABS)) ioctl(fd, EVIOCGBIT(EV_ABS, sizeof ab), ab);
    int teclado = bit(teclas, KEY_Q) && bit(teclas, KEY_W) && bit(teclas, KEY_SPACE);
    int mouse = bit(rel, REL_X) && bit(rel, REL_Y) && bit(teclas, BTN_LEFT);
    int tactil = bit(teclas, BTN_TOUCH) || bit(ab, ABS_MT_POSITION_X); // la pantalla del celular no se toca nunca
    if ((!teclado && !mouse) || tactil) { close(fd); descartada[n].nodo = st.st_ino; descartada[n].cuando = st.st_ctim.tv_sec; descartada[n].nano = st.st_ctim.tv_nsec; continue; }
    Entrada *e = &entradas[nentradas++]; memset(e, 0, sizeof *e);
    e->fd = fd; e->teclado = teclado; e->mouse = mouse; snprintf(e->ruta, sizeof e->ruta, "%s", ruta);
    cambio = 1;
  }
  if (cambio) { reservas(); avisar_entradas(); }
}
static void quitar_entrada(int i) {
  close(entradas[i].fd); entradas[i] = entradas[--nentradas];
  // Lo que estuviera pulsado en ese aparato ya no se va a soltar: se levanta todo.
  if (activo) { poner_mira(0); soltar_todo(); }
  avisar_entradas();
}
static void leer_entrada(int i) {
  struct input_event ev[64];
  int fd = entradas[i].fd;
  for (;;) {
    if (i >= nentradas || entradas[i].fd != fd) return;
    ssize_t n = read(fd, ev, sizeof ev);
    if (n < 0 && (errno == EAGAIN || errno == EINTR)) return;
    if (n <= 0) { quitar_entrada(i); return; } // se desconectó
    for (size_t k = 0; k < n / sizeof ev[0]; k++) {
      struct input_event *e = &ev[k];
      if (e->type == EV_KEY) { if (e->value != 2) tecla(e->code, e->value, e->code >= BTN_MOUSE && e->code < BTN_MOUSE + 8); }
      else if (e->type == EV_REL) {
        if (e->code == REL_WHEEL) rueda(e->value);
        else if (e->code == REL_X) mover_raton(e->value, 0);
        else if (e->code == REL_Y) mover_raton(0, e->value);
      } else if (e->type == EV_SYN) enviar_raton();
    }
  }
}

// ---------- scrcpy-server ----------
static pid_t servidor;
static void parar_servidor(void) {
  if (canal >= 0) { close(canal); canal = -1; }
  if (servidor > 0) { kill(servidor, SIGTERM); usleep(150000); kill(servidor, SIGKILL); waitpid(servidor, NULL, 0); servidor = 0; }
}
/** Arranca scrcpy-server (solo su canal de control) y se conecta a él. */
static int abrir_canal(const char *dir) {
  parar_servidor();
  unsigned scid = ((unsigned)ahora() * 2654435761u ^ (unsigned)getpid() * 40503u) & 0x7fffffff;
  servidor = fork();
  if (servidor == 0) {
    prctl(PR_SET_PDEATHSIG, SIGKILL); // si el servicio muere, scrcpy-server también
    char clases[300], id[32];
    snprintf(clases, sizeof clases, "%s/scrcpy-server.jar", dir); setenv("CLASSPATH", clases, 1);
    snprintf(id, sizeof id, "scid=%08x", scid);
    execl(APP_PROCESS, "app_process", "/", "com.genymobile.scrcpy.Server", VERSION_SCRCPY, id, "log_level=warn", "video=false", "audio=false",
          "control=true", "tunnel_forward=true", "cleanup=false", "send_device_meta=false", "send_dummy_byte=false", "power_on=false", "clipboard_autosync=false", (char *)NULL);
    _exit(127);
  }
  if (servidor < 0) { servidor = 0; return -1; }
  char nombre[32]; snprintf(nombre, sizeof nombre, "scrcpy_%08x", scid);
  struct sockaddr_un d; memset(&d, 0, sizeof d); d.sun_family = AF_UNIX;
  size_t largo = strlen(nombre);
  memcpy(d.sun_path + 1, nombre, largo); // el primer byte a cero: nombre abstracto, como el que abre scrcpy-server
  for (int i = 0; i < 100 && !salir; i++) {
    if (waitpid(servidor, NULL, WNOHANG) == servidor) { servidor = 0; return -1; } // no arrancó
    int s = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (s >= 0 && connect(s, (struct sockaddr *)&d, (socklen_t)(offsetof(struct sockaddr_un, sun_path) + 1 + largo)) == 0) { canal = s; canal_roto = 0; return 0; }
    if (s >= 0) close(s);
    usleep(100000);
  }
  parar_servidor();
  return -1;
}

// ---------- la app ----------
static void al_terminar(int s) { (void)s; salir = 1; }
static void cerrar_cliente(int i) { close(clientes[i]); clientes[i] = 0; autorizado[i] = 0; largo_cliente[i] = 0; }
static int hay_clientes(void) { for (int i = 0; i < MAX_CLIENTES; i++) if (clientes[i] > 0 && autorizado[i]) return 1; return 0; }
static void leer_cliente(int i) {
  char *b = entrada_cliente[i];
  ssize_t n = recv(clientes[i], b + largo_cliente[i], sizeof entrada_cliente[i] - 1 - largo_cliente[i], 0);
  if (n < 0 && (errno == EAGAIN || errno == EINTR)) return;
  if (n <= 0) { // sin la app, el teclado vuelve a Android
    cerrar_cliente(i);
    if (!hay_clientes()) { esperados = -1; capturando = 0; activar(0); reservas(); }
    return;
  }
  largo_cliente[i] += n; b[largo_cliente[i]] = 0;
  char *l = b, *fin;
  while ((fin = strchr(l, '\n'))) {
    *fin = 0;
    if (!autorizado[i]) { // lo primero que debe decir la app es la llave que ella misma generó
      if (!strncmp(l, "LLAVE ", 6) && *llave && !strcmp(l + 6, llave)) { autorizado[i] = 1; decir("HOLA " VERSION "\n"); avisar_entradas(); decir("ACTIVO %d\n", activo); contar_cursor(); }
      else { cerrar_cliente(i); return; }
    } else if (!orden(l)) { salir = 1; return; }
    l = fin + 1;
  }
  largo_cliente[i] = (int)strlen(l); memmove(b, l, largo_cliente[i] + 1);
  if (largo_cliente[i] >= (int)sizeof entrada_cliente[i] - 2) cerrar_cliente(i); // una línea imposible de larga
}
int main(int n, char **arg) {
  if (n < 3) { fprintf(stderr, "uso: servicio <carpeta> <puerto>\n"); return 2; }
  const char *dir = arg[1]; int puerto = atoi(arg[2]);
  char ruta[300];
  snprintf(ruta, sizeof ruta, "%s/llave", dir);
  FILE *f = fopen(ruta, "r");
  if (f) { if (fgets(llave, sizeof llave, f)) llave[strcspn(llave, "\r\n")] = 0; fclose(f); }
  if (strlen(llave) < 16) { printf("Abre una vez la app Mobilador USB en el celular y vuelve a activar.\n"); return 1; }

  // El servicio sigue de fondo aunque se cierre la consola o se desconecte el cable.
  int tubo[2];
  if (pipe2(tubo, O_CLOEXEC)) return 1;
  pid_t hijo = fork();
  if (hijo < 0) return 1;
  if (hijo > 0) {
    close(tubo[1]);
    char dicho[400]; ssize_t leido = read(tubo[0], dicho, sizeof dicho - 1);
    if (leido <= 0) { printf("El servicio no arrancó.\n"); return 1; }
    dicho[leido] = 0; fputs(dicho, stdout);
    return strncmp(dicho, "Mobilador USB activado", 22) ? 1 : 0;
  }
  close(tubo[0]);
  setsid();
  signal(SIGTERM, al_terminar); signal(SIGINT, al_terminar); signal(SIGHUP, SIG_IGN); signal(SIGPIPE, SIG_IGN);
  int nada = open("/dev/null", O_RDWR);
  if (nada >= 0) { dup2(nada, 0); dup2(nada, 1); dup2(nada, 2); if (nada > 2) close(nada); }
#define CONTAR(texto) do { (void)!write(tubo[1], texto, strlen(texto)); close(tubo[1]); } while (0)

  int escucha = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0), uno = 1, atado = -1;
  setsockopt(escucha, SOL_SOCKET, SO_REUSEADDR, &uno, sizeof uno);
  struct sockaddr_in d = { .sin_family = AF_INET, .sin_port = htons((uint16_t)puerto), .sin_addr = { htonl(INADDR_LOOPBACK) } }; // solo desde el propio celular
  for (int i = 0; i < 20 && atado; i++) { atado = bind(escucha, (struct sockaddr *)&d, sizeof d); if (atado) usleep(150000); } // el anterior puede estar cerrándose
  if (atado || listen(escucha, 4)) { CONTAR("El servicio ya estaba en marcha y no se pudo reemplazar. Reinicia el celular y vuelve a activar.\n"); return 1; }
  if (abrir_canal(dir)) { CONTAR("No se pudo arrancar el control táctil. En Xiaomi, Redmi y POCO activa también Depuración USB (ajustes de seguridad) en Opciones de desarrollador.\n"); return 1; }
  snprintf(ruta, sizeof ruta, "%s/pid", dir);
  if ((f = fopen(ruta, "w"))) { fprintf(f, "%d\n", (int)getpid()); fclose(f); }
  CONTAR("Mobilador USB activado. Ya puedes abrir la app en el celular.\n");

  int64_t ultima_busqueda = 0; int caidas = 0;
  while (!salir) {
    if (canal_roto || canal < 0) { // scrcpy-server se cayó: se levanta otro y se sigue
      ndedos = 0; poner_mira(0); soltar_todo();
      if (abrir_canal(dir)) { if (++caidas > 30) break; sleep(2); continue; }
    }
    if (ahora() - ultima_busqueda > 2000) { buscar_entradas(); ultima_busqueda = ahora(); }
    struct pollfd p[2 + MAX_CLIENTES + MAX_ENTRADAS]; int np = 0;
    p[np++] = (struct pollfd){ escucha, POLLIN, 0 };
    p[np++] = (struct pollfd){ canal, POLLIN, 0 };
    int base_clientes = np;
    for (int i = 0; i < MAX_CLIENTES; i++) p[np++] = (struct pollfd){ clientes[i] > 0 ? clientes[i] : -1, POLLIN, 0 };
    int base_entradas = np, cuantas = nentradas, descriptores[MAX_ENTRADAS];
    for (int i = 0; i < cuantas; i++) { descriptores[i] = entradas[i].fd; p[np++] = (struct pollfd){ entradas[i].fd, POLLIN, 0 }; }
    if (poll(p, np, espera()) < 0 && errno != EINTR) break;
    if (p[1].revents & (POLLHUP | POLLERR)) canal_roto = 1;
    else if (p[1].revents & POLLIN) { char tira[512]; if (recv(canal, tira, sizeof tira, MSG_DONTWAIT) == 0) canal_roto = 1; } // lo que cuenta scrcpy-server no hace falta
    // Al leer un aparato puede quitarse de la lista: cada uno se busca por su descriptor.
    for (int i = 0; i < cuantas; i++) if (p[base_entradas + i].revents) for (int k = 0; k < nentradas; k++) if (entradas[k].fd == descriptores[i]) { leer_entrada(k); break; }
    correr_tareas();
    for (int i = 0; i < MAX_CLIENTES; i++) if (clientes[i] > 0 && p[base_clientes + i].revents) leer_cliente(i);
    if (p[0].revents & POLLIN) {
      int c = accept4(escucha, NULL, NULL, SOCK_CLOEXEC | SOCK_NONBLOCK), puesto = 0;
      if (c >= 0) { setsockopt(c, IPPROTO_TCP, TCP_NODELAY, &uno, sizeof uno); for (int i = 0; i < MAX_CLIENTES && !puesto; i++) if (clientes[i] <= 0) { clientes[i] = c; autorizado[i] = 0; largo_cliente[i] = 0; puesto = 1; } if (!puesto) close(c); }
    }
  }
  activar(0);                     // levanta los dedos…
  for (int i = 0; i < nentradas; i++) reservar(&entradas[i], 0); // …y devuelve teclado y mouse a Android
  parar_servidor();
  unlink(ruta);
  return 0;
}
#endif
