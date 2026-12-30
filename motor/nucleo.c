#include "nucleo.h"
#include <math.h>
#include <string.h>

enum { SALIDA_MS = 90, RAMPA_MS = 8, GESTO_MS = 12, PASOS = 6, PULSO_MS = 50 };
#define MIRA_CUENTAS 1000.0 // cuentas del mouse que recorren la pantalla con la sensibilidad al 50 %
#define NUNCA 1e300
// Lo que un juego ignora de un dedo recién apoyado, hasta que lo da por arrastrado. En píxeles del celular.
#define ARRANQUE 12.0
// Hasta dónde puede alejarse el dedo de la cámara, en píxeles: así sus coordenadas caben en 16 bits.
#define LEJOS 28000.0

static double entre(double v, double a, double b) { return v < a ? a : v > b ? b : v; }
/** Lo que dura un cuadro del juego, con un poco de margen. */
static double cuadro(const Nucleo *n) { return entre(1150.0 / (n->fps > 0 ? n->fps : 60), 18, 40); }
static void tocar(Nucleo *n, int accion, int id, double x, double y) { n->salida(n->dato, accion, id, x, y); }

void nu_iniciar(Nucleo *n, Salida salida, void *dato) {
  memset(n, 0, sizeof *n);
  n->salida = salida; n->dato = dato; n->proporcion = 16.0 / 9; n->ancho = 1920; n->fps = 60; n->intervalo = 4; n->mira = -1; n->ultimoEnvio = -NUNCA;
}
int nu_indice(Nucleo *n, const char *nombre) {
  if (!nombre || !*nombre || !strcmp(nombre, "-")) return -1;
  for (int i = 0; i < n->nt; i++) if (!strcmp(n->tecla[i], nombre)) return i;
  if (n->nt >= MAX_TECLAS || strlen(nombre) >= LARGO_TECLA) return -1;
  strcpy(n->tecla[n->nt], nombre); n->abajo[n->nt] = 0; n->soltarEn[n->nt] = NUNCA;
  return n->nt++;
}
Control *nu_nuevo(Nucleo *n, int tipo, int id) {
  if (n->nc >= MAX_CONTROLES || (tipo == T_MIRA && n->mira >= 0)) return NULL;
  Control *c = &n->c[n->nc];
  memset(c, 0, sizeof *c);
  c->tipo = tipo; c->id = id; c->np = 1; c->veces = 8; c->pausa = 80; c->sx = c->sy = 50; c->radio = 10;
  c->tecla = c->acercar = c->alejar = -1; for (int i = 0; i < 4; i++) c->lado[i] = -1;
  c->cuando = c->salida = NUNCA;
  if (tipo == T_MIRA) n->mira = n->nc;
  n->nc++;
  return c;
}

// ---------- dedos de un gesto ----------
static void poner(Nucleo *n, Control *c, int k, double x, double y) {
  tocar(n, c->apoyados >> k & 1 ? MOVER : APOYAR, c->id + k, x, y);
  c->apoyados |= 1 << k;
  if (k) { c->ox = x; c->oy = y; } else { c->px = x; c->py = y; }
}
static void quitar(Nucleo *n, Control *c, int k) {
  if (!(c->apoyados >> k & 1)) return;
  c->apoyados &= ~(1 << k);
  tocar(n, LEVANTAR, c->id + k, k ? c->ox : c->px, k ? c->oy : c->py);
}

// ---------- palanca ----------
// El dedo espera en el centro un cuadro del juego antes de salir: si apoyarlo y moverlo caen en el mismo cuadro, el juego
// toma el sitio nuevo como centro y el personaje no camina. Al soltar vuelve al centro y se levanta un poco después.
// fase: 0 suelta, 1 esperando en el centro, 2 a medio camino, 3 en su sitio.
static int gana(const Nucleo *n, int una, int otra) { // de dos contrarias manda la última pulsada
  int a = una >= 0 ? n->abajo[una] : 0, b = otra >= 0 ? n->abajo[otra] : 0;
  return a == b ? 0 : a > b ? 1 : -1;
}
static void palanca(Nucleo *n, Control *c, double t) {
  int dx = gana(n, c->lado[3], c->lado[2]), dy = gana(n, c->lado[1], c->lado[0]);
  double x = c->x, y = c->y;
  if (dx || dy) {
    double largo = hypot(dx, dy);
    x += dx / largo * c->radio / n->proporcion; y += dy / largo * c->radio;
    c->salida = NUNCA;
  } else { if (!c->fase) return; if (c->salida == NUNCA) c->salida = t + SALIDA_MS; }
  if (c->fase && c->ox == x && c->oy == y) return;
  c->ox = x; c->oy = y;
  if (!c->fase) { c->fase = 1; c->px = c->x; c->py = c->y; c->cuando = t + cuadro(n); tocar(n, APOYAR, c->id, c->x, c->y); }
  else if (c->fase == 3) { c->px = x; c->py = y; tocar(n, MOVER, c->id, x, y); }
}
static void palancaTiempo(Nucleo *n, Control *c, double t) {
  if (c->fase && c->salida <= t) { c->fase = 0; c->salida = c->cuando = NUNCA; tocar(n, LEVANTAR, c->id, c->px, c->py); return; }
  if (c->cuando > t) return;
  double f = c->fase == 1 ? 0.6 : 1;
  c->px = c->x + (c->ox - c->x) * f; c->py = c->y + (c->oy - c->y) * f;
  tocar(n, MOVER, c->id, c->px, c->py);
  c->cuando = c->fase == 1 ? t + RAMPA_MS : NUNCA; c->fase++;
}

