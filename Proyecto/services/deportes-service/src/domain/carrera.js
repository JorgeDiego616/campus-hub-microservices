// Qué hace este archivo: tiene las reglas de las carreras que salen en el formulario
// de inscripción: con cuáles empezamos y qué nombres se aceptan para una nueva.
//
// Por qué lo creé: antes la lista estaba fija en inscripcion.js, pero ahora se pueden
// crear carreras desde la app. No uso las de academico-service porque hay horarios
// ligados a ellas y cambiarlas los afectaría.

import { ConflictoDeNegocio, ErrorDeDominio } from './errors.js';
import { limpiarTexto } from './inscripcion.js';

// Se guardan en la base solo la primera vez, cuando todavía no hay ninguna.
export const CARRERAS_INICIALES = Object.freeze([
  'Architecture',
  'Psychology',
  'Accounting',
  'Civil Engineering',
  'Mechatronics Engineering',
  'Software Engineering'
]);

const LARGO_MINIMO = 3;
const LARGO_MAXIMO = 60;

// Letras (con acentos), espacios y los signos que sí lleva una carrera, como en
// "Business & Finance" o "Design (Graphic)". Sin números ni otros símbolos.
const PATRON_CARRERA = /^\p{L}[\p{L} .,&()'’-]*$/u;

// Regresa el nombre ya limpio. El mensaje va en inglés porque lo ve el usuario.
export function validarNombreCarrera(valor) {
  const nombre = limpiarTexto(valor, 'Career name');

  if (nombre.length < LARGO_MINIMO || nombre.length > LARGO_MAXIMO) {
    throw new ErrorDeDominio(`Career name must be between ${LARGO_MINIMO} and ${LARGO_MAXIMO} characters.`);
  }
  if (!PATRON_CARRERA.test(nombre)) {
    throw new ErrorDeDominio('Career name can only contain letters.');
  }
  return nombre;
}

export function carreraRepetida() {
  return new ConflictoDeNegocio('That career already exists.');
}
