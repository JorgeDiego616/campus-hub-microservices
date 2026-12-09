// Qué hace este archivo: define las rutas /teams que usa la app Android para
// ver, crear, editar y borrar equipos, cambiarles el cupo y asignarles
// entrenador. Traduce el JSON de la app (name, sport,
// category...) a las operaciones GraphQL de deportes-service y, de regreso,
// convierte la respuesta al JSON que lee la app.
//
// Por qué lo creé: la app habla REST y los equipos solo estaban en GraphQL. Lo
// separé de rest-eventos.js para no revolver equipos con eventos y QR. Aquí solo
// van las rutas; quien recibe la petición, la ejecuta y contesta los errores
// sigue siendo crearManejadorRest de rest-eventos.js.
//
//   GET    /teams        -            -> [TeamResponse]   (cualquiera con sesión)
//   GET    /teams/{id}   -            -> TeamResponse     (cualquiera con sesión)
//   POST   /teams        TeamRequest  -> TeamResponse     (ADMIN y COORDINADOR)
//   PUT    /teams/{id}   TeamRequest  -> TeamResponse     (ADMIN y COORDINADOR)
//   DELETE /teams/{id}   -            -> { team_id, deleted } (ADMIN y COORDINADOR)
//
//   PUT    /teams/{id}/capacity  { capacity }  -> TeamResponse (ADMIN, COORDINADOR y su ENTRENADOR)
//   PUT    /teams/{id}/coach     { coach_id }  -> TeamResponse (ADMIN y COORDINADOR)
//   DELETE /teams/{id}/coach     -             -> TeamResponse (ADMIN y COORDINADOR)
//   GET    /coaches              -             -> [{ coach_id, name }] (ADMIN y COORDINADOR)
//
// Nota para mí: aquí no reviso el rol. Eso lo hacen Neo4j en el Gateway y
// deportes-service, igual que si la mutación llegara directo por GraphQL.

import { ErrorHttp } from './servidor-http.js';

// Lo que está con export y no es de equipos también lo usa rest-inscripciones.js.
export const CAMPOS_EQUIPO = `
  id nombre deporte categoria entrenador entrenadorId fotoUrl
  cupo inscritos lugaresDisponibles estadoCupo estoyInscrito`;

// ---------------- Catálogos app <-> GraphQL ----------------

// La app va en inglés pero en MongoDB las categorías están en español. Las
// traduzco aquí para no tener que cambiar los equipos que ya están guardados.
const CATEGORIA_DESDE_APP = Object.freeze({ MEN: 'VARONIL', WOMEN: 'FEMENIL', MIXED: 'MIXTO' });
// Con export porque rest-partidos.js también enseña la categoría.
export const CATEGORIA_A_APP = Object.freeze({ VARONIL: 'MEN', FEMENIL: 'WOMEN', MIXTO: 'MIXED' });

// AVAILABLE = "Spots available" (verde), FULL = "Team full" (rojo).
const ESTADO_CUPO_A_APP = Object.freeze({ DISPONIBLE: 'AVAILABLE', LLENO: 'FULL' });

// ---------------- Operaciones GraphQL ----------------

