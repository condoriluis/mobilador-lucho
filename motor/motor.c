// Motor de Mobilador LcZ para Windows: lee el teclado y el mouse y escribe los toques en la conexión del celular.
// Va en su propio programa para que nada de la interfaz pueda frenarlo.
//
//   motor <puerto>        el puerto local que `adb forward` lleva al servidor de scrcpy
//
// Recibe órdenes por la entrada, una por línea, y contesta por la salida:
//   lector 0|1            1: el teclado y el mouse los manda el lector (lector.c) al buzón; 0: los lee el motor
//   ventana H             solo atiende el teclado y el mouse mientras esa ventana esté delante (0: siempre)
//   pantalla AN AL        tamaño del celular en su giro actual
//   perfil PROP FPS HZ, después una línea «c …» por control y al final «fin»
//   c TIPO ID X Y RADIO SX SY VECES PAUSA INVERTIR REPETIR SECUENCIA TECLA ARRIBA ABAJO IZQ DER ACERCAR ALEJAR [X Y]…
//   reservadas T1 T2 …    teclas que son atajos de la app: nunca llegan al juego
//   juego 0|1             empieza o deja de atender el teclado y el mouse
//   mira 0|1 · fps N · soltar · medidas · salir
//   t ACCION ID X Y       un toque directo (el cursor), con X e Y de 0 a 1
//   tecla NOMBRE 0|1 · pulso NOMBRE · mouse DX DY      lo mismo que haría el teclado o el mouse
// Contesta: «buzon N» (la ventana a la que escribe el lector), «listo», «cerrado», «absoluto» (el mouse no da movimiento relativo: escritorio remoto) y «medidas {…}».
//
// Privacidad: las teclas solo se leen con el juego delante, y ninguna se guarda ni se escribe en ningún sitio.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <timeapi.h>
#include "avisos.h"
typedef SOCKET Enchufe;
#define cerrarEnchufe closesocket
#else
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
typedef int Enchufe;
#define cerrarEnchufe close
#endif
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "nucleo.h"

static Nucleo N;
static Enchufe enchufe;
static int ancho = 1920, alto = 1080, atendiendo, seguir = 1, cargando, apuntaba;
static char reservadas[24][LARGO_TECLA]; static int nReservadas;

static double ahora(void) {
#ifdef _WIN32
  static LARGE_INTEGER f; LARGE_INTEGER c;
  if (!f.QuadPart) QueryPerformanceFrequency(&f);
  QueryPerformanceCounter(&c);
  return c.QuadPart * 1000.0 / f.QuadPart;
#else
  struct timespec s; clock_gettime(CLOCK_MONOTONIC, &s); return s.tv_sec * 1000.0 + s.tv_nsec / 1e6;
#endif
}
static void decir(const char *texto) { fputs(texto, stdout); fputc('\n', stdout); fflush(stdout); }

// ---------- salida ----------
// Guardián de los dedos. El celular solo entiende apoyar, mover y levantar en ese orden: lo que no tenga sentido no sale.
enum { CAMARA = 3, MAX_DEDOS = 10, COLA = 1 << 16 };
static struct { int id, x, y; } dedos[MAX_DEDOS]; static int nDedos;
// Con el receptor propio las posiciones van en 1/256 de píxel y cada toque lleva su hora. scrcpy solo admite píxeles enteros.
// Entonces la cámara se le manda cada 2 ms como mucho y es él quien la reparte al ritmo elegido (`paso`, en microsegundos).
static int fino, paso = 4000; static double movido;
static unsigned char cola[COLA]; static int enCola; // lo que Windows aún no aceptó enviar
static struct { double entro, tarde[2048]; int n, toques, avisos, repetidos, atasco; double cuentas, huecos[2048], antes; int nh; double saltos[2048], enviado; int ns, envios; } M;

