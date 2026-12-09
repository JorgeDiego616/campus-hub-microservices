import { GraphQLError } from 'graphql';

export const Roles = Object.freeze({
  ADMIN: 'ADMIN',
  PROFESOR: 'PROFESOR',
  ENTRENADOR: 'ENTRENADOR',
  COORDINADOR: 'COORDINADOR',
  ESTUDIANTE: 'ESTUDIANTE'
});

// Copia de las relaciones [:INHERITS] de Neo4j (rol -> roles que hereda).
// La decisión principal ya la toma el Gateway con Neo4j; esto es la segunda
// capa por si alguien llama al subgrafo directo. Le faltaba COORDINADOR.
const ROLE_INHERITANCE = Object.freeze({
  ADMIN: ['PROFESOR', 'ENTRENADOR', 'COORDINADOR'],
  PROFESOR: ['ESTUDIANTE'],
  ENTRENADOR: ['ESTUDIANTE'],
  COORDINADOR: ['ESTUDIANTE'],
  ESTUDIANTE: []
});

export function effectiveRoles(actor) {
  if (Array.isArray(actor?.roles) && actor.roles.length > 0) {
    return new Set(actor.roles);
  }

  const result = new Set();
  const visit = (rol) => {
    if (!rol || result.has(rol)) return;
    result.add(rol);
    for (const padre of ROLE_INHERITANCE[rol] ?? []) visit(padre);
  };
  visit(actor?.rol);
  return result;
}

export function requireActor(actor) {
  if (!actor?.id || !actor?.rol) {
    throw new GraphQLError('You need to log in first.', {
      extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } }
    });
  }
}

