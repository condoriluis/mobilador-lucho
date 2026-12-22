'use strict';
// Nombre legible de un código de tecla o botón del mouse. Lo usan el panel y la capa del juego.
const NOMBRES = { Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift der.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl der.', AltLeft: 'Alt', AltRight: 'Alt Gr',
  Tab: 'Tab', Enter: 'Enter', Backspace: 'Borrar', CapsLock: 'Mayús', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: 'º', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: 'Ñ', Quote: '´', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Mouse0: 'Clic izq.', Mouse1: 'Rueda', Mouse2: 'Clic der.', Mouse3: 'Lateral 1', Mouse4: 'Lateral 2' };
function nombreTecla(codigo) {
  if (!codigo) return 'Sin tecla';
  if (NOMBRES[codigo]) return NOMBRES[codigo];
  const m = /^(?:Key|Digit)(.)$/.exec(codigo) || /^Numpad(.+)$/.exec(codigo);
  return m ? (codigo.startsWith('Numpad') ? `Num ${m[1]}` : m[1]) : codigo;
}
const TECLA_VALIDA = /^[A-Za-z0-9]{1,24}$/;