export const OPERACIONES_EQUIPOS = Object.freeze({
  equipos: `query Equipos { allEquipos { ${CAMPOS_EQUIPO} } }`,
  equipo: `query Equipo($id: ID!) { verEquipo(id: $id) { ${CAMPOS_EQUIPO} } }`,
  crearEquipo: `
    mutation CrearEquipo(
      $nombre: String!, $deporte: String!, $categoria: String!, $entrenador: String, $fotoUrl: String
    ) {
      registrarEquipo(
        nombre: $nombre, deporte: $deporte, categoria: $categoria, entrenador: $entrenador, fotoUrl: $fotoUrl
      ) { ${CAMPOS_EQUIPO} }
    }`,
  actualizarEquipo: `
    mutation ActualizarEquipo(
      $id: ID!, $nombre: String!, $deporte: String!, $categoria: String!, $entrenador: String, $fotoUrl: String
    ) {
      actualizarEquipo(
        id: $id, nombre: $nombre, deporte: $deporte, categoria: $categoria, entrenador: $entrenador, fotoUrl: $fotoUrl
      ) { ${CAMPOS_EQUIPO} }
    }`,
  eliminarEquipo: 'mutation EliminarEquipo($id: ID!) { eliminarEquipo(id: $id) { id } }',
  actualizarCupo: `
    mutation ActualizarCupo($id: ID!, $cupo: Int!) {
      actualizarCupo(equipoId: $id, cupo: $cupo) { ${CAMPOS_EQUIPO} }
    }`,
  asignarEntrenador: `
    mutation AsignarEntrenador($id: ID!, $entrenadorId: ID!) {
      asignarEntrenador(equipoId: $id, entrenadorId: $entrenadorId) { ${CAMPOS_EQUIPO} }
    }`,
  quitarEntrenador: `
    mutation QuitarEntrenador($id: ID!) {
      quitarEntrenador(equipoId: $id) { ${CAMPOS_EQUIPO} }
    }`,
  // Esta la contesta seguridad-service, que es donde viven los usuarios.
  entrenadores: 'query Entrenadores { entrenadores { id nombre } }'
});

// ---------------- De la app a GraphQL ----------------

export function exigirObjeto(cuerpo) {
  if (!cuerpo || Array.isArray(cuerpo) || typeof cuerpo !== 'object') {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'The body must be a JSON object.');
  }
}

// Si falta un campo, GraphQL contesta en inglés algo como 'Variable "$nombre"
// of required type...'. Lo reviso antes para que la app pueda mostrar el mensaje.
export function exigirTexto(peticion, campo) {
  if (typeof peticion[campo] !== 'string') {
    throw new ErrorHttp(400, 'BAD_REQUEST', `The "${campo}" field is required and must be text.`);
  }
  return peticion[campo];
}

// Igual, pero el campo puede faltar (o venir null): se manda null y
// deportes-service decide qué hacer.
export function textoOpcional(peticion, campo) {
  return peticion[campo] === undefined || peticion[campo] === null
    ? null
    : exigirTexto(peticion, campo);
}

// "men" también vale. Si no existe la rechazo aquí, porque el mensaje de
// deportes-service diría las categorías en español.
function categoriaDesdeApp(cuerpo) {
  const categoria = exigirTexto(cuerpo, 'category').trim().toUpperCase();

  if (!Object.hasOwn(CATEGORIA_DESDE_APP, categoria)) {
    const validas = Object.keys(CATEGORIA_DESDE_APP).join(', ');
    throw new ErrorHttp(400, 'BAD_REQUEST', `Category must be one of: ${validas}.`);
  }
  return CATEGORIA_DESDE_APP[categoria];
}

// { capacity }. El mínimo y el máximo los revisa deportes-service.
function cupoDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);

  if (!Number.isInteger(cuerpo.capacity)) {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'The "capacity" field is required and must be a whole number.');
  }
  return cuerpo.capacity;
}

// { coach_id }: el id que la app recibió en GET /coaches.
function entrenadorDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return exigirTexto(cuerpo, 'coach_id');
}

// TeamRequest: { name, sport, category, coach_name?, photo_url? }. Que no vengan
// vacíos lo revisa deportes-service (Equipo.validarDatos).
export function equipoDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);

  return {
    nombre: exigirTexto(cuerpo, 'name'),
    deporte: exigirTexto(cuerpo, 'sport'),
    categoria: categoriaDesdeApp(cuerpo),
    entrenador: textoOpcional(cuerpo, 'coach_name'),
    fotoUrl: textoOpcional(cuerpo, 'photo_url')
  };
}

// ---------------- De GraphQL a la app ----------------