static int sinSitio(void) {
#ifdef _WIN32
  return WSAGetLastError() == WSAEWOULDBLOCK;
#else
  return errno == EAGAIN || errno == EWOULDBLOCK;
#endif
}
static void vaciarCola(void) {
  while (enCola) {
    int k = (int)send(enchufe, (const char *)cola, enCola, 0);
    if (k <= 0) { if (!sinSitio()) seguir = 0; return; }
    memmove(cola, cola + k, enCola -= k);
  }
}
static void mandar(int accion, int id, int x, int y, double hora) {
  if ((accion == MOVER || accion == CAMARA) && enCola > 32 * 8) return; // el cable va atrasado: un movimiento viejo ya no sirve
  if (enCola + 32 > COLA) { seguir = 0; return; }
  unsigned char *b = cola + enCola; memset(b, 0, 32);
  b[0] = fino ? 3 : 2; b[1] = (unsigned char)accion;
  for (int i = 0; i < 4; i++) { b[6 + i] = (unsigned char)(id >> (24 - 8 * i)); b[10 + i] = (unsigned char)(x >> (24 - 8 * i)); b[14 + i] = (unsigned char)(y >> (24 - 8 * i)); }
  b[18] = (unsigned char)(ancho >> 8); b[19] = (unsigned char)ancho; b[20] = (unsigned char)(alto >> 8); b[21] = (unsigned char)alto;
  if (accion != LEVANTAR) b[22] = b[23] = 0xff;
  if (fino) { for (int i = 0; i < 4; i++) b[18 + i] = (unsigned char)(paso >> (24 - 8 * i)); unsigned long long u = (unsigned long long)(hora * 1000); for (int i = 0; i < 8; i++) b[24 + i] = (unsigned char)(u >> (56 - 8 * i)); }
  enCola += 32; M.toques++;
  vaciarCola();
  if (enCola > M.atasco) M.atasco = enCola;
  if (M.entro) { M.tarde[M.n++ % 2048] = ahora() - M.entro; M.entro = 0; }
}
static void salida(void *dato, int accion, int id, double px, double py) {
  (void)dato;
  int f = fino ? 256 : 1, x = (int)lround(px * ancho * f / 100), y = (int)lround(py * alto * f / 100), i = 0;
  // La cámara lleva la hora en que se movió el mouse, que puede haber esperado su turno de envío.
  int camara = accion == MOVER && N.mira >= 0 && (id == N.c[N.mira].id || id == N.c[N.mira].id + 1);
  double hora = camara ? movido : ahora();
  while (i < nDedos && dedos[i].id != id) i++;
  if (accion == LEVANTAR) { if (i == nDedos) return; dedos[i] = dedos[--nDedos]; mandar(LEVANTAR, id, x, y, hora); return; }
  if (i == nDedos) {
    if (accion == MOVER || nDedos == MAX_DEDOS) return;
    nDedos++;
  } else { if (dedos[i].x == x && dedos[i].y == y) { M.repetidos++; return; } accion = MOVER; }
  dedos[i].id = id; dedos[i].x = x; dedos[i].y = y;
  mandar(camara && fino ? CAMARA : accion, id, x, y, hora);
}
static void soltarTodo(void) {
  nu_soltar(&N);
  while (nDedos) { int id = dedos[nDedos - 1].id, x = dedos[nDedos - 1].x, y = dedos[nDedos - 1].y; nDedos--; mandar(LEVANTAR, id, x, y, ahora()); }
}

// ---------- medidas ----------
static int menor(const void *a, const void *b) { double d = *(const double *)a - *(const double *)b; return d < 0 ? -1 : d > 0; }
static double parte(const double *v, int n, double f) {
  static double o[2048];
  if (n > 2048) n = 2048;
  if (!n) return 0;
  memcpy(o, v, n * sizeof *o); qsort(o, n, sizeof *o, menor);
  int i = (int)(n * f); return o[i < n ? i : n - 1];
}
static void medidas(void) {
  printf("medidas {\"avisos\":%d,\"mitad\":%.2f,\"p95\":%.2f,\"ritmo50\":%.2f,\"ritmo95\":%.2f,\"envio50\":%.3f,\"envio99\":%.3f,\"toques\":%d,\"envios\":%d,\"bordes\":%d,\"cuentas\":%.0f,\"atasco\":%d}\n",
    M.avisos, parte(M.huecos, M.nh, .5), parte(M.huecos, M.nh, .95), parte(M.saltos, M.ns, .5), parte(M.saltos, M.ns, .95), parte(M.tarde, M.n, .5), parte(M.tarde, M.n, .99), M.toques, N.envios, N.bordes, M.cuentas, M.atasco);
  fflush(stdout);
}

