// Prueba del núcleo con un reloj inventado: siempre da lo mismo y tarda un instante. La lanza `npm test`.
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "nucleo.h"

typedef struct { int a, id; double x, y, t; } Toque;
static Toque T[100000]; static int nT, mal; static double reloj;
static struct { int abajo; double x, y; } D[4000];
static Nucleo N;
static int apoyosCamara; static double girado[2]; // lo que vería el juego: la suma de lo que se arrastra cada dedo de la cámara
static void ver(const char *que, int bien) { if (!bien) mal++; printf("%s %s\n", bien ? "ok   " : "FALLA", que); }
static void salida(void *d, int a, int id, double x, double y) {
  (void)d;
  if ((a == APOYAR) == D[id].abajo) { printf("FALLA orden de los dedos: %d en %d\n", a, id); mal++; }
  if (a == APOYAR && id / 40 == 1) { apoyosCamara++; girado[0] -= 66 - x; girado[1] -= 45 - y; } // el arranque lo ignora el juego
  if (a == MOVER && id / 40 == 1) { girado[0] += x - D[id].x; girado[1] += y - D[id].y; }
  if (id / 40 != 1 && (x < 0 || x > 100 || y < 0 || y > 100)) { printf("FALLA fuera de la pantalla\n"); mal++; }
  D[id].abajo = a != LEVANTAR; D[id].x = x; D[id].y = y;
  if (nT < 100000) T[nT++] = (Toque){ a, id, x, y, reloj };
}
static int apoyados(void) { int s = 0; for (int i = 0; i < 4000; i++) s += D[i].abajo; return s; }
static void hasta(double t) { // avanza como el programa: de aviso en aviso
  while (reloj < t) { double f = nu_avanzar(&N, reloj); if (f < 0 || reloj + f > t) { reloj = t; break; } reloj += fmax(f, .01); }
  nu_avanzar(&N, reloj);
}
static Control *nuevo(int tipo, double x, double y, const char *tecla) { Control *c = nu_nuevo(&N, tipo, (N.nc + 1) * 40); c->x = c->punto[0][0] = x; c->y = c->punto[0][1] = y; c->tecla = nu_indice(&N, tecla); return c; }
static void preparar(void) {
  reloj = 1000; nT = 0; memset(D, 0, sizeof D); girado[0] = girado[1] = apoyosCamara = 0;
  nu_iniciar(&N, salida, NULL);
  nuevo(T_MIRA, 66, 45, NULL); nuevo(T_TOQUE, 80, 70, "Mouse0");
  Control *p = nuevo(T_PALANCA, 15, 70, NULL); p->radio = 11; const char *L[] = { "KeyW", "KeyS", "KeyA", "KeyD" }; for (int i = 0; i < 4; i++) p->lado[i] = nu_indice(&N, L[i]);
}
static void tecla(const char *t, int a) { nu_tecla(&N, t, a, reloj); }

