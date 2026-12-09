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
//   GET    /teams/{id}/candidates      -                 -> [CandidateResponse]  (ADMIN y COORDINADOR con DEPORTES)
//   POST   /teams/{id}/enrollments/{user_id}  EnrollmentRequest -> EnrollmentResponse (ADMIN y COORDINADOR con DEPORTES)
//   DELETE /teams/{id}/enrollments/{user_id}  -          -> TeamResponse         (ADMIN y COORDINADOR con DEPORTES)
//   GET    /careers                    -                 -> [{ career_id, name }]
//   POST   /careers                    { name }          -> { career_id, name }  (ADMIN y COORDINADOR)
//
// Nota para mí: igual que en rest-equipos.js, aquí no reviso el rol.

import { ErrorHttp } from './servidor-http.js';
import { CAMPOS_EQUIPO, equipoParaApp, exigirObjeto, exigirTexto } from './rest-equipos.js';

// usuarioId lo agregué para que el encargado sepa a quién dar de baja con
// DELETE /teams/{id}/enrollments/{user_id}. Antes la lista no lo traía y la app no tenía
// de dónde sacarlo.
const CAMPOS_INSCRIPCION = 'id usuarioId nombre apellido matricula carrera semestre inscritoEn';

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
  // Las tres de abajo son para que un ADMIN o COORDINADOR inscriba a otro alumno.
  // Los candidatos los saco de seguridad (estudiantes) y le quito los que ya están en
  // el equipo (deportes). El Gateway le pide cada parte al servicio que le toca.
  candidatos: `
    query Candidatos($equipoId: ID!) {
      estudiantes { id matricula nombre }
      inscritosDeEquipo(equipoId: $equipoId) { usuarioId }
    }`,
  inscribirAlumno: `
    mutation InscribirAlumno($equipoId: ID!, $alumnoId: ID!, $input: InscripcionEquipoInput!) {
      inscribirAlumnoEnEquipo(equipoId: $equipoId, alumnoId: $alumnoId, input: $input) {
        ${CAMPOS_INSCRIPCION}
        equipo { ${CAMPOS_EQUIPO} }
      }
    }`,
  darDeBajaAlumno: `
    mutation DarDeBajaAlumno($equipoId: ID!, $alumnoId: ID!) {
      darDeBajaAlumnoDeEquipo(equipoId: $equipoId, alumnoId: $alumnoId) { ${CAMPOS_EQUIPO} }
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
    // Es un campo nuevo; la app que no lo conoce simplemente lo ignora.
    user_id: inscripcion.usuarioId,
    first_name: inscripcion.nombre,
    last_name: inscripcion.apellido,
    student_id: inscripcion.matricula,
    career: inscripcion.carrera,
    semester: inscripcion.semestre,
    enrolled_at: inscripcion.inscritoEn
  };
}

// Los alumnos que todavía no están en el equipo, para que el gestor elija a quién
// inscribir. Solo mando id, matrícula y nombre (no correo ni carrera).
export function candidatosParaApp({ estudiantes, inscritosDeEquipo }) {
  const yaInscritos = new Set(inscritosDeEquipo.map(({ usuarioId }) => usuarioId));
  return estudiantes
    .filter((estudiante) => !yaInscritos.has(estudiante.id))
    .map((estudiante) => ({
      user_id: estudiante.id,
      student_id: estudiante.matricula,
      name: estudiante.nombre
    }));
}

// Igual que la respuesta del POST del alumno: la inscripción y el equipo actualizado.
function inscripcionConEquipo(inscripcion) {
  return {
    ...inscripcionParaApp(inscripcion),
    team: inscripcion.equipo ? equipoParaApp(inscripcion.equipo) : null
  };
}

export function carreraParaApp(carrera) {
  return { career_id: carrera.id, name: carrera.nombre };
}

// ---------------- Rutas ----------------

const INSCRIPCIONES = /^\/teams\/([^/]+)\/enrollments$/;
const MI_INSCRIPCION = /^\/teams\/([^/]+)\/enrollments\/me$/;
// El (?!me$) es para que "/enrollments/me" nunca se tome como si "me" fuera el id de
// un alumno. Así no depende del orden de la lista y la baja propia sigue igual.
const INSCRIPCION_DE_ALUMNO = /^\/teams\/([^/]+)\/enrollments\/(?!me$)([^/]+)$/;
const CANDIDATOS = /^\/teams\/([^/]+)\/candidates$/;
const CARRERAS = /^\/careers$/;

export const RUTAS_INSCRIPCIONES = [
  {
    metodo: 'POST',
    patron: INSCRIPCIONES,
    operacion: 'inscribirse',
    variables: ([equipoId], cuerpo) => ({ equipoId, input: inscripcionDesdeApp(cuerpo) }),
    // Mando también el equipo para que la app refresque los lugares sin volver a
    // pedirlo. Es null si lo borraron justo en ese momento.
    respuesta: ({ inscribirseEnEquipo: inscripcion }) => inscripcionConEquipo(inscripcion),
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
    patron: CANDIDATOS,
    operacion: 'candidatos',
    variables: ([equipoId]) => ({ equipoId }),
    respuesta: candidatosParaApp
  },
  {
    // El mismo formulario que el alumno; el alumno va en la URL.
    metodo: 'POST',
    patron: INSCRIPCION_DE_ALUMNO,
    operacion: 'inscribirAlumno',
    variables: ([equipoId, alumnoId], cuerpo) => ({ equipoId, alumnoId, input: inscripcionDesdeApp(cuerpo) }),
    respuesta: ({ inscribirAlumnoEnEquipo: inscripcion }) => inscripcionConEquipo(inscripcion),
    status: 201
  },
  {
    metodo: 'DELETE',
    patron: INSCRIPCION_DE_ALUMNO,
    operacion: 'darDeBajaAlumno',
    variables: ([equipoId, alumnoId]) => ({ equipoId, alumnoId }),
    respuesta: (data) => equipoParaApp(data.darDeBajaAlumnoDeEquipo)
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
