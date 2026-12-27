// Mide cuántos avisos del mouse entrega Windows según quién lo lea y qué ventana esté delante.
//   ritmo delante                 pone una ventana delante, escribe su número y espera
//   ritmo FORMA [ventana]         lee el mouse 2,5 s y escribe los avisos recibidos
// Formas: fondo (otro programa, como el motor hasta la 0.4.1), hija (ventana hija de la de delante), colas (comparte la
// entrada con la de delante), hilo (otro hilo del mismo programa que está delante) y propia (su ventana está delante).
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static double ahora(void) { LARGE_INTEGER f, c; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&c); return c.QuadPart * 1000.0 / f.QuadPart; }
static HWND ponerDelante(void) {
  WNDCLASSW k = { .lpfnWndProc = DefWindowProcW, .hInstance = GetModuleHandleW(NULL), .lpszClassName = L"ritmo" };
  RegisterClassW(&k);
  HWND v = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, L"ritmo", L"ritmo", WS_POPUP | WS_VISIBLE, 0, 0, 400, 300, NULL, NULL, k.hInstance, NULL);
  keybd_event(VK_MENU, 0, 0, 0); keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0); // Windows solo deja pasar delante a quien acaba de recibir una tecla
  SetForegroundWindow(v); SetFocus(v);
  return v;
}
static int menor(const void *a, const void *b) { double d = *(const double *)a - *(const double *)b; return d < 0 ? -1 : d > 0; }
static void leer(const char *forma, HWND destino, DWORD banderas) {
  static double h[20000]; int n = 0; long suma = 0; double fin = ahora() + 2500, antes = 0; MSG m;
  RAWINPUTDEVICE d = { 1, 2, banderas, destino };
  if (!RegisterRawInputDevices(&d, 1, sizeof d)) { printf("%s error %lu\n", forma, GetLastError()); return; }
  printf("listo\n"); fflush(stdout);
  while (ahora() < fin) {
    MsgWaitForMultipleObjectsEx(0, NULL, 20, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
      if (m.message == WM_INPUT) {
        RAWINPUT e; UINT t = sizeof e;
        if (GetRawInputData((HRAWINPUT)m.lParam, RID_INPUT, &e, &t, sizeof(RAWINPUTHEADER)) != (UINT)-1 && e.data.mouse.lLastX) { double c = ahora(); if (antes && n < 20000) h[n++] = c - antes; antes = c; suma += e.data.mouse.lLastX; }
      }
      DispatchMessageW(&m);
    }
  }
  qsort(h, n, sizeof *h, menor);
  printf("resultado %s avisos=%d recorrido=%ld mitad=%.2f p95=%.2f p99=%.2f\n", forma, n + (antes > 0), suma, n ? h[n / 2] : 0, n ? h[n * 95 / 100] : 0, n ? h[n * 99 / 100] : 0); fflush(stdout);
}
static HWND buzon(HWND padre, DWORD estilo) { return CreateWindowExW(0, L"STATIC", L"", estilo, 0, 0, 1, 1, padre, NULL, NULL, NULL); }
static DWORD WINAPI otroHilo(void *x) { (void)x; leer("hilo", buzon(HWND_MESSAGE, 0), RIDEV_INPUTSINK); return 0; }

int main(int n, char **v) {
  const char *f = n > 1 ? v[1] : ""; HWND ajena = n > 2 ? (HWND)(uintptr_t)strtoull(v[2], NULL, 10) : NULL; MSG m;
  SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
  if (!strcmp(f, "delante")) {
    HWND w = ponerDelante(); printf("ventana %llu delante=%d\n", (unsigned long long)(uintptr_t)w, GetForegroundWindow() == w); fflush(stdout);
    while (GetMessageW(&m, NULL, 0, 0) > 0) DispatchMessageW(&m);
  } else if (!strcmp(f, "propia")) { HWND w = ponerDelante(); printf("delante=%d\n", GetForegroundWindow() == w); leer(f, w, 0); }
  else if (!strcmp(f, "hilo")) {
    HWND w = ponerDelante(); printf("delante=%d\n", GetForegroundWindow() == w); fflush(stdout); HANDLE h = CreateThread(NULL, 0, otroHilo, NULL, 0, NULL);
    while (MsgWaitForMultipleObjects(1, &h, FALSE, INFINITE, QS_ALLINPUT)) while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
  } else if (!strcmp(f, "hija")) leer(f, buzon(ajena, WS_CHILD | WS_VISIBLE), RIDEV_INPUTSINK);
  else if (!strcmp(f, "colas")) { PeekMessageW(&m, NULL, 0, 0, PM_NOREMOVE); if (!AttachThreadInput(GetCurrentThreadId(), GetWindowThreadProcessId(ajena, NULL), TRUE)) printf("sin colas %lu\n", GetLastError()); leer(f, buzon(HWND_MESSAGE, 0), RIDEV_INPUTSINK); }
  else leer("fondo", buzon(HWND_MESSAGE, 0), RIDEV_INPUTSINK);
  return 0;
}