int main(void) {
  char texto[120];
  for (int hz = 125; hz <= 1000; hz *= 2) {
    // Seis segundos de giros de todas las velocidades, disparando y caminando a ratos: no se puede perder nada.
    preparar(); N.intervalo = 1000.0 / hz; nu_apuntar(&N, 1, reloj);
    double sx = 0, sy = 0; int maximo = 0;
    for (int i = 0; i < 6000; i++) {
      hasta(reloj + 1);
      double dx = round(20 * sin(i / 300.0) + 3 * sin(i / 7.0)), dy = round(4 * cos(i / 200.0));
      sx += dx; sy += dy; nu_mouse(&N, dx, dy, reloj);
      if (i % 700 == 100) tecla("Mouse0", 1); if (i % 700 == 400) tecla("Mouse0", 0);
      if (i % 900 == 50) tecla("KeyW", 1); if (i % 900 == 500) tecla("KeyW", 0);
      if (apoyados() > maximo) maximo = apoyados();
    }
    tecla("Mouse0", 0); hasta(reloj + 100);
    snprintf(texto, sizeof texto, "cámara a %d Hz: el giro es exacto y sin levantar el dedo", hz);
    ver(texto, apoyosCamara == 1 && fabs(girado[0] - sx / 10) < 1e-6 && fabs(girado[1] - sy / 10 * N.proporcion) < 1e-6);
    hasta(reloj + 1200); snprintf(texto, sizeof texto, "cámara a %d Hz: al parar sigue apoyada, y solo ella", hz); ver(texto, apoyados() == 1 && D[40 + N.otro].abajo && maximo <= 4);
    nu_soltar(&N); ver("soltar levanta todo", apoyados() == 0);
  }
  preparar(); nu_apuntar(&N, 1, reloj);
  for (int i = 0; i < 400; i++) { hasta(reloj + 1); nu_mouse(&N, 1, 0, reloj); } hasta(reloj + 50);
  int m = 0; double igual = 99; for (int i = 2; i < nT; i++) if (T[i].a == MOVER && T[i - 1].a == MOVER) { m++; igual = fmin(igual, T[i].t - T[i - 1].t); }
  ver("a mano constante, un envío cada 4 ms", m >= 90 && m <= 110 && igual > 3.9);

  // Disparando sin soltar, la cámara no se frena en ningún eje y el dedo del disparo no se mueve de su sitio.
  preparar(); nu_apuntar(&N, 1, reloj); tecla("Mouse0", 1);
  for (int i = 0; i < 1000; i++) { hasta(reloj + 2); nu_mouse(&N, 2, 1, reloj); } hasta(reloj + 60);
  ver("disparando 2 segundos: la cámara recibe todo el giro", fabs(girado[0] - 200) < 1e-6 && fabs(girado[1] - 100 * N.proporcion) < 1e-6);
  ver("disparando: el disparo sigue apoyado en su sitio", D[80].abajo && D[80].x == 80 && D[80].y == 70); tecla("Mouse0", 0);
  // Agachado y quieto un buen rato, y después disparo con correcciones pequeñas: cuenta desde la primera.
  preparar(); nu_apuntar(&N, 1, reloj); nu_mouse(&N, 30, 0, reloj); hasta(reloj + 5000); tecla("Mouse0", 1); double g0 = girado[0]; int c0 = nT;
  nu_mouse(&N, 1, 0, reloj); hasta(reloj + 20);
  ver("tras 5 segundos quieto y disparando, la primera cuenta ya mueve la cámara", apoyosCamara == 1 && nT == c0 + 1 && T[c0].a == MOVER && fabs(girado[0] - g0 - .1) < 1e-9);
  // El primer apoyo va por detrás de su sitio y cruza el arranque en el mismo instante.
  preparar(); nu_apuntar(&N, 1, reloj); nu_mouse(&N, 1, 0, reloj); ver("el primer movimiento cruza el arranque", nT == 2 && T[0].a == APOYAR && T[1].a == MOVER && T[0].t == T[1].t && (T[1].x - T[0].x) * 19.2 > 12);
  // Muchas pantallas hacia un lado: se recoloca, no se pierde nada y las coordenadas caben en 16 bits.
  preparar(); nu_apuntar(&N, 1, reloj); double lejos = 0; for (int i = 0; i < 20000; i++) { hasta(reloj + 1); nu_mouse(&N, 10, 0, reloj); lejos = fmax(lejos, fabs(N.px)); } hasta(reloj + 100);
  ver("200 pantallas hacia un lado: exacto y dentro de 16 bits", N.bordes > 10 && N.bordes < 20 && fabs(girado[0] - 20000) < 1e-6 && lejos * 19.2 < 32767);

  preparar(); tecla("KeyW", 1);
  ver("palanca: primero se apoya en el centro", nT == 1 && T[0].a == APOYAR && T[0].x == 15 && T[0].y == 70);
  hasta(reloj + 60); ver("palanca: y sube", T[nT - 1].a == MOVER && fabs(T[nT - 1].y - 59) < 1e-9 && T[1].t - T[0].t >= 16.7);
  tecla("KeyS", 1); ver("palanca: con W puesta, S retrocede", fabs(T[nT - 1].y - 81) < 1e-9);
  tecla("KeyS", 0); ver("palanca: al soltar S, vuelve a W", fabs(T[nT - 1].y - 59) < 1e-9);
  tecla("KeyW", 0); hasta(reloj + 40); ver("palanca: se detiene en el centro", D[120].abajo && D[120].y == 70);
  tecla("KeyD", 1); ver("palanca: sale sin volver a apoyarse", D[120].x > 20); tecla("KeyD", 0); hasta(reloj + 200); ver("palanca: se levanta", !apoyados());
  for (int i = 0; i < 500; i++) { static const char *const L[] = { "KeyW", "KeyS", "KeyA", "KeyD" }; tecla(L[(i * 7) % 4], (i * 5 / 3) % 2); hasta(reloj + (i * 13) % 45); }
  const char *L[] = { "KeyW", "KeyS", "KeyA", "KeyD" }; for (int i = 0; i < 4; i++) tecla(L[i], 0); hasta(reloj + 300); ver("palanca: tras 500 pulsaciones locas no queda pegada", !apoyados());

  preparar(); Control *r = nuevo(T_REPETIDO, 30, 30, "KeyR"); r->veces = 10; tecla("KeyR", 1); hasta(reloj + 1000); tecla("KeyR", 0); hasta(reloj + 200);
  m = 0; for (int i = 0; i < nT; i++) m += T[i].a == APOYAR; ver("repetir: unas diez veces por segundo", m >= 9 && m <= 11 && !apoyados());
  preparar(); Control *a = nuevo(T_MACRO, 30, 30, "KeyG"); a->secuencia = 1; a->np = 3; a->punto[1][0] = 40; a->punto[1][1] = 40; a->punto[2][0] = 50; a->punto[2][1] = 50;
  tecla("KeyG", 1); tecla("KeyG", 0); hasta(reloj + 1000); ver("macro: tres toques en orden aunque se suelte", nT == 6 && T[0].x == 30 && T[2].x == 40 && T[4].x == 50 && !apoyados());
  preparar(); Control *d = nuevo(T_DESLIZAR, 50, 50, NULL); d->radio = 14; d->lado[0] = nu_indice(&N, "WheelUp"); nu_pulso(&N, "WheelUp", reloj); hasta(reloj + 300); ver("deslizar con la rueda", T[0].y == 50 && fabs(T[nT - 1].y - 36) < 1e-9 && !apoyados());
  preparar(); Control *z = nuevo(T_ZOOM, 50, 50, NULL); z->radio = 14; z->acercar = nu_indice(&N, "KeyO"); tecla("KeyO", 1); hasta(reloj + 40); ver("zoom: dos dedos", apoyados() == 2); nu_soltar(&N); ver("zoom: cortado a la mitad se levanta", !apoyados());
  preparar(); nuevo(T_LIBRE, 90, 10, "AltLeft"); nu_apuntar(&N, 1, reloj); nu_mouse(&N, 5, 0, reloj); double antes = girado[0]; tecla("AltLeft", 1); for (int i = 0; i < 50; i++) { hasta(reloj + 4); nu_mouse(&N, -5, 0, reloj); } ver("mirar libre no mueve la cámara", girado[0] == antes && D[160].x < 90); tecla("AltLeft", 0); ver("mirar libre se levanta", !D[160].abajo);
  // Una tecla responde en el mismo instante, y ni un golpe muy corto ni pulsar dos veces seguidas se pierden.
  preparar(); N.fps = 90; tecla("Mouse0", 1); double t0 = reloj; hasta(reloj + 3); tecla("Mouse0", 0); ver("toque: al instante, y un golpe corto sigue apoyado", nT == 1 && T[0].t == t0 && D[80].abajo);
  hasta(reloj + 60); ver("toque: dura un cuadro del juego y se levanta", nT == 2 && T[1].t - T[0].t >= 18 && T[1].t - T[0].t < 19 && !apoyados());
  nT = 0; for (int i = 0; i < 20; i++) { tecla("Mouse0", 1); hasta(reloj + 5); tecla("Mouse0", 0); hasta(reloj + 5); } hasta(reloj + 60);
  m = 0; for (int i = 0; i < nT; i++) m += T[i].a == APOYAR; ver("toque: 20 golpes cada 10 ms son 20 toques", m == 20 && !apoyados());
  tecla("Mouse0", 1); hasta(reloj + 3); tecla("Mouse0", 0); nu_soltar(&N); ver("toque: soltar todo no espera", !apoyados()); hasta(reloj + 60);
  preparar(); a = nuevo(T_MACRO, 30, 30, "KeyG"); a->secuencia = 1; a->np = 2; a->punto[1][0] = 40; a->punto[1][1] = 40;
  t0 = reloj; tecla("KeyG", 1); tecla("KeyG", 0); int al = nT == 1 && T[0].t == t0; hasta(reloj + 50); tecla("KeyG", 1); tecla("KeyG", 0); hasta(reloj + 1000);
  ver("macro: empieza al instante y si se pulsa dos veces se hace dos veces", al && nT == 8 && !apoyados());
  preparar(); d = nuevo(T_DESLIZAR, 50, 50, NULL); d->lado[0] = nu_indice(&N, "KeyE"); tecla("KeyE", 1); tecla("KeyE", 0); hasta(reloj + 30); tecla("KeyE", 1); tecla("KeyE", 0); hasta(reloj + 500);
  m = 0; for (int i = 0; i < nT; i++) m += T[i].a == APOYAR; ver("deslizar: dos veces seguidas son dos", m == 2 && !apoyados());

  printf(mal ? "MAL %d\n" : "BIEN\n", mal);
  return mal != 0;
}