// ---------- entrada ----------
static int esReservada(const char *t) { for (int i = 0; i < nReservadas; i++) if (!strcmp(reservadas[i], t)) return 1; return 0; }
static void tecla(const char *nombre, int abajo) {
  if (cargando || (abajo && esReservada(nombre))) return;
  M.entro = ahora(); nu_tecla(&N, nombre, abajo, M.entro); M.entro = 0;
}
static void pulso(const char *nombre) { if (!cargando && !esReservada(nombre)) nu_pulso(&N, nombre, ahora()); }
/** Cuánto pasa entre un envío de la cámara y el siguiente: es lo que se nota como giro parejo o a saltos. */
static void anotarEnvio(void) {
  if (N.envios == M.envios) return;
  double h = N.ultimoEnvio - M.enviado; M.envios = N.envios; M.enviado = N.ultimoEnvio;
  if (h < 100) M.saltos[M.ns++ % 2048] = h;
}
static void mover(double dx, double dy) {
  if (!N.apuntando || cargando) return;
  double t = movido = ahora();
  M.avisos++; M.cuentas += fabs(dx) + fabs(dy);
  if (t - M.antes < 100) M.huecos[M.nh++ % 2048] = t - M.antes;
  M.antes = t; M.entro = t; nu_mouse(&N, dx, dy, t); M.entro = 0; anotarEnvio();
}
#ifdef _WIN32
static void atender(int si);
static HWND ventanaJuego; static int externo;
#else
static void atender(int si) { atendiendo = si; if (!si) { nu_apuntar(&N, 0, ahora()); soltarTodo(); } }
#endif

