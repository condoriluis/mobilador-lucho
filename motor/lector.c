// Lector del teclado y el mouse de Mobilador LcZ. Es una DLL que vive en el programa cuya ventana está delante.
// Windows 11 solo entrega todo el movimiento del mouse a ese programa: a los demás les junta los avisos y los da cada 8 ms o
// más, a saltos (medido en test/windows/ritmo.c). Aquí no se decide nada: un hilo propio, que la interfaz no puede frenar,
// pasa cada aviso al motor (motor.c), que está en otro programa y habla con el celular.
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include "avisos.h"

static HWND buzon; static volatile HWND motor; static HANDLE listo;

static LRESULT CALLBACK atender(HWND v, UINT que, WPARAM w, LPARAM l) {
  if (que == WM_APP) { // w: el buzón del motor, o 0 para dejar de escuchar
    HWND destino = (HWND)w; DWORD b = destino ? RIDEV_INPUTSINK : RIDEV_REMOVE;
    RAWINPUTDEVICE d[2] = { { 1, 6, b, destino ? v : NULL }, { 1, 2, b, destino ? v : NULL } };
    motor = destino;
    if (RegisterRawInputDevices(d, 2, sizeof d[0])) return 1;
    motor = NULL; return 0;
  }
  if (que == WM_INPUT && motor) {
    union { RAWINPUT r; BYTE b[256]; } e; UINT tam = sizeof e;
    if (GetRawInputData((HRAWINPUT)l, RID_INPUT, &e, &tam, sizeof(RAWINPUTHEADER)) != (UINT)-1) {
      if (e.r.header.dwType == RIM_TYPEKEYBOARD) { RAWKEYBOARD *k = &e.r.data.keyboard; if (k->VKey != 0xff) PostMessageW(motor, WM_TECLADO, k->MakeCode, k->Flags); }
      else if (e.r.header.dwType == RIM_TYPEMOUSE) {
        RAWMOUSE *m = &e.r.data.mouse;
        if (m->usFlags & MOUSE_MOVE_ABSOLUTE) PostMessageW(motor, WM_ABSOLUTO, 0, 0);
        else if (m->lLastX || m->lLastY) PostMessageW(motor, WM_MOVIDO, (WPARAM)(LONG_PTR)m->lLastX, m->lLastY);
        if (m->usButtonFlags) PostMessageW(motor, WM_BOTONES, m->usButtonFlags, (SHORT)m->usButtonData);
      }
    }
  }
  return DefWindowProcW(v, que, w, l);
}
static DWORD WINAPI hilo(void *modulo) {
  WNDCLASSW c = { .lpfnWndProc = atender, .hInstance = modulo, .lpszClassName = L"MobiladorLector" };
  RegisterClassW(&c);
  buzon = CreateWindowExW(0, c.lpszClassName, L"", 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, modulo, NULL);
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
  SetEvent(listo);
  for (MSG m; GetMessageW(&m, NULL, 0, 0) > 0;) DispatchMessageW(&m);
  return 0;
}
static HMODULE yo;
BOOL WINAPI DllMain(HINSTANCE h, DWORD que, LPVOID x) { (void)x; if (que == DLL_PROCESS_ATTACH) yo = h; return TRUE; }

/** Empieza a pasar los avisos a ese buzón, o deja de escuchar si es 0. Devuelve 1 si Windows lo aceptó. */
__declspec(dllexport) int lector_atender(unsigned long long destino) {
  if (!listo) {
    if (!destino) return 1;
    listo = CreateEventW(NULL, TRUE, FALSE, NULL);
    HANDLE h = CreateThread(NULL, 0, hilo, yo, 0, NULL);
    if (h) CloseHandle(h);
  }
  if (WaitForSingleObject(listo, 1000) || !buzon) return 0;
  DWORD_PTR r = 0;
  return SendMessageTimeoutW(buzon, WM_APP, (WPARAM)destino, 0, SMTO_NORMAL, 500, &r) && r;
}
