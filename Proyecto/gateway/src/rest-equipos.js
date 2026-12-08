// Qué hace este archivo: define las rutas /teams que usa la app Android para
// ver, crear, editar y borrar equipos. Traduce el JSON de la app (name, sport,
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
// Nota para mí: aquí no reviso el rol. Eso lo hacen Neo4j en el Gateway y
// deportes-service, igual que si la mutación llegara directo por GraphQL.

import { ErrorHttp } from './servidor-http.js';

const CAMPOS_EQUIPO = 'id nombre deporte categoria entrenador fotoUrl';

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
  eliminarEquipo: 'mutation EliminarEquipo($id: ID!) { eliminarEquipo(id: $id) { id } }'
});

// ---------------- De la app a GraphQL ----------------

// Si falta un campo, GraphQL contesta en inglés algo como 'Variable "$nombre"
// of required type...'. Lo reviso antes para que la app pueda mostrar el mensaje.
function exigirTexto(peticion, campo) {
  if (typeof peticion[campo] !== 'string') {
    throw new ErrorHttp(400, 'BAD_REQUEST', `El campo "${campo}" es obligatorio y debe ser texto.`);
  }
  return peticion[campo];
}

// Igual, pero el campo puede faltar (o venir null): se manda null y
// deportes-service decide qué hacer.
function textoOpcional(peticion, campo) {
  return peticion[campo] === undefined || peticion[campo] === null
    ? null
    : exigirTexto(peticion, campo);
}

// TeamRequest: { name, sport, category, coach_name?, photo_url? }. Que no vengan vacíos y que la
// categoría exista lo revisa deportes-service (Equipo.validarDatos).
export function equipoDesdeApp(cuerpo) {
  if (!cuerpo || Array.isArray(cuerpo) || typeof cuerpo !== 'object') {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'El cuerpo debe ser un objeto JSON.');
  }

  return {
    nombre: exigirTexto(cuerpo, 'name'),
    deporte: exigirTexto(cuerpo, 'sport'),
    categoria: exigirTexto(cuerpo, 'category'),
    entrenador: textoOpcional(cuerpo, 'coach_name'),
    fotoUrl: textoOpcional(cuerpo, 'photo_url')
  };
}

// ---------------- De GraphQL a la app ----------------

// TeamResponse. La categoría va en mayúsculas (VARONIL, FEMENIL, MIXTO) para
// que en Kotlin sea un enum con los mismos nombres.
export function equipoParaApp(equipo) {
  return {
    team_id: equipo.id,
    name: equipo.nombre,
    sport: equipo.deporte,
    category: equipo.categoria,
    coach_name: equipo.entrenador,
    photo_url: equipo.fotoUrl
  };
}

// ---------------- Rutas ----------------

const LISTA = /^\/teams$/;
const UNO = /^\/teams\/([^/]+)$/;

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
    noExiste: 'El equipo no existe.'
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
  }
];
