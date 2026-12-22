'use strict';
// Nombre legible de un código de tecla o botón del mouse. Lo usan el panel y la capa del juego.
const NOMBRES = { Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift der.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl der.', AltLeft: 'Alt', AltRight: 'Alt Gr',
  Tab: 'Tab', Enter: 'Enter', Backspace: 'Borrar', CapsLock: 'Mayús', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: 'º', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: 'Ñ', Quote: '´', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Insert: 'Insert', Delete: 'Supr', Home: 'Inicio', End: 'Fin', PageUp: 'Re Pág', PageDown: 'Av Pág',
  Mouse0: 'Clic izq.', Mouse1: 'Clic rueda', Mouse2: 'Clic der.', Mouse3: 'Lateral 1', Mouse4: 'Lateral 2',
  WheelUp: 'Rueda arriba', WheelDown: 'Rueda abajo' };
function nombreTecla(codigo) {
  if (!codigo) return 'Sin tecla';
  if (NOMBRES[codigo]) return NOMBRES[codigo];
  const m = /^(?:Key|Digit)(.)$/.exec(codigo) || /^Numpad(.+)$/.exec(codigo);
  return m ? (codigo.startsWith('Numpad') ? `Num ${m[1]}` : m[1]) : codigo;
}
const TECLA_VALIDA = /^[A-Za-z0-9]{1,24}$/;
// Teclas que sirven para un atajo que funciona desde cualquier ventana (no se usan para escribir).
const TECLA_GLOBAL = /^(F([1-9]|1[0-9]|2[0-4])|Insert|Home|End|PageUp|PageDown)$/;
const MOD_SCRCPY = { 'lalt,lsuper': 'Alt izq. o Windows', lalt: 'Alt izq.', lctrl: 'Ctrl izq.', ralt: 'Alt der.', rctrl: 'Ctrl der.', rsuper: 'Windows der.' };
