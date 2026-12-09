// Qué hace este archivo: define las rutas que usa la app Android para ver, crear, editar,
// finalizar y borrar los partidos sencillos de la app (en deportes-service se llaman encuentros).
//
// Por qué lo creé: los partidos solo estaban en GraphQL y la app habla REST. Va en su propio
// archivo porque es otra pestaña de la app. Los partidos de torneos del web (crearPartido,
// registrarResultado...) no pasan por aquí y no los toqué.
//
//   GET    /matches              -              -> [MatchResponse]            (cualquiera con sesión)
//   POST   /matches              MatchRequest   -> MatchResponse              (ADMIN y COORDINADOR con DEPORTES)
//   PUT    /matches/{id}         MatchRequest   -> MatchResponse              (igual; solo si no ha terminado)
//   POST   /matches/{id}/finish  ScoreRequest   -> MatchResponse              (igual; solo si ya está en vivo)
//   PUT    /matches/{id}/score   ScoreRequest   -> MatchResponse              (igual; solo si ya terminó)
//   DELETE /matches/{id}         -              -> { match_id, deleted: true } (igual)
//
// Nota para mí: igual que en rest-equipos.js, aquí no reviso el rol. Eso lo hacen Neo4j en el
// Gateway y deportes-service.

import { ErrorHttp } from './servidor-http.js';
import { CATEGORIA_A_APP, exigirObjeto, exigirTexto } from './rest-equipos.js';

// De cada equipo solo pido lo que enseña la tarjeta: nombre y logo.
const CAMPOS_ENCUENTRO = `
  id equipoLocalId equipoVisitanteId
  equipoLocal { id nombre fotoUrl }
  equipoVisitante { id nombre fotoUrl }
  deporte categoria iniciaEn estado finalizadoEn marcadorLocal marcadorVisitante
`;

export const OPERACIONES_PARTIDOS = Object.freeze({
  encuentros: `query Encuentros { encuentros { ${CAMPOS_ENCUENTRO} } }`,
  crearEncuentro: `
    mutation CrearEncuentro($input: EncuentroInput!) {
      crearEncuentro(input: $input) { ${CAMPOS_ENCUENTRO} }
    }`,
  actualizarEncuentro: `
    mutation ActualizarEncuentro($id: ID!, $input: EncuentroInput!) {
      actualizarEncuentro(id: $id, input: $input) { ${CAMPOS_ENCUENTRO} }
    }`,
  finalizarEncuentro: `
    mutation FinalizarEncuentro($id: ID!, $marcadorLocal: Int!, $marcadorVisitante: Int!) {
      finalizarEncuentro(id: $id, marcadorLocal: $marcadorLocal, marcadorVisitante: $marcadorVisitante) { ${CAMPOS_ENCUENTRO} }
    }`,
  corregirMarcadorEncuentro: `
    mutation CorregirMarcadorEncuentro($id: ID!, $marcadorLocal: Int!, $marcadorVisitante: Int!) {
      corregirMarcadorEncuentro(id: $id, marcadorLocal: $marcadorLocal, marcadorVisitante: $marcadorVisitante) { ${CAMPOS_ENCUENTRO} }
    }`,
  borrarEncuentro: `
    mutation BorrarEncuentro($id: ID!) {
      borrarEncuentro(id: $id) { id }
    }`
});

// En GraphQL los estados van en español; la app los recibe en inglés.
const ESTADO_A_APP = Object.freeze({ PROGRAMADO: 'UPCOMING', EN_VIVO: 'LIVE', FINALIZADO: 'FINISHED' });

// ---------------- De la app a GraphQL ----------------

// MatchRequest: { home_team_id, away_team_id, starts_at }. Que sean del mismo deporte y
// categoría, y que la fecha sea a futuro, lo revisa deportes-service.
export function encuentroDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return {
    equipoLocalId: exigirTexto(cuerpo, 'home_team_id'),
    equipoVisitanteId: exigirTexto(cuerpo, 'away_team_id'),
    iniciaEn: exigirTexto(cuerpo, 'starts_at')
  };
}