// ---------- botones y gestos ----------
static void pellizco(Nucleo *n, Control *c, double r) { poner(n, c, 0, c->x - r / n->proporcion, c->y); poner(n, c, 1, c->x + r / n->proporcion, c->y); }
static double abertura(const Control *c, double f) { double cerca = fmin(4, c->radio / 2); return cerca + (c->radio - cerca) * (c->abre ? f : 1 - f); }

static void botonTiempo(Nucleo *n, Control *c, double t);
static void botonDedos(Nucleo *n, Control *c, int abajo) {
  c->cuando = NUNCA;
  for (int k = 0; k < c->np; k++) tocar(n, abajo ? APOYAR : LEVANTAR, c->id + k, k ? c->punto[k][0] : c->fx, k ? c->punto[k][1] : c->fy);
}
static void boton(Nucleo *n, Control *c, int abajo, double t) {
  if (c->pulsado == abajo) return;
  c->pulsado = abajo;
  if (c->tipo == T_REPETIDO || (c->tipo == T_MACRO && c->secuencia)) {
    if (abajo && !c->fase) { c->fase = 1; c->paso = 0; c->cuando = t; botonTiempo(n, c, t); } else if (abajo) c->otra = 1;
    return;
  }
  // Se apoya en el acto. Al soltar, el dedo dura al menos un cuadro del juego: si no, el juego podría no llegar a verlo.
  if (!abajo) { if (t - c->desde < cuadro(n)) c->cuando = c->desde + cuadro(n); else botonDedos(n, c, 0); return; }
  if (c->cuando < NUNCA) botonDedos(n, c, 0); // pulsada otra vez antes de tiempo: son dos toques, no uno largo
  c->desde = t; c->fx = c->x; c->fy = c->y; botonDedos(n, c, 1);
}
static void gesto(Nucleo *n, Control *c, int dx, int dy, int abre, double t) {
  if (c->fase) { c->otra = 1; c->odx = dx; c->ody = dy; c->oabre = abre; return; } // uno a la vez: este va al acabar
  c->salida = NUNCA;
  c->fase = 1; c->paso = 0; c->dx = dx; c->dy = dy; c->abre = abre; c->cuando = t + cuadro(n);
  if (c->tipo == T_ZOOM) pellizco(n, c, abertura(c, 0)); else poner(n, c, 0, c->x, c->y);
}
static void acabar(Nucleo *n, Control *c) { quitar(n, c, 0); quitar(n, c, 1); c->fase = 0; c->cuando = NUNCA; }
static int esBoton(const Control *c) { return c->tipo == T_TOQUE || c->tipo == T_LIBRE || (c->tipo == T_MACRO && !c->secuencia); }
static void botonTiempo(Nucleo *n, Control *c, double t) {
  if (c->salida <= t) { c->otra = 0; gesto(n, c, c->odx, c->ody, c->oabre, t); return; }
  if (c->cuando > t) return;
  if (esBoton(c)) { botonDedos(n, c, 0); return; }
  if (c->tipo == T_REPETIDO) {
    if (c->fase == 1) {
      if (!c->pulsado && c->paso) { acabar(n, c); return; }
      c->paso = 1; poner(n, c, 0, c->x, c->y); c->fase = 2; c->cuando = t + fmin(30, 500 / c->veces);
    } else { quitar(n, c, 0); c->fase = 1; c->cuando = t + fmax(15, 1000 / c->veces - 30); }
  } else if (c->tipo == T_MACRO) { // una vez empezada, la vuelta se completa aunque se suelte la tecla
    double *p = c->punto[c->paso];
    if (c->fase == 1) {
      if (c->paso >= c->np) { if (!c->repetir || !c->pulsado) { acabar(n, c); return; } c->paso = 0; p = c->punto[0]; }
      tocar(n, APOYAR, c->id + c->paso, p[0], p[1]); c->fase = 2; c->cuando = t + cuadro(n);
    } else {
      tocar(n, LEVANTAR, c->id + c->paso, p[0], p[1]); c->paso++; c->fase = 1; c->cuando = t + c->pausa;
      if (c->paso >= c->np && !(c->repetir && c->pulsado)) { if (c->otra) { c->otra = 0; c->paso = 0; } else acabar(n, c); }
    }
  } else {
    if (++c->paso > PASOS) { acabar(n, c); if (c->otra) c->salida = t + cuadro(n); return; }
    double f = (double)c->paso / PASOS;
    if (c->tipo == T_ZOOM) pellizco(n, c, abertura(c, f)); else poner(n, c, 0, c->x + c->dx * c->radio / n->proporcion * f, c->y + c->dy * c->radio * f);
    c->cuando = t + GESTO_MS;
  }
}

