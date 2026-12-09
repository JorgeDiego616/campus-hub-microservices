import { GraphQLError } from 'graphql';

export const Roles = Object.freeze({
  ESTUDIANTE: 'ESTUDIANTE',
  BECARIO: 'BECARIO',
  PROFESOR: 'PROFESOR',
  COORDINADOR: 'COORDINADOR',
  ADMIN: 'ADMIN'
});

// Antes lanzaba new Error(...) y Apollo lo mandaba como INTERNAL_SERVER_ERROR (500).
// Con GraphQLError puedo decir el código real: 401 si no hay sesión y 403 si no tiene
// permiso, igual que en deportes y mapa. Los mensajes los dejo iguales.
function unauthenticated(message) {
  return new GraphQLError(message, {
    extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } }
  });
}

// La exporto porque los casos de uso también necesitan lanzar 403
// (antes ahí usaban new Error y salía como 500).
export function forbidden(message) {
  return new GraphQLError(message, {
    extensions: { code: 'FORBIDDEN', http: { status: 403 } }
  });
}

export function requireActor(actor) {
  if (!actor?.id || !actor?.rol) throw unauthenticated('You need to log in first.');
}

// Solo el propio ESTUDIANTE (o ADMIN) ve/modifica sus datos académicos.
// BECARIO ya no entra aquí: es el coordinador de becas, no un alumno, y por
// mínimo privilegio no consulta calificaciones, inscripciones ni faltas.
export function assertCanAccessStudent(actor, alumnoId) {
  requireActor(actor);
  if (actor.rol === Roles.ADMIN) return;
  if (actor.rol !== Roles.ESTUDIANTE || String(actor.id) !== String(alumnoId)) {
    throw forbidden('No tienes permiso para consultar esta información académica.');
  }
}

export function assertCanManageCatalog(actor) {
  requireActor(actor);
  if (actor.rol !== Roles.ADMIN) throw forbidden('Solo ADMIN puede administrar catálogos académicos.');
}

// El COORDINADOR solo maneja lo académico si el ADMIN le dio el permiso. Para saberlo, el
// actor tiene que venir de conPermisos (seguridad-client.js); si no trae permisos, no pasa.
const PERMISO_ACADEMICO = 'ACADEMICO';

// mensaje es el que ven los demás roles.
function assertManejaAcademico(actor, mensaje) {
  requireActor(actor);
  if (actor.rol === Roles.ADMIN) return;
  if (actor.rol !== Roles.COORDINADOR) throw forbidden(mensaje);

  if (!actor.permisos?.includes(PERMISO_ACADEMICO)) {
    throw forbidden("You don't have permission to manage academics.");
  }
}

// Las carreras, las materias y los periodos también los puede crear el COORDINADOR con
// permiso; lo demás (asignaciones, horarios sueltos...) sigue siendo solo de ADMIN.
export function assertCanManageCareers(actor) {
  assertManejaAcademico(actor, 'Only an ADMIN or COORDINADOR can create careers.');
}

export function assertCanManageSubjects(actor) {
  assertManejaAcademico(actor, 'Only an ADMIN or COORDINADOR can create subjects.');
}

export function assertCanManagePeriods(actor) {
  assertManejaAcademico(actor, 'Only an ADMIN or COORDINADOR can manage periods.');
}

// Crear, editar y borrar planes, y cambiar el límite de materias.
export function assertCanManagePlans(actor) {
  assertManejaAcademico(actor, 'Only an ADMIN or COORDINADOR can manage academic plans.');
}

// El alumno no se asigna su propia carrera.
export function assertCanAssignCareer(actor) {
  assertManejaAcademico(actor, 'Only an ADMIN or COORDINADOR can assign careers.');
}

export function assertProfessorOwnsAssignment(actor, asignacion) {
  requireActor(actor);
  if (actor.rol === Roles.ADMIN) return;
  if (actor.rol !== Roles.PROFESOR || String(actor.id) !== String(asignacion.profesorId)) {
    throw forbidden('El profesor no tiene asignada esta materia o grupo.');
  }
}

export function assertCanRegisterHours(actor, alumnoId) {
  assertCanAccessStudent(actor, alumnoId);
}

// BECARIO = coordinador de becas. Él registra las horas becarias de cualquier
// estudiante (por eso aquí NO comparo actor.id con alumnoId). ADMIN también.
// El estudiante no puede registrarse sus propias horas becarias.
// En Neo4j el permiso gql:registrarHorasBecarias es de BECARIO; esto es la segunda capa.
export function assertCanRegisterScholarshipHours(actor) {
  requireActor(actor);
  if (![Roles.ADMIN, Roles.COORDINADOR].includes(actor.rol)) {
    throw forbidden('Solo ADMIN o COORDINADOR puede registrar horas becarias.');
  }
}

export function assertCanReadScholarshipFile(actor, alumnoId) {
  requireActor(actor);
  if (actor.rol === Roles.ESTUDIANTE && String(actor.id) !== String(alumnoId)) throw forbidden('Solo puedes consultar tu expediente de becas.');
  if (![Roles.ESTUDIANTE, Roles.COORDINADOR, Roles.ADMIN].includes(actor.rol)) throw forbidden('No tienes permiso para consultar becas.');
}

export function assertCanManageScholarshipBeneficiaries(actor) {
  requireActor(actor);
  if (![Roles.COORDINADOR, Roles.ADMIN].includes(actor.rol)) throw forbidden('Solo COORDINADOR o ADMIN puede administrar beneficiarios.');
}