// TeamResponse. category (MEN, WOMEN, MIXED) y status (AVAILABLE, FULL) van en
// mayúsculas para que en Kotlin sean enums con los mismos nombres. coach_id es
// null si el equipo no tiene entrenador asignado. already_enrolled depende de quién
// pregunta: con eso la app sabe si poner el botón de inscribirse o el de darse de baja.
export function equipoParaApp(equipo) {
  return {
    team_id: equipo.id,
    name: equipo.nombre,
    sport: equipo.deporte,
    category: CATEGORIA_A_APP[equipo.categoria] ?? equipo.categoria,
    coach_name: equipo.entrenador,
    coach_id: equipo.entrenadorId,
    photo_url: equipo.fotoUrl,
    capacity: equipo.cupo,
    enrolled: equipo.inscritos,
    spots_left: equipo.lugaresDisponibles,
    status: ESTADO_CUPO_A_APP[equipo.estadoCupo],
    already_enrolled: equipo.estoyInscrito
  };
}

export function entrenadorParaApp(entrenador) {
  return { coach_id: entrenador.id, name: entrenador.nombre };
}

// ---------------- Rutas ----------------

const LISTA = /^\/teams$/;
const UNO = /^\/teams\/([^/]+)$/;
const CUPO = /^\/teams\/([^/]+)\/capacity$/;
const ENTRENADOR = /^\/teams\/([^/]+)\/coach$/;
const ENTRENADORES = /^\/coaches$/;

export const RUTAS_EQUIPOS = [
  {
    metodo: 'GET',
    patron: LISTA,
    operacion: 'equipos',
    variables: () => ({}),
    respuesta: (data) => data.allEquipos.map(equipoParaApp)
  },
  {
    metodo: 'GET',
    patron: UNO,
    operacion: 'equipo',
    variables: ([id]) => ({ id }),
    respuesta: (data) => (data.verEquipo ? equipoParaApp(data.verEquipo) : null),
    noExiste: 'The team does not exist.'
  },
  {
    metodo: 'POST',
    patron: LISTA,
    operacion: 'crearEquipo',
    variables: (_params, cuerpo) => equipoDesdeApp(cuerpo),
    respuesta: (data) => equipoParaApp(data.registrarEquipo),
    status: 201
  },
  {
    metodo: 'PUT',
    patron: UNO,
    operacion: 'actualizarEquipo',
    // El id sale de la URL; si el JSON trae otro, se ignora.
    variables: ([id], cuerpo) => ({ id, ...equipoDesdeApp(cuerpo) }),
    respuesta: (data) => equipoParaApp(data.actualizarEquipo)
  },
  {
    metodo: 'DELETE',
    patron: UNO,
    operacion: 'eliminarEquipo',
    variables: ([id]) => ({ id }),
    respuesta: (data) => ({ team_id: data.eliminarEquipo.id, deleted: true })
  },
  {
    metodo: 'PUT',
    patron: CUPO,
    operacion: 'actualizarCupo',
    variables: ([id], cuerpo) => ({ id, cupo: cupoDesdeApp(cuerpo) }),
    respuesta: (data) => equipoParaApp(data.actualizarCupo)
  },
  {
    metodo: 'PUT',
    patron: ENTRENADOR,
    operacion: 'asignarEntrenador',
    variables: ([id], cuerpo) => ({ id, entrenadorId: entrenadorDesdeApp(cuerpo) }),
    respuesta: (data) => equipoParaApp(data.asignarEntrenador)
  },
  {
    metodo: 'DELETE',
    patron: ENTRENADOR,
    operacion: 'quitarEntrenador',
    variables: ([id]) => ({ id }),
    // Regreso el equipo (no solo "deleted") para que la app refresque la pantalla.
    respuesta: (data) => equipoParaApp(data.quitarEntrenador)
  },
  {
    metodo: 'GET',
    patron: ENTRENADORES,
    operacion: 'entrenadores',
    variables: () => ({}),
    respuesta: (data) => data.entrenadores.map(entrenadorParaApp)
  }
];
