// Qué hace este archivo: prueba las rutas /matches del Gateway sin prender Apollo ni los demás
// servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de los partidos que va a usar Android, sobre todo que el
// estado y la categoría salgan en inglés y que el score llegue en null mientras no termina.

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import { crearManejadorRest } from '../src/rest-eventos.js';

const formularioApp = { home_team_id: 'eq-1', away_team_id: 'eq-2', starts_at: '2026-12-12T18:00:00.000Z' };
const inputGraphQL = { equipoLocalId: 'eq-1', equipoVisitanteId: 'eq-2', iniciaEn: '2026-12-12T18:00:00.000Z' };

const encuentroGraphQL = {
  id: 'en-1', equipoLocalId: 'eq-1', equipoVisitanteId: 'eq-2',
  equipoLocal: { id: 'eq-1', nombre: 'Halcones', fotoUrl: 'https://ulsa.mx/halcones.png' },
  equipoVisitante: { id: 'eq-2', nombre: 'Linces', fotoUrl: '' },
  deporte: 'Fútbol', categoria: 'VARONIL', iniciaEn: '2026-12-12T18:00:00.000Z',
  estado: 'PROGRAMADO', finalizadoEn: null, marcadorLocal: null, marcadorVisitante: null
};
const partidoApp = {
  match_id: 'en-1', home_team_id: 'eq-1', away_team_id: 'eq-2',
  home_team: { team_id: 'eq-1', name: 'Halcones', photo_url: 'https://ulsa.mx/halcones.png' },
  away_team: { team_id: 'eq-2', name: 'Linces', photo_url: '' },
  sport: 'Fútbol', category: 'MEN', starts_at: '2026-12-12T18:00:00.000Z',
  status: 'UPCOMING', finished_at: null, home_score: null, away_score: null
};
const finalizadoGraphQL = {
  ...encuentroGraphQL, estado: 'FINALIZADO', finalizadoEn: '2026-12-12T19:45:00.000Z', marcadorLocal: 3, marcadorVisitante: 1
};

// Aquí no prendo un servidor: le paso al manejador una petición y una respuesta falsas.
function conRespuesta(resultado) {
  const llamadas = [];
  const manejar = crearManejadorRest({
    construirContexto: async () => ({}),
    async ejecutarOperacion(query, variables) {
      llamadas.push({ query, variables });
      return resultado;
    }
  });

  async function pedir(method, url, cuerpo) {
    const req = Readable.from(cuerpo === undefined ? [] : [Buffer.from(JSON.stringify(cuerpo))]);
    Object.assign(req, { method, url, headers: { 'content-type': 'application/json' } });

    const res = {
      statusCode: 200,
      texto: '',
      setHeader() {},
      writeHead(status) { this.statusCode = status; return this; },
      end(texto = '') { this.texto = texto; }
    };
    assert.equal(await manejar(req, res), true, `${method} ${url} no es una ruta REST`);
    return { status: res.statusCode, json: JSON.parse(res.texto) };
  }

  return { pedir, llamadas };
}

test('GET /matches regresa los partidos en el JSON de la app, que puede estar vacío', async () => {
  const llena = conRespuesta({ data: { encuentros: [encuentroGraphQL] } });
  assert.deepEqual(await llena.pedir('GET', '/matches'), { status: 200, json: [partidoApp] });
  assert.match(llena.llamadas[0].query, /encuentros \{/);
  assert.match(llena.llamadas[0].query, /fotoUrl/);

  const vacia = conRespuesta({ data: { encuentros: [] } });
  assert.deepEqual(await vacia.pedir('GET', '/matches'), { status: 200, json: [] });
});

test('el estado y la categoría salen en inglés', async () => {
  const estados = { PROGRAMADO: 'UPCOMING', EN_VIVO: 'LIVE', FINALIZADO: 'FINISHED' };
  const categorias = { VARONIL: 'MEN', FEMENIL: 'WOMEN', MIXTO: 'MIXED' };

  for (const [estado, status] of Object.entries(estados)) {
    const { pedir } = conRespuesta({ data: { encuentros: [{ ...encuentroGraphQL, estado }] } });
    assert.equal((await pedir('GET', '/matches')).json[0].status, status);
  }
  for (const [categoria, category] of Object.entries(categorias)) {
    const { pedir } = conRespuesta({ data: { encuentros: [{ ...encuentroGraphQL, categoria }] } });
    assert.equal((await pedir('GET', '/matches')).json[0].category, category);
  }
});

test('si borraron un equipo, llega en null', async () => {
  const { pedir } = conRespuesta({ data: { encuentros: [{ ...encuentroGraphQL, equipoVisitante: null }] } });
  const [partido] = (await pedir('GET', '/matches')).json;
  assert.equal(partido.away_team, null);
  assert.equal(partido.away_team_id, 'eq-2');
});

test('POST /matches crea el partido', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { crearEncuentro: encuentroGraphQL } });

  assert.deepEqual(await pedir('POST', '/matches', formularioApp), { status: 201, json: partidoApp });
  assert.match(llamadas[0].query, /crearEncuentro\(/);
  assert.deepEqual(llamadas[0].variables, { input: inputGraphQL });
});