// ---------- cámara ----------
// Es un dedo que se arrastra con el mouse, sin aceleración. Se comporta como el de BlueStacks: se apoya una vez, con el primer
// movimiento, y sigue apoyado mientras se apunta. No se levanta con el mouse quieto ni al llegar al borde, sigue más allá:
// Android manda el arrastre entero a la ventana donde empezó. Cada vez que se levanta y se apoya, el juego ignora el principio
// del arrastre siguiente, y la cámara no responde: se notaba al disparar o tras estar quieto.
// Solo si se aleja muchísimo (unas once pantallas) se recoloca; lo que se mueva el mouse mientras tanto se aplica después.
// estado: 0 sin dedo, 2 apoyado, 3 levantado a la espera.
static int dedo(const Nucleo *n) { return n->c[n->mira].id + n->otro; }
/** Lo apoya un poco por detrás de su sitio, en contra del avance (dx, dy): así el primer movimiento ya cuenta. */
static void apoyarMira(Nucleo *n, double dx, double dy) {
  Control *m = &n->c[n->mira]; double alto = n->ancho / n->proporcion, l = hypot(dx * n->ancho, dy * alto);
  n->otro = !n->otro; n->px = m->x; n->py = m->y;
  tocar(n, APOYAR, dedo(n), m->x - (l ? dx * n->ancho / l * ARRANQUE / n->ancho * 100 : 0), m->y - (l ? dy * alto / l * ARRANQUE / alto * 100 : 0));
  n->estado = 2;
}
static void soltarMira(Nucleo *n) {
  if (n->mira < 0) return;
  if (n->estado == 2) tocar(n, LEVANTAR, dedo(n), n->px, n->py);
  n->estado = 0;
}
/** El botón que el mouse arrastra en lugar de la cámara: solo Mirar libre. El disparo va con su propio dedo, como en QtScrcpy:
 *  si lo arrastrara el mouse, al llegar al borde la cámara se quedaría clavada hasta soltarlo. */
static Control *arrastrado(Nucleo *n) {
  for (int i = 0; i < n->nc; i++) {
    Control *c = &n->c[i];
    if (c->pulsado && c->tipo == T_LIBRE) return c;
  }
  return NULL;
}
static int puedeEnviar(const Nucleo *n) { return n->apuntando && (n->pendX || n->pendY) && n->estado != 3; }

static void enviar(Nucleo *n, double t) {
  if (n->mira < 0 || !n->apuntando || (!n->pendX && !n->pendY)) return;
  Control *m = &n->c[n->mira], *a = arrastrado(n);
  double kx = 100 / MIRA_CUENTAS * m->sx / 50, ky = 100 / MIRA_CUENTAS * n->proporcion * m->sy / 50 * (m->invertir ? -1 : 1);
  if (a) {
    double lx = LEJOS / n->ancho * 100, ly = lx * n->proporcion; // tampoco tiene borde
    a->fx = entre(a->fx + n->pendX * kx, -lx, lx); a->fy = entre(a->fy + n->pendY * ky, -ly, ly);
    n->pendX = n->pendY = 0; n->ultimoEnvio = t; n->envios++;
    tocar(n, MOVER, a->id, a->fx, a->fy);
    return;
  }
  if (!puedeEnviar(n)) return;
  double dx = n->pendX * kx, dy = n->pendY * ky;
  if (n->estado == 0) apoyarMira(n, dx, dy);
  n->ultimoEnvio = t; n->envios++; n->pendX = n->pendY = 0;
  n->px += dx; n->py += dy;
  tocar(n, MOVER, dedo(n), n->px, n->py);
  if (fabs(n->px) * n->ancho < LEJOS * 100 && fabs(n->py) * n->ancho / n->proporcion < LEJOS * 100) return;
  n->bordes++; soltarMira(n); n->estado = 3; n->espera = t + cuadro(n);
}
static void miraTiempo(Nucleo *n, double t) {
  if (n->mira < 0 || !n->apuntando) return;
  if (n->estado == 3 && n->espera <= t) n->estado = 0; // se apoya con el siguiente movimiento
  if (puedeEnviar(n) && t - n->ultimoEnvio >= n->intervalo) enviar(n, t);
}
void nu_mouse(Nucleo *n, double dx, double dy, double t) {
  if (n->mira < 0 || !n->apuntando || (!dx && !dy)) return;
  n->pendX += dx; n->pendY += dy;
  if (t - n->ultimoEnvio >= n->intervalo) enviar(n, t);
}

