// Lo que el lector (lector.c) le pasa al motor (motor.c) por mensajes de Windows.
#ifndef AVISOS_H
#define AVISOS_H
enum {
  WM_MOVIDO = WM_APP + 20, // dx, dy
  WM_BOTONES,              // códigos RI_MOUSE_*, y cuánto giró la rueda
  WM_TECLADO,              // código de la tecla, y banderas RI_KEY_*
  WM_ABSOLUTO              // el mouse no da movimiento relativo
};
#endif