export function assertAnyRole(actor, permitidos) {
  requireActor(actor);
  const roles = effectiveRoles(actor);
  if (!permitidos.some((rol) => roles.has(rol))) {
    throw new GraphQLError("You don't have permission to do this.", {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

export function assertCanReadSports(actor) {
  requireActor(actor);
}

// Antes esta también cubría registrarEquipo; ahora solo es para las prácticas.
export function assertCanManageSports(actor) {
  assertAnyRole(actor, [Roles.ADMIN, Roles.ENTRENADOR]);
}

// El COORDINADOR solo maneja deportes si el ADMIN le dio el permiso. Para saberlo, el
// actor tiene que venir de conPermisos (seguridad-client.js); si no trae permisos, no pasa.
const PERMISO_DEPORTES = 'DEPORTES';

function assertTienePermiso(actor) {
  if (actor.rol === Roles.COORDINADOR && !actor.permisos?.includes(PERMISO_DEPORTES)) {
    throw new GraphQLError("You don't have permission to manage sports.", {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// Crear, editar y borrar equipos: ADMIN y COORDINADOR con permiso. Al ENTRENADOR se lo
// quitamos, pero sigue pudiendo registrar prácticas con la función de arriba.
export function assertCanManageTeams(actor) {
  assertAnyRole(actor, [Roles.ADMIN, Roles.COORDINADOR]);
  assertTienePermiso(actor);
}

export function assertCanManageCompetitions(actor) {
  assertAnyRole(actor, [Roles.ADMIN, Roles.COORDINADOR]);
  assertTienePermiso(actor);
}

export function assertCanReadCompetitions(actor) {
  requireActor(actor);
}

export function assertCanManageCompetitionResult(actor) {
  assertAnyRole(actor, [Roles.ADMIN, Roles.COORDINADOR, Roles.ENTRENADOR]);
  assertTienePermiso(actor);
}

// ¿Está a cargo de este equipo? ADMIN y COORDINADOR con permiso, de cualquiera; el
// ENTRENADOR solo de los que le asignaron. Esto Neo4j no lo puede revisar, porque él
// sabe el rol pero no de quién es cada equipo.
function estaACargo(actor, equipo) {
  assertTienePermiso(actor);

  const roles = effectiveRoles(actor);
  if (roles.has(Roles.ADMIN) || roles.has(Roles.COORDINADOR)) return true;

  return roles.has(Roles.ENTRENADOR) && equipo.entrenadorId === actor.id;
}

export function assertCanEditCapacity(actor, equipo) {
  requireActor(actor);

  if (!estaACargo(actor, equipo)) {
    throw new GraphQLError('You can only edit the capacity of the teams assigned to you.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// La lista trae nombres y matrículas, por eso no la ven los demás estudiantes.
export function assertCanSeeEnrolled(actor, equipo) {
  requireActor(actor);

  if (!estaACargo(actor, equipo)) {
    throw new GraphQLError('You can only see the students of the teams assigned to you.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// Registrar práctica usa la misma regla que la lista (a cargo del equipo), pero
// antes reutilizaba assertCanSeeEnrolled y el error decía "see the students",
// que no tiene nada que ver con prácticas. Por eso le hice la suya.
export function assertCanRegisterPractice(actor, equipo) {
  requireActor(actor);

  if (!estaACargo(actor, equipo)) {
    throw new GraphQLError('You can only register practices for the teams assigned to you.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// Inscribirse es solo para ESTUDIANTE. No uso assertAnyRole porque los demás roles
// heredan de ESTUDIANTE y también pasarían (hasta el ADMIN).
export function assertCanEnroll(actor) {
  requireActor(actor);

  if (actor.rol !== Roles.ESTUDIANTE) {
    throw new GraphQLError('Only students can enroll in teams.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// ---------------- Eventos y QR ----------------

// Los mismos roles que en Neo4j pueden entrar a la pantalla "Crear evento / QR"
// (qr_screen en neo4j-routes.js). ADMIN los hereda a todos.
export const GESTORES_EVENTOS = Object.freeze([
  Roles.ENTRENADOR,
  Roles.PROFESOR,
  Roles.COORDINADOR
]);

export function puedeGestionarEventos(actor) {
  if (!actor?.id || !actor?.rol) return false;
  const roles = effectiveRoles(actor);
  return GESTORES_EVENTOS.some((rol) => roles.has(rol));
}

// Ver eventos y su capacidad: cualquiera con sesión (el estudiante entra a
// registration_screen para inscribirse).
export function assertCanReadEvents(actor) {
  requireActor(actor);
}

export function assertCanManageEvents(actor) {
  assertAnyRole(actor, GESTORES_EVENTOS);
}

// La lista de asistentes trae nombres y emails (datos personales), así que
// solo la ve quien creó el evento o un ADMIN. Mínimo privilegio: otro
// entrenador no tiene por qué ver los asistentes de un evento ajeno.
export function esDuenoDelEvento(actor, evento) {
  if (!actor?.id || !evento) return false;
  return evento.creadoPor === actor.id || effectiveRoles(actor).has(Roles.ADMIN);
}

// Escanear es igual: solo en sus eventos. También reviso el rol, por si a quien lo creó
// después lo hicieron estudiante.
export function assertPuedeEscanear(actor, evento) {
  assertCanManageEvents(actor);
  if (!esDuenoDelEvento(actor, evento)) {
    throw new GraphQLError('Only the person who created the event or an ADMIN can scan its QR codes.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

export function assertPuedeVerAsistentes(actor, evento) {
  requireActor(actor);
  if (!esDuenoDelEvento(actor, evento)) {
    throw new GraphQLError('Solo quien creó el evento o un ADMIN puede ver sus asistentes.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// Editar o cancelar cambia el ciclo de vida completo del evento, no solo un
// ticket. Por eso el creador debe seguir siendo un gestor; ADMIN puede actuar
// como respaldo operativo.
export function assertPuedeGestionarEvento(actor, evento) {
  assertCanManageEvents(actor);
  if (!esDuenoDelEvento(actor, evento)) {
    throw new GraphQLError('Solo quien creó el evento o un ADMIN puede administrarlo.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// ---------------- Tarjetas de noticias (pestaña NEWS) ----------------

// Las tarjetas son del lado académico: las maneja el ADMIN o el COORDINADOR al que el ADMIN
// le dio el permiso ACADEMICO. Igual que con DEPORTES, el actor tiene que venir de
// conPermisos para traer sus permisos.
const PERMISO_ACADEMICO = 'ACADEMICO';

export function assertCanManageNewsCards(actor) {
  assertAnyRole(actor, [Roles.ADMIN, Roles.COORDINADOR]);
  if (actor.rol === Roles.COORDINADOR && !actor.permisos?.includes(PERMISO_ACADEMICO)) {
    throw new GraphQLError("You don't have permission to manage academics.", {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}

// ¿Puede editar o borrar esta tarjeta? El ADMIN, cualquiera; el coordinador, solo las que él
// creó. No lanza error porque también la uso para decirle a la app si muestra los botones.
export function puedeEditarTarjeta(actor, tarjeta) {
  if (!actor?.id) return false;
  if (effectiveRoles(actor).has(Roles.ADMIN)) return true;

  return actor.rol === Roles.COORDINADOR
    && Boolean(actor.permisos?.includes(PERMISO_ACADEMICO))
    && tarjeta.autorId === actor.id;
}

export function assertCanEditNewsCard(actor, tarjeta) {
  assertCanManageNewsCards(actor);
  if (!puedeEditarTarjeta(actor, tarjeta)) {
    throw new GraphQLError('Only the person who created this card or an ADMIN can change it.', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } }
    });
  }
}