static int entero(char **s) { char *p = strtok_r(NULL, " ", s); return p ? atoi(p) : 0; }
static double numero(char **s, double si) { char *p = strtok_r(NULL, " ", s); if (!p) return si; double v = strtod(p, NULL); return isfinite(v) ? v : si; }
static void orden(char *linea) {
  char *s, *o = strtok_r(linea, " \r\n", &s);
  if (!o) return;
  if (s) s[strcspn(s, "\r\n")] = 0;
  if (!strcmp(o, "t")) {
    int a = entero(&s), id = entero(&s); double x = numero(&s, .5), y = numero(&s, .5);
    salida(NULL, a, id, fmin(1, fmax(0, x)) * 100, fmin(1, fmax(0, y)) * 100);
  } else if (!strcmp(o, "mouse")) { double x = numero(&s, 0), y = numero(&s, 0); mover(x, y); }
  else if (!strcmp(o, "tecla")) { char *t = strtok_r(NULL, " ", &s); if (t) tecla(t, entero(&s)); }
  else if (!strcmp(o, "pulso")) { char *t = strtok_r(NULL, " ", &s); if (t) pulso(t); }
  else if (!strcmp(o, "mira")) { apuntaba = entero(&s); if (!cargando) nu_apuntar(&N, apuntaba, ahora()); }
  else if (!strcmp(o, "fps")) { double f = numero(&s, 60); if (f > 0) N.fps = f; }
  else if (!strcmp(o, "pantalla")) { int a = entero(&s), b = entero(&s); if (a > 0 && b > 0 && a < 65536 && b < 65536 && (a != ancho || b != alto)) { soltarTodo(); ancho = a; alto = b; } N.ancho = ancho; }
  else if (!strcmp(o, "reservadas")) { char *t; nReservadas = 0; while ((t = strtok_r(NULL, " ", &s)) && nReservadas < 24) if (strlen(t) < LARGO_TECLA) strcpy(reservadas[nReservadas++], t); }
  else if (!strcmp(o, "perfil")) {
    if (!cargando) apuntaba = N.apuntando; // cambiar un ajuste no saca de la mira
    soltarTodo(); nu_vaciar(&N); cargando = 1;
    N.proporcion = fmax(.1, numero(&s, 16.0 / 9)); { double f = numero(&s, 0); if (f > 0) N.fps = f; } N.intervalo = 1000 / fmin(1000, fmax(60, numero(&s, 250)));
    paso = (int)(N.intervalo * 1000); if (fino) N.intervalo = fmin(2, N.intervalo);
  } else if (!strcmp(o, "c")) {
    int tipo = entero(&s), id = entero(&s); Control *c = tipo >= 0 && tipo <= T_MIRA ? nu_nuevo(&N, tipo, id) : NULL;
    if (!c) return;
    c->x = numero(&s, 50); c->y = numero(&s, 50); c->radio = numero(&s, 10); c->sx = numero(&s, 50); c->sy = numero(&s, 50);
    c->veces = fmin(30, fmax(1, numero(&s, 8))); c->pausa = fmax(1, numero(&s, 80));
    c->invertir = entero(&s); c->repetir = entero(&s); c->secuencia = entero(&s);
    int *t[] = { &c->tecla, &c->lado[0], &c->lado[1], &c->lado[2], &c->lado[3], &c->acercar, &c->alejar };
    for (int i = 0; i < 7; i++) *t[i] = nu_indice(&N, strtok_r(NULL, " ", &s));
    c->punto[0][0] = c->x; c->punto[0][1] = c->y;
    for (char *p; c->np < MAX_PUNTOS && (p = strtok_r(NULL, " ", &s)); c->np++) { c->punto[c->np][0] = strtod(p, NULL); c->punto[c->np][1] = numero(&s, 50); }
  } else if (!strcmp(o, "fin")) { cargando = 0; nu_apuntar(&N, apuntaba, ahora()); }
  else if (!strcmp(o, "juego")) atender(entero(&s));
  else if (!strcmp(o, "soltar")) soltarTodo();
  else if (!strcmp(o, "medidas")) medidas();
  else if (!strcmp(o, "salir")) seguir = 0;
#ifdef _WIN32
  else if (!strcmp(o, "lector")) externo = entero(&s);
  else if (!strcmp(o, "ventana")) { char *p = strtok_r(NULL, " ", &s); ventanaJuego = p ? (HWND)(uintptr_t)strtoull(p, NULL, 10) : NULL; }
#endif
}

static int conectar(int puerto) {
  struct sockaddr_in d; memset(&d, 0, sizeof d);
  d.sin_family = AF_INET; d.sin_port = htons((unsigned short)puerto); d.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  enchufe = socket(AF_INET, SOCK_STREAM, 0);
  if (connect(enchufe, (struct sockaddr *)&d, sizeof d)) return 0;
#ifdef _WIN32
  DWORD espera = 1500; setsockopt(enchufe, SOL_SOCKET, SO_RCVTIMEO, (char *)&espera, sizeof espera);
#else
  struct timeval espera = { 1, 500000 }; setsockopt(enchufe, SOL_SOCKET, SO_RCVTIMEO, &espera, sizeof espera);
#endif
  char saludo; // con `adb forward` el puerto acepta aunque el celular aún no escuche: solo el saludo dice que está
  if (recv(enchufe, &saludo, 1, 0) != 1) return 0;
  fino = saludo == 3;
  int si = 1; setsockopt(enchufe, IPPROTO_TCP, TCP_NODELAY, (char *)&si, sizeof si);
#ifdef _WIN32
  u_long libre = 1; ioctlsocket(enchufe, FIONBIO, &libre);
#else
  fcntl(enchufe, F_SETFL, fcntl(enchufe, F_GETFL) | O_NONBLOCK);
#endif
  return 1;
}
/** Se ha cerrado la conexión con el celular. */
static int cortado(void) {
  char nada[256];
  for (;;) { int k = (int)recv(enchufe, nada, sizeof nada, 0); if (k > 0) continue; return k == 0 || !sinSitio(); }
}
static void despedirse(void) {
  soltarTodo();
  for (int i = 0; i < 50 && enCola; i++) {
#ifdef _WIN32
    Sleep(5);
#else
    usleep(5000);
#endif
    vaciarCola();
  }
#ifdef _WIN32
  shutdown(enchufe, SD_SEND);
#else
  shutdown(enchufe, SHUT_WR);
#endif
  cerrarEnchufe(enchufe);
}

