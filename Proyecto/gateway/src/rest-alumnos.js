// Qué hace este archivo: define las rutas que usa la app Android para ver a los alumnos y
// asignarles su carrera.
//
// Por qué lo creé: los alumnos están en seguridad y su carrera en académico. Aquí junto
// las dos cosas para que la app reciba una sola lista.
//
//   GET /students               -              -> [StudentResponse]
//   PUT /students/{id}/career   { career_id }  -> { user_id, career_id, career }
//
// Las dos son de ADMIN y COORDINADOR; igual que en rest-equipos.js, aquí no reviso el rol.
// El buscador y el filtro "sin carrera" los hace la app con la lista que ya tiene.

import { exigirObjeto, exigirTexto } from './rest-equipos.js';

export const OPERACIONES_ALUMNOS = Object.freeze({
  // El Gateway le pide cada parte al servicio que le toca.
  alumnos: `
    query Alumnos {
      estudiantes { id matricula nombre }
      carrerasDeAlumnos { alumnoId carrera { id nombre } }
    }`,
  asignarCarrera: `
    mutation AsignarCarrera($alumnoId: ID!, $carreraId: ID!) {
      asignarCarrera(alumnoId: $alumnoId, carreraId: $carreraId) { alumnoId carrera { id nombre } }
    }`
});

// user_id es el que se manda en la URL; student_id es la matrícula. career_id y career
// son null si el alumno todavía no tiene carrera.
export function alumnosParaApp({ estudiantes, carrerasDeAlumnos }) {
  const carreraDe = new Map(carrerasDeAlumnos.map(({ alumnoId, carrera }) => [alumnoId, carrera]));

  return estudiantes.map((estudiante) => {
    const carrera = carreraDe.get(estudiante.id);
    return {
      user_id: estudiante.id,
      student_id: estudiante.matricula,
      name: estudiante.nombre,
      career_id: carrera?.id ?? null,
      career: carrera?.nombre ?? null
    };
  });
}

function carreraElegida(cuerpo) {
  exigirObjeto(cuerpo);
  return exigirTexto(cuerpo, 'career_id');
}

const ALUMNOS = /^\/students$/;
const CARRERA_DE_ALUMNO = /^\/students\/([^/]+)\/career$/;

export const RUTAS_ALUMNOS = [
  {
    metodo: 'GET',
    patron: ALUMNOS,
    operacion: 'alumnos',
    variables: () => ({}),
    respuesta: alumnosParaApp
  },
  {
    metodo: 'PUT',
    patron: CARRERA_DE_ALUMNO,
    operacion: 'asignarCarrera',
    variables: ([alumnoId], cuerpo) => ({ alumnoId, carreraId: carreraElegida(cuerpo) }),
    respuesta: ({ asignarCarrera: { alumnoId, carrera } }) => ({
      user_id: alumnoId,
      career_id: carrera.id,
      career: carrera.nombre
    })
  }
];
