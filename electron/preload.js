'use strict';
// Único puente entre la interfaz y el programa. La interfaz no tiene acceso a Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pedir: (orden, dato) => ipcRenderer.invoke('orden', String(orden), dato),
  alCambiar: (fn) => { ipcRenderer.on('estado', (_e, estado) => fn(estado)); },
  toque: (accion, id, x, y) => ipcRenderer.send('toque', accion, id, x, y),
  alJuego: (fn) => { ipcRenderer.on('juego', (_e, dato) => fn(dato)); },
});
