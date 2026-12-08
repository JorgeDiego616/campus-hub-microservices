// Qué hace este archivo: define las rutas que usa la app Android para inscribirse a un
// equipo, darse de baja, ver quiénes están inscritos, y ver o crear carreras.
//
// Por qué lo creé: rest-equipos.js ya estaba largo y esto es otra pantalla de la app (el
// formulario de inscripción). Las carreras van aquí porque es donde se usan, pero son
// de academico-service y cualquier otra pantalla las puede pedir.
//
//   POST   /teams/{id}/enrollments     EnrollmentRequest -> EnrollmentResponse   (solo ESTUDIANTE)
//   DELETE /teams/{id}/enrollments/me  -                 -> TeamResponse         (a sí mismo)
//   GET    /teams/{id}/enrollments     -                 -> [EnrollmentResponse] (ADMIN, COORDINADOR y su ENTRENADOR)
//   GET    /careers                    -                 -> [{ career_id, name }]
//   POST   /careers                    { name }          -> { career_id, name }  (ADMIN y COORDINADOR)
//
// Nota para mí: igual que en rest-equipos.js, aquí no reviso el rol.

import { ErrorHttp } from './servidor-http.js';
import { CAMPOS_EQUIPO, equipoParaApp, exigirObjeto, exigirTexto } from './rest-equipos.js';

const CAMPOS_INSCRIPCION = 'id nombre apellido matricula carrera semestre inscritoEn';

export const OPERACIONES_INSCRIPCIONES = Object.freeze({
  inscribirse: `
    mutation Inscribirse($equipoId: ID!, $input: InscripcionEquipoInput!) {
      inscribirseEnEquipo(equipoId: $equipoId, input: $input) {
        ${CAMPOS_INSCRIPCION}
        equipo { ${CAMPOS_EQUIPO} }
      }
    }`,
  darseDeBaja: `
    mutation DarseDeBaja($equipoId: ID!) {
      darseDeBajaDeEquipo(equipoId: $equipoId) { ${CAMPOS_EQUIPO} }
    }`,
  inscritos: `
    query Inscritos($equipoId: ID!) {
      inscritosDeEquipo(equipoId: $equipoId) { ${CAMPOS_INSCRIPCION} }
    }`,
  carreras: 'query Carreras { catalogoCarreras { id nombre } }',
  crearCarrera: `
    mutation CrearCarrera($nombre: String!) {
      crearCarrera(input: { nombre: $nombre }) { id nombre }
    }`
});

// ---------------- De la app a GraphQL ----------------

// EnrollmentRequest: { first_name, last_name, student_id, career, semester }. Aquí solo
// veo que vengan y sean del tipo correcto; las reglas (solo letras, del 1 al 10...)
// las revisa deportes-service.
export function inscripcionDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);

  const input = {
    nombre: exigirTexto(cuerpo, 'first_name'),
    apellido: exigirTexto(cuerpo, 'last_name'),
    matricula: exigirTexto(cuerpo, 'student_id'),
    carrera: exigirTexto(cuerpo, 'career'),
    semestre: cuerpo.semester
  };

  if (!Number.isInteger(input.semestre)) {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'The "semester" field is required and must be a whole number.');
  }
  return input;
}

function carreraDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return exigirTexto(cuerpo, 'name');
}

// ---------------- De GraphQL a la app ----------------

export function inscripcionParaApp(inscripcion) {
  return {
    enrollment_id: inscripcion.id,
    first_name: inscripcion.nombre,
    last_name: inscripcion.apellido,
    student_id: inscripcion.matricula,
    career: inscripcion.carrera,
    semester: inscripcion.semestre,
    enrolled_at: inscripcion.inscritoEn
  };
}

export function carreraParaApp(carrera) {
  return { career_id: carrera.id, name: carrera.nombre };
}

// ---------------- Rutas ----------------

const INSCRIPCIONES = /^\/teams\/([^/]+)\/enrollments$/;
const MI_INSCRIPCION = /^\/teams\/([^/]+)\/enrollments\/me$/;
const CARRERAS = /^\/careers$/;

export const RUTAS_INSCRIPCIONES = [
  {
    metodo: 'POST',
    patron: INSCRIPCIONES,
    operacion: 'inscribirse',
    variables: ([equipoId], cuerpo) => ({ equipoId, input: inscripcionDesdeApp(cuerpo) }),
    // Mando también el equipo para que la app refresque los lugares sin volver a
    // pedirlo. Es null si lo borraron justo en ese momento.
    respuesta: ({ inscribirseEnEquipo: inscripcion }) => ({
      ...inscripcionParaApp(inscripcion),
      team: inscripcion.equipo ? equipoParaApp(inscripcion.equipo) : null
    }),
    status: 201
  },
  {
    metodo: 'GET',
    patron: INSCRIPCIONES,
    operacion: 'inscritos',
    variables: ([equipoId]) => ({ equipoId }),
    respuesta: (data) => data.inscritosDeEquipo.map(inscripcionParaApp)
  },
  {
    // "me" porque cada quien solo se da de baja a sí mismo (sale de la sesión).
    metodo: 'DELETE',
    patron: MI_INSCRIPCION,
    operacion: 'darseDeBaja',
    variables: ([equipoId]) => ({ equipoId }),
    respuesta: (data) => equipoParaApp(data.darseDeBajaDeEquipo)
  },
  {
    metodo: 'GET',
    patron: CARRERAS,
    operacion: 'carreras',
    variables: () => ({}),
    respuesta: (data) => data.catalogoCarreras.map(carreraParaApp)
  },
  {
    metodo: 'POST',
    patron: CARRERAS,
    operacion: 'crearCarrera',
    variables: (_params, cuerpo) => ({ nombre: carreraDesdeApp(cuerpo) }),
    respuesta: (data) => carreraParaApp(data.crearCarrera),
    status: 201
  }
];