test('si falta un campo del partido o no es texto da 400, dice cuál y no llama a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const campo of Object.keys(formularioApp)) {
    for (const malo of [undefined, null, 5]) {
      const { status, json } = await pedir('POST', '/matches', { ...formularioApp, [campo]: malo });
      assert.equal(status, 400);
      assert.match(json.error.message, new RegExp(`"${campo}"`));
    }
  }
  assert.equal((await pedir('POST', '/matches', [formularioApp])).status, 400);
  assert.equal(llamadas.length, 0);
});

test('PUT /matches/{id} edita con el id de la URL; los datos extra no llegan', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { actualizarEncuentro: encuentroGraphQL } });

  assert.deepEqual(await pedir('PUT', '/matches/en-1', { ...formularioApp, match_id: 'otro', home_score: 9 }), { status: 200, json: partidoApp });
  assert.match(llamadas[0].query, /actualizarEncuentro\(/);
  assert.deepEqual(llamadas[0].variables, { id: 'en-1', input: inputGraphQL });
});

test('POST /matches/{id}/finish manda el score y regresa el partido con su hora de fin', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { finalizarEncuentro: finalizadoGraphQL } });

  const { status, json } = await pedir('POST', '/matches/en-1/finish', { home_score: 3, away_score: 1 });
  assert.equal(status, 200);
  assert.deepEqual([json.status, json.home_score, json.away_score, json.finished_at], ['FINISHED', 3, 1, '2026-12-12T19:45:00.000Z']);
  assert.match(llamadas[0].query, /finalizarEncuentro\(/);
  // La hora en que terminó la pone el servidor: la app no la manda.
  assert.deepEqual(llamadas[0].variables, { id: 'en-1', marcadorLocal: 3, marcadorVisitante: 1 });
});

test('PUT /matches/{id}/score corrige el score', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { corregirMarcadorEncuentro: { ...finalizadoGraphQL, marcadorLocal: 2 } } });

  const { json } = await pedir('PUT', '/matches/en-1/score', { home_score: 2, away_score: 1 });
  assert.equal(json.home_score, 2);
  assert.match(llamadas[0].query, /corregirMarcadorEncuentro\(/);
  assert.deepEqual(llamadas[0].variables, { id: 'en-1', marcadorLocal: 2, marcadorVisitante: 1 });
});

test('el score tiene que ser entero; si no, 400 sin llamar a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const [ruta, metodo] of [['/matches/en-1/finish', 'POST'], ['/matches/en-1/score', 'PUT']]) {
    for (const malo of [undefined, null, '3', 1.5]) {
      const { status, json } = await pedir(metodo, ruta, { home_score: malo, away_score: 0 });
      assert.equal(status, 400);
      assert.match(json.error.message, /"home_score"/);
    }
    assert.equal((await pedir(metodo, ruta, { home_score: 1 })).status, 400);
  }
  assert.equal(llamadas.length, 0);
});

test('DELETE /matches/{id} borra y regresa { match_id, deleted }', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { borrarEncuentro: { id: 'en-1' } } });

  assert.deepEqual(await pedir('DELETE', '/matches/en-1'), { status: 200, json: { match_id: 'en-1', deleted: true } });
  assert.deepEqual(llamadas[0].variables, { id: 'en-1' });
});

test('métodos que no existen dan 405 sin llamar a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });
  assert.equal((await pedir('DELETE', '/matches')).status, 405);
  assert.equal((await pedir('GET', '/matches/en-1/finish')).status, 405);
  assert.equal((await pedir('POST', '/matches/en-1/score', { home_score: 1, away_score: 0 })).status, 405);
  assert.equal(llamadas.length, 0);
});

test('los errores de deportes-service llegan con su código HTTP y su mensaje', async () => {
  const casos = [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['CONFLICT', 409], ['BAD_USER_INPUT', 400]];
  for (const [code, status] of casos) {
    const message = 'The match has not started yet.';
    const { pedir } = conRespuesta({ data: null, errors: [{ message, extensions: { code } }] });
    assert.deepEqual(await pedir('POST', '/matches/en-1/finish', { home_score: 1, away_score: 0 }), { status, json: { error: { code, message } } });
  }
});
