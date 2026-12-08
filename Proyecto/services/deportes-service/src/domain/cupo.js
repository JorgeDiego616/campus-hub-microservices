// Qué hace este archivo: tiene las reglas del cupo de los equipos, o sea cuántos
// lugares quedan y si el equipo ya se llenó.
//
// Por qué lo creé: para que "está lleno" se calcule en un solo lugar. Si cada
// parte (la app, la inscripción, la lista) hiciera su propia cuenta, un día la
// app diría "Lugares disponibles" y al inscribirse saldría "Cupo lleno".

// El cupo con el que empieza un equipo, y el de los que ya existían antes de
// que hubiera cupos.
export const CUPO_POR_DEFECTO = 20;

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
