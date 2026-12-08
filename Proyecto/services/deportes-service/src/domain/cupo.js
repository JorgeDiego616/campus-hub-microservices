// Qué hace este archivo: tiene las reglas del cupo de los equipos, o sea cuántos
// lugares quedan y si el equipo ya se llenó.
//
// Por qué lo creé: para que "está lleno" se calcule en un solo lugar. Si cada
// parte (la app, la inscripción, la lista) hiciera su propia cuenta, un día la
// app diría "Lugares disponibles" y al inscribirse saldría "Cupo lleno".

import { ConflictoDeNegocio, ErrorDeDominio } from './errors.js';

// El cupo con el que empieza un equipo, y el de los que ya existían antes de
// que hubiera cupos.
export const CUPO_POR_DEFECTO = 20;

// Tope para que un dedazo (2000 en vez de 20) no se guarde.
export const CUPO_MAXIMO = 500;

export const EstadoCupo = Object.freeze({
  DISPONIBLE: 'DISPONIBLE', // la app pone "Lugares disponibles" en verde
  LLENO: 'LLENO' // la app pone "Cupo lleno" en rojo
});

// Nunca negativo, aunque alguien baje el cupo directo en la base de datos.
export function lugaresDelEquipo({ cupo, inscritos }) {
  return Math.max(0, cupo - inscritos);
}

export function estadoDelCupo(equipo) {
  return lugaresDelEquipo(equipo) > 0 ? EstadoCupo.DISPONIBLE : EstadoCupo.LLENO;
}

// Los mensajes van en inglés porque son los que ve el usuario en la app.
export function validarCupo(cupo) {
  if (!Number.isInteger(cupo) || cupo < 1 || cupo > CUPO_MAXIMO) {
    throw new ErrorDeDominio(`Capacity must be a whole number between 1 and ${CUPO_MAXIMO}.`);
  }
}

export function equipoLleno() {
  return new ConflictoDeNegocio('This team is full.');
}

// No se puede bajar el cupo a menos de los que ya están inscritos: habría que
// sacar a alguien y el sistema no puede decidir a quién.
export function cupoMenorQueInscritos(inscritos) {
  return new ConflictoDeNegocio(
    `This team already has ${inscritos} enrolled, so its capacity can't be lower than that.`
  );
}