#ifdef _WIN32
static HWND buzon; static int avisadoAbsoluto;
static DWORD hilo;
enum { WM_LINEA = WM_APP + 1, WM_FIN, WM_RED };

static int registrado; // `externo`: el lector manda lo que se pulsa y se mueve
static void atender(int si) {
  int propio = si && !externo;
  if (propio != registrado) {
    RAWINPUTDEVICE d[2] = { { 1, 6, propio ? RIDEV_INPUTSINK : RIDEV_REMOVE, propio ? buzon : NULL }, { 1, 2, propio ? RIDEV_INPUTSINK : RIDEV_REMOVE, propio ? buzon : NULL } };
    if (!RegisterRawInputDevices(d, 2, sizeof d[0]) && propio) { decir("sinentrada"); return; }
    registrado = propio;
  }
  if (si == atendiendo) return;
  atendiendo = si;
  if (!si) { nu_apuntar(&N, 0, ahora()); soltarTodo(); }
}
/** Nombre de una tecla por su sitio en el teclado, igual que lo hace la interfaz: no depende del idioma. */
static const char *nombreDe(USHORT codigo, int e0) {
  static const char *const T[0x59] = { [0x01] = "Escape", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace", "Tab",
    "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Enter", "ControlLeft", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL",
    "Semicolon", "Quote", "Backquote", "ShiftLeft", "Backslash", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight", "NumpadMultiply", "AltLeft", "Space", "CapsLock",
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "Pause", "ScrollLock", "Numpad7", "Numpad8", "Numpad9", "NumpadSubtract", "Numpad4", "Numpad5", "Numpad6", "NumpadAdd", "Numpad1", "Numpad2", "Numpad3", "Numpad0", "NumpadDecimal",
    [0x56] = "IntlBackslash", "F11", "F12" };
  if (!e0) { static char f[4]; if (codigo >= 0x64 && codigo <= 0x6e) { snprintf(f, sizeof f, "F%d", codigo - 0x64 + 13); return f; } return codigo < 0x59 ? T[codigo] : NULL; }
  switch (codigo) {
    case 0x1c: return "NumpadEnter"; case 0x1d: return "ControlRight"; case 0x35: return "NumpadDivide"; case 0x38: return "AltRight"; case 0x45: return "NumLock";
    case 0x47: return "Home"; case 0x48: return "ArrowUp"; case 0x49: return "PageUp"; case 0x4b: return "ArrowLeft"; case 0x4d: return "ArrowRight"; case 0x4f: return "End";
    case 0x50: return "ArrowDown"; case 0x51: return "PageDown"; case 0x52: return "Insert"; case 0x53: return "Delete"; case 0x5b: return "MetaLeft"; case 0x5c: return "MetaRight"; case 0x5d: return "ContextMenu";
  }
  return NULL;
}
static void botonMouse(const char *nombre, int abajo) {
  // Con el cursor libre, el clic izquierdo es el dedo que toca los menús: ese lo manda la interfaz.
  if (!strcmp(nombre, "Mouse0") && !N.apuntando) return;
  tecla(nombre, abajo);
}
/** Con otro programa delante no se atiende nada, y lo que estuviera apoyado se levanta. */
static int fuera(void) {
  if (atendiendo && (!ventanaJuego || GetForegroundWindow() == ventanaJuego)) return 0;
  if (nDedos) soltarTodo();
  return 1;
}
static void teclado(USHORT codigo, USHORT banderas) {
  if (banderas & RI_KEY_E1) return;
  if ((banderas & RI_KEY_E0) && (codigo == 0x2a || codigo == 0x36)) return; // el Shift inventado que acompaña a las flechas
  const char *t = nombreDe(codigo, banderas & RI_KEY_E0);
  if (t) tecla(t, !(banderas & RI_KEY_BREAK));
}
static void absoluto(void) { if (!avisadoAbsoluto && N.apuntando) { avisadoAbsoluto = 1; decir("absoluto"); } }
static void botones(USHORT b, SHORT rueda) {
  int al = GetSystemMetrics(SM_SWAPBUTTON);
  if (b & (RI_MOUSE_LEFT_BUTTON_DOWN | RI_MOUSE_LEFT_BUTTON_UP)) botonMouse(al ? "Mouse2" : "Mouse0", b & RI_MOUSE_LEFT_BUTTON_DOWN);
  if (b & (RI_MOUSE_RIGHT_BUTTON_DOWN | RI_MOUSE_RIGHT_BUTTON_UP)) botonMouse(al ? "Mouse0" : "Mouse2", b & RI_MOUSE_RIGHT_BUTTON_DOWN);
  if (b & (RI_MOUSE_MIDDLE_BUTTON_DOWN | RI_MOUSE_MIDDLE_BUTTON_UP)) botonMouse("Mouse1", b & RI_MOUSE_MIDDLE_BUTTON_DOWN);
  // Cada lateral trae su propio código: `usButtonData` aquí es solo para la rueda, y con los laterales viene vacío.
  if (b & (RI_MOUSE_BUTTON_4_DOWN | RI_MOUSE_BUTTON_4_UP)) botonMouse("Mouse3", b & RI_MOUSE_BUTTON_4_DOWN);
  if (b & (RI_MOUSE_BUTTON_5_DOWN | RI_MOUSE_BUTTON_5_UP)) botonMouse("Mouse4", b & RI_MOUSE_BUTTON_5_DOWN);
  if (b & RI_MOUSE_WHEEL) pulso(rueda > 0 ? "WheelUp" : "WheelDown");
}
/** Lo que lee el propio motor, cuando el lector no está. */
static void crudo(HRAWINPUT h) {
  static union { RAWINPUT r; BYTE b[256]; } e; UINT tam = sizeof e;
  if (GetRawInputData(h, RID_INPUT, &e, &tam, sizeof(RAWINPUTHEADER)) == (UINT)-1 || fuera()) return;
  if (e.r.header.dwType == RIM_TYPEKEYBOARD) { RAWKEYBOARD *k = &e.r.data.keyboard; if (k->VKey != 0xff) teclado(k->MakeCode, k->Flags); }
  else if (e.r.header.dwType == RIM_TYPEMOUSE) {
    RAWMOUSE *m = &e.r.data.mouse;
    if (m->usFlags & MOUSE_MOVE_ABSOLUTE) absoluto(); else if (m->lLastX || m->lLastY) mover(m->lLastX, m->lLastY);
    if (m->usButtonFlags) botones(m->usButtonFlags, (SHORT)m->usButtonData);
  }
}
/** Lo que manda el lector desde el programa que está delante. */
static void leido(const MSG *m) {
  if (fuera()) return;
  if (m->message == WM_MOVIDO) mover((LONG)m->wParam, (LONG)m->lParam);
  else if (m->message == WM_BOTONES) botones((USHORT)m->wParam, (SHORT)m->lParam);
  else if (m->message == WM_TECLADO) teclado((USHORT)m->wParam, (USHORT)m->lParam);
  else absoluto();
}
static DWORD WINAPI leerOrdenes(void *nada) {
  (void)nada; char linea[4096];
  while (fgets(linea, sizeof linea, stdin)) { char *c = _strdup(linea); while (c && !PostThreadMessageW(hilo, WM_LINEA, 0, (LPARAM)c)) Sleep(1); }
  PostThreadMessageW(hilo, WM_FIN, 0, 0);
  return 0;
}
int main(int n, char **v) {
  WSADATA w; WSAStartup(MAKEWORD(2, 2), &w);
  if (n < 2 || !conectar(atoi(v[1]))) { decir("sinsaludo"); return 2; }
  MSG m; hilo = GetCurrentThreadId(); PeekMessageW(&m, NULL, 0, 0, PM_NOREMOVE); // crea la cola antes de que nadie escriba en ella
  buzon = CreateWindowExW(0, L"STATIC", L"Mobilador LcZ (motor)", 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, NULL, NULL);
  SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS); SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
  timeBeginPeriod(1);
  HANDLE reloj = CreateWaitableTimerExW(NULL, NULL, 2 /* alta resolución, Windows 10 1803 */, TIMER_ALL_ACCESS);
  if (!reloj) reloj = CreateWaitableTimerW(NULL, FALSE, NULL);
  nu_iniciar(&N, salida, NULL);
  CloseHandle(CreateThread(NULL, 0, leerOrdenes, NULL, 0, NULL));
  { char t[40]; snprintf(t, sizeof t, "buzon %llu", (unsigned long long)(uintptr_t)buzon); decir(t); }
  decir("listo");
  double mirado = 0; int roto = 0;
  while (seguir) {
    double t = ahora(), falta = nu_avanzar(&N, t); anotarEnvio();
    if (enCola) { vaciarCola(); falta = falta < 0 ? 2 : fmin(falta, 2); }
    if (t - mirado > 250) { mirado = t; if (cortado()) { roto = 1; break; } }
    falta = falta < 0 ? 250 : fmin(falta, 250);
    if (falta > 0) {
      LARGE_INTEGER cuando; cuando.QuadPart = -(LONGLONG)ceil(falta * 10000);
      SetWaitableTimer(reloj, &cuando, 0, NULL, NULL, FALSE);
      MsgWaitForMultipleObjectsEx(1, &reloj, 300, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
    }
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
      if (m.hwnd == buzon && m.message >= WM_MOVIDO && m.message <= WM_ABSOLUTO) leido(&m);
      else if (m.message == WM_INPUT) { crudo((HRAWINPUT)m.lParam); DispatchMessageW(&m); }
      else if (!m.hwnd && m.message == WM_LINEA) { orden((char *)m.lParam); free((char *)m.lParam); }
      else if (!m.hwnd && m.message == WM_FIN) { seguir = 0; break; }
      else DispatchMessageW(&m);
    }
  }
  if (roto || !seguir) { if (!roto) despedirse(); decir("cerrado"); }
  timeEndPeriod(1);
  return 0;
}
#else
// Fuera de Windows solo atiende las órdenes: sirve para probar el motor entero sin teclado ni mouse.
int main(int n, char **v) {
  if (n < 2 || !conectar(atoi(v[1]))) { decir("sinsaludo"); return 2; }
  nu_iniciar(&N, salida, NULL);
  decir("listo");
  static char b[1 << 16]; int lleno = 0;
  while (seguir) {
    double falta = nu_avanzar(&N, ahora()); anotarEnvio();
    if (enCola) { vaciarCola(); falta = 2; }
    struct pollfd p[2] = { { 0, POLLIN, 0 }, { enchufe, POLLIN, 0 } };
    poll(p, 2, falta < 0 ? 250 : (int)ceil(falta));
    if (p[1].revents && cortado()) break;
    if (!p[0].revents) continue;
    int k = (int)read(0, b + lleno, sizeof b - 1 - lleno);
    if (k <= 0) break;
    b[lleno += k] = 0;
    char *i = b, *f;
    while ((f = strchr(i, '\n'))) { *f = 0; orden(i); i = f + 1; }
    memmove(b, i, lleno -= (int)(i - b)); b[lleno] = 0;
  }
  despedirse(); decir("cerrado");
  return 0;
}
#endif