// ScoreRequest: { home_score, away_score }. Aquí solo veo que sean enteros; el rango (0 a 999)
// lo revisa deportes-service.
export function marcadorDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  for (const campo of ['home_score', 'away_score']) {
    if (!Number.isInteger(cuerpo[campo])) {
      throw new ErrorHttp(400, 'BAD_REQUEST', `The "${campo}" field is required and must be a whole number.`);
    }
  }
  return { marcadorLocal: cuerpo.home_score, marcadorVisitante: cuerpo.away_score };
}

// ---------------- De GraphQL a la app ----------------

// null si borraron el equipo después de crear el partido (la app enseña "Deleted team").
function equipoDelPartido(equipo) {
  return equipo ? { team_id: equipo.id, name: equipo.nombre, photo_url: equipo.fotoUrl } : null;
}

export function encuentroParaApp(encuentro) {
  return {
    match_id: encuentro.id,
    home_team_id: encuentro.equipoLocalId,
    away_team_id: encuentro.equipoVisitanteId,
    home_team: equipoDelPartido(encuentro.equipoLocal),
    away_team: equipoDelPartido(encuentro.equipoVisitante),
    sport: encuentro.deporte,
    category: CATEGORIA_A_APP[encuentro.categoria] ?? encuentro.categoria,
    starts_at: encuentro.iniciaEn,
    // UPCOMING (azul), LIVE (rojo) o FINISHED (negro). Lo calcula el servidor con la hora.
    status: ESTADO_A_APP[encuentro.estado] ?? encuentro.estado,
    finished_at: encuentro.finalizadoEn,
    // null hasta que el partido termina.
    home_score: encuentro.marcadorLocal,
    away_score: encuentro.marcadorVisitante
  };
}

// ---------------- Rutas ----------------

const PARTIDOS = /^\/matches$/;
const UN_PARTIDO = /^\/matches\/([^/]+)$/;
const FINALIZAR = /^\/matches\/([^/]+)\/finish$/;
const MARCADOR = /^\/matches\/([^/]+)\/score$/;

export const RUTAS_PARTIDOS = [
  {
    metodo: 'GET',
    patron: PARTIDOS,
    operacion: 'encuentros',
    variables: () => ({}),
    respuesta: (data) => data.encuentros.map(encuentroParaApp)
  },
  {
    metodo: 'POST',
    patron: PARTIDOS,
    operacion: 'crearEncuentro',
    variables: (_params, cuerpo) => ({ input: encuentroDesdeApp(cuerpo) }),
    respuesta: (data) => encuentroParaApp(data.crearEncuentro),
    status: 201
  },
  {
    // El id sale de la URL; si el JSON trae otro, se ignora.
    metodo: 'PUT',
    patron: UN_PARTIDO,
    operacion: 'actualizarEncuentro',
    variables: ([id], cuerpo) => ({ id, input: encuentroDesdeApp(cuerpo) }),
    respuesta: (data) => encuentroParaApp(data.actualizarEncuentro)
  },
  {
    metodo: 'DELETE',
    patron: UN_PARTIDO,
    operacion: 'borrarEncuentro',
    variables: ([id]) => ({ id }),
    respuesta: (data) => ({ match_id: data.borrarEncuentro.id, deleted: true })
  },
  {
    // El botón "Finish match". La hora en que terminó la pone el servidor, no la app.
    metodo: 'POST',
    patron: FINALIZAR,
    operacion: 'finalizarEncuentro',
    variables: ([id], cuerpo) => ({ id, ...marcadorDesdeApp(cuerpo) }),
    respuesta: (data) => encuentroParaApp(data.finalizarEncuentro)
  },
  {
    metodo: 'PUT',
    patron: MARCADOR,
    operacion: 'corregirMarcadorEncuentro',
    variables: ([id], cuerpo) => ({ id, ...marcadorDesdeApp(cuerpo) }),
    respuesta: (data) => encuentroParaApp(data.corregirMarcadorEncuentro)
  }
];
