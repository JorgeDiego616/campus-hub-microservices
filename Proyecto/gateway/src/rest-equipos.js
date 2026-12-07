// Qué hace este archivo: define las rutas /teams que usa la app Android para
// ver, crear, editar y borrar equipos. Traduce el JSON de la app (name, sport,
// category) a las operaciones GraphQL de deportes-service y, de regreso,
// convierte la respuesta al JSON que lee la app.
//
// Por qué lo creé: la app habla REST y los equipos solo estaban en GraphQL. Lo
// separé de rest-eventos.js para no revolver equipos con eventos y QR. Aquí solo
// van las rutas; quien recibe la petición, la ejecuta y contesta los errores
// sigue siendo crearManejadorRest de rest-eventos.js.
//
//   GET    /teams        -            -> [TeamResponse]   (cualquiera con sesión)
//   GET    /teams/{id}   -            -> TeamResponse     (cualquiera con sesión)
//   POST   /teams        TeamRequest  -> TeamResponse     (solo ADMIN)
//   PUT    /teams/{id}   TeamRequest  -> TeamResponse     (solo ADMIN)
//   DELETE /teams/{id}   -            -> { team_id, deleted } (solo ADMIN)
//
// Nota para mí: aquí no reviso si es ADMIN. Eso lo hacen Neo4j en el Gateway y
// deportes-service, igual que si la mutación llegara directo por GraphQL.

import { ErrorHttp } from './servidor-http.js';

const CAMPOS_EQUIPO = 'id nombre deporte categoria';

export const OPERACIONES_EQUIPOS = Object.freeze({
  equipos: `query Equipos { allEquipos { ${CAMPOS_EQUIPO} } }`,
  equipo: `query Equipo($id: ID!) { verEquipo(id: $id) { ${CAMPOS_EQUIPO} } }`,
  crearEquipo: `
    mutation CrearEquipo($nombre: String!, $deporte: String!, $categoria: String!) {
      registrarEquipo(nombre: $nombre, deporte: $deporte, categoria: $categoria) { ${CAMPOS_EQUIPO} }
    }`,
  actualizarEquipo: `
    mutation ActualizarEquipo($id: ID!, $nombre: String!, $deporte: String!, $categoria: String!) {
      actualizarEquipo(id: $id, nombre: $nombre, deporte: $deporte, categoria: $categoria) { ${CAMPOS_EQUIPO} }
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

// TeamRequest: { name, sport, category }. Que no vengan vacíos y que la
// categoría exista lo revisa deportes-service (Equipo.validarDatos).
export function equipoDesdeApp(cuerpo) {
  if (!cuerpo || Array.isArray(cuerpo) || typeof cuerpo !== 'object') {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'El cuerpo debe ser un objeto JSON.');
  }

  return {
    nombre: exigirTexto(cuerpo, 'name'),
    deporte: exigirTexto(cuerpo, 'sport'),
    categoria: exigirTexto(cuerpo, 'category')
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
    category: equipo.categoria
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
