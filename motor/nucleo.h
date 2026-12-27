// Núcleo del mapeo: entran teclas y movimientos del mouse con su hora; salen toques.
// No abre archivos, no usa la red ni mira el reloj: la hora siempre se la dan. Por eso se puede probar entero.
// Las posiciones van en porcentaje de la pantalla (0 a 100) y el tiempo en milisegundos.
#ifndef NUCLEO_H
#define NUCLEO_H

enum { APOYAR = 0, LEVANTAR = 1, MOVER = 2 };
enum { T_TOQUE, T_LIBRE, T_REPETIDO, T_MACRO, T_PALANCA, T_DESLIZAR, T_ZOOM, T_MIRA };
enum { GIRO_PAUSA, GIRO_DEDOS, GIRO_SEGUIDO, GIRO_CONTINUO };
enum { MAX_CONTROLES = 2000, MAX_PUNTOS = 31, MAX_TECLAS = 512, LARGO_TECLA = 25 };

typedef struct {
  int tipo, id, np;
  double x, y, radio, sx, sy, veces, pausa;
  int invertir, arrastre, repetir, secuencia;
  int tecla, lado[4], acercar, alejar;          // índices de tecla; -1 si no tiene. lado: arriba, abajo, izquierda, derecha
  double punto[MAX_PUNTOS][2];                  // el 0 es el propio control
  // --- estado
  int pulsado, fase, paso, dx, dy, abre, apoyados;
  double cuando, salida, fx, fy, ox, oy, px, py;
} Control;

typedef void (*Salida)(void *dato, int accion, int id, double x, double y);

typedef struct {
  Salida salida; void *dato;
  double proporcion, fps, intervalo;            // ancho/alto; FPS del juego; ms entre envíos de la cámara
  int giro;
  Control c[MAX_CONTROLES]; int nc, mira;
  char tecla[MAX_TECLAS][LARGO_TECLA]; int nt;
  int abajo[MAX_TECLAS]; double soltarEn[MAX_TECLAS]; int contador;
  // --- cámara
  int apuntando, estado, otro, hayViejo;
  double pendX, pendY, ultimoEnvio, ultimoMovimiento, espera, px, py, vx, vy;
  int bordes, envios;
} Nucleo;

void nu_iniciar(Nucleo *n, Salida salida, void *dato);
void nu_vaciar(Nucleo *n);                      // suelta todo y olvida el perfil
int nu_indice(Nucleo *n, const char *nombre);   // da de alta una tecla del perfil
Control *nu_nuevo(Nucleo *n, int tipo, int id); // añade un control; NULL si no caben más
void nu_tecla(Nucleo *n, const char *nombre, int abajo, double t);
void nu_pulso(Nucleo *n, const char *nombre, double t); // la rueda: pulsa y suelta sola
void nu_mouse(Nucleo *n, double dx, double dy, double t);
void nu_apuntar(Nucleo *n, int si, double t);
void nu_soltar(Nucleo *n);                      // levanta todos los dedos
double nu_avanzar(Nucleo *n, double t);         // hace lo que tocaba a esta hora; devuelve los ms hasta lo siguiente, o -1

#endif