// ---------- entrada ----------
static void aplicar(Nucleo *n, int i, int abajo, double t) {
  if (!!n->abajo[i] == abajo) return; // una tecla mantenida se repite: solo cuenta la primera vez
  n->abajo[i] = abajo ? ++n->contador : 0; n->soltarEn[i] = NUNCA;
  for (int k = 0; k < n->nc; k++) {
    Control *c = &n->c[k];
    if (c->tipo == T_PALANCA) palanca(n, c, t);
    else if (c->tipo == T_DESLIZAR) { static const int D[4][2] = { { 0, -1 }, { 0, 1 }, { -1, 0 }, { 1, 0 } }; for (int l = 0; l < 4 && abajo; l++) if (c->lado[l] == i) gesto(n, c, D[l][0], D[l][1], 0, t); }
    else if (c->tipo == T_ZOOM) { if (abajo && (c->acercar == i || c->alejar == i)) gesto(n, c, 0, 0, c->acercar == i, t); }
    else if (c->tipo != T_MIRA && c->tecla == i) boton(n, c, abajo, t);
  }
}
static int buscar(const Nucleo *n, const char *nombre) { for (int i = 0; i < n->nt; i++) if (!strcmp(n->tecla[i], nombre)) return i; return -1; }
void nu_tecla(Nucleo *n, const char *nombre, int abajo, double t) { int i = buscar(n, nombre); if (i >= 0) aplicar(n, i, !!abajo, t); }
void nu_pulso(Nucleo *n, const char *nombre, double t) {
  int i = buscar(n, nombre);
  if (i < 0) return;
  aplicar(n, i, 0, t); aplicar(n, i, 1, t); n->soltarEn[i] = t + PULSO_MS;
}
void nu_apuntar(Nucleo *n, int si, double t) {
  if (n->apuntando == !!si) return;
  if (!si) {
    soltarMira(n); n->apuntando = 0; n->pendX = n->pendY = 0;
    static const char *const M[] = { "Mouse0", "Mouse1", "Mouse2", "Mouse3", "Mouse4" };
    for (int i = 0; i < 5; i++) nu_tecla(n, M[i], 0, t);
    return;
  }
  n->pendX = n->pendY = 0; n->ultimoEnvio = -NUNCA;
  if (n->mira < 0) return;
  n->apuntando = 1;
}
void nu_soltar(Nucleo *n) {
  soltarMira(n); n->pendX = n->pendY = 0;
  for (int i = 0; i < n->nt; i++) { n->abajo[i] = 0; n->soltarEn[i] = NUNCA; }
  for (int k = 0; k < n->nc; k++) {
    Control *c = &n->c[k];
    if (c->tipo == T_PALANCA) { if (c->fase) tocar(n, LEVANTAR, c->id, c->px, c->py); }
    else if (c->tipo == T_MACRO && c->secuencia) { if (c->fase == 2) tocar(n, LEVANTAR, c->id + c->paso, c->punto[c->paso][0], c->punto[c->paso][1]); }
    else if (esBoton(c)) { if (c->pulsado || c->cuando < NUNCA) botonDedos(n, c, 0); }
    else { quitar(n, c, 0); quitar(n, c, 1); }
    c->fase = c->pulsado = c->apoyados = c->otra = 0; c->cuando = c->salida = NUNCA;
  }
}
void nu_vaciar(Nucleo *n) { nu_soltar(n); n->nc = n->nt = 0; n->mira = -1; n->estado = n->apuntando = 0; }

double nu_avanzar(Nucleo *n, double t) {
  for (int i = 0; i < n->nt; i++) if (n->soltarEn[i] <= t) aplicar(n, i, 0, t);
  for (int k = 0; k < n->nc; k++) { Control *c = &n->c[k]; if (c->tipo == T_PALANCA) palancaTiempo(n, c, t); else if (c->tipo != T_MIRA) botonTiempo(n, c, t); }
  miraTiempo(n, t);
  double sig = NUNCA;
  for (int i = 0; i < n->nt; i++) sig = fmin(sig, n->soltarEn[i]);
  for (int k = 0; k < n->nc; k++) sig = fmin(sig, fmin(n->c[k].cuando, n->c[k].salida));
  if (n->mira >= 0 && n->apuntando) {
    if (n->estado == 3) sig = fmin(sig, n->espera);
    if (puedeEnviar(n)) sig = fmin(sig, n->ultimoEnvio + n->intervalo);
  }
  return sig >= NUNCA ? -1 : fmax(0, sig - t);
}
