'use strict';
// Nombre legible de un código de tecla o botón del mouse. Lo usan el panel y la capa del juego.
const NOMBRES = { Space: 'Espacio', ShiftLeft: 'Shift', ShiftRight: 'Shift der.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl der.', AltLeft: 'Alt', AltRight: 'Alt Gr',
  Tab: 'Tab', Enter: 'Enter', Backspace: 'Borrar', CapsLock: 'Bloq Mayús', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: 'Junto al 1', Minus: 'Menos', Equal: 'Igual', Comma: 'Coma', Period: 'Punto', Slash: 'Guion', Semicolon: 'Ñ', Quote: 'Junto a Ñ', BracketLeft: 'Junto a P', BracketRight: 'Más', Backslash: 'Junto a Enter',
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
/** Pinta el tramo recorrido de cada barra. Va en su estilo porque la página no admite estilos escritos en el HTML. */
function pintarRangos(sitio) {
  const barras = sitio.matches('input[type=range]') ? [sitio] : sitio.querySelectorAll('input[type=range]');
  for (const r of barras) r.style.setProperty('--v', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
}
document.addEventListener('input', (e) => { if (e.target.type === 'range') pintarRangos(e.target); });
