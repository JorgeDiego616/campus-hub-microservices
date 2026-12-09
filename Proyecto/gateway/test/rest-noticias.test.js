// Qué hace este archivo: prueba las rutas /news-cards del Gateway sin prender Apollo ni los
// demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de las tarjetas de noticias que va a usar Android,
// sobre todo que los colores se traduzcan bien entre inglés y español.

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import { crearManejadorRest } from '../src/rest-eventos.js';

const formularioApp = {
  title: 'Inscripciones abiertas',
  description: 'Ya puedes inscribirte a los talleres del semestre.',
  color: 'BLUE',
  duration_hours: 48,
  image_url: 'https://ulsa.mx/foto.jpg'
};
const inputGraphQL = {
  titulo: 'Inscripciones abiertas',
  descripcion: 'Ya puedes inscribirte a los talleres del semestre.',
  color: 'AZUL',
  duracionHoras: 48,
  imagenUrl: 'https://ulsa.mx/foto.jpg'
};
const tarjetaGraphQL = {
  id: 'tn-1', ...inputGraphQL, autorId: 'admin-1',
  creadaEn: '2026-12-09T12:00:00.000Z', expiraEn: '2026-12-11T12:00:00.000Z', puedoEditar: true
};
const tarjetaApp = {
  card_id: 'tn-1', ...formularioApp, author_id: 'admin-1',
  created_at: '2026-12-09T12:00:00.000Z', expires_at: '2026-12-11T12:00:00.000Z', can_edit: true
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

test('GET /news-cards regresa las tarjetas en el JSON de la app, que puede estar vacío', async () => {
  const llena = conRespuesta({ data: { tarjetasNoticias: [tarjetaGraphQL] } });
  assert.deepEqual(await llena.pedir('GET', '/news-cards'), { status: 200, json: [tarjetaApp] });
  assert.match(llena.llamadas[0].query, /tarjetasNoticias/);

  const vacia = conRespuesta({ data: { tarjetasNoticias: [] } });
  assert.deepEqual(await vacia.pedir('GET', '/news-cards'), { status: 200, json: [] });
});

test('POST /news-cards crea la tarjeta y traduce el color', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { crearTarjetaNoticia: tarjetaGraphQL } });

  assert.deepEqual(await pedir('POST', '/news-cards', formularioApp), { status: 201, json: tarjetaApp });
  assert.match(llamadas[0].query, /crearTarjetaNoticia\(/);
  assert.deepEqual(llamadas[0].variables, { input: inputGraphQL });
});

test('los 6 colores se traducen de ida y de vuelta, y en minúsculas también valen', async () => {
  const pares = { RED: 'ROJO', BLUE: 'AZUL', GREEN: 'VERDE', PINK: 'ROSA', PURPLE: 'MORADO', BROWN: 'CAFE' };

  for (const [app, graphql] of Object.entries(pares)) {
    const { pedir, llamadas } = conRespuesta({ data: { crearTarjetaNoticia: { ...tarjetaGraphQL, color: graphql } } });
    const { json } = await pedir('POST', '/news-cards', { ...formularioApp, color: app.toLowerCase() });
    assert.equal(llamadas[0].variables.input.color, graphql);
    assert.equal(json.color, app);
  }
});

test('la imagen es opcional: si no viene se manda null', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { crearTarjetaNoticia: { ...tarjetaGraphQL, imagenUrl: '' } } });
  const { image_url: _quitada, ...sinImagen } = formularioApp;

  const { json } = await pedir('POST', '/news-cards', sinImagen);
  assert.equal(llamadas[0].variables.input.imagenUrl, null);
  assert.equal(json.image_url, '');
});

test('si falta un campo o no es del tipo correcto da 400, dice cuál y no llama a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const campo of ['title', 'description', 'color', 'duration_hours']) {
    for (const malo of [undefined, null, campo === 'duration_hours' ? '48' : 48]) {
      const { status, json } = await pedir('POST', '/news-cards', { ...formularioApp, [campo]: malo });
      assert.equal(status, 400, `${campo}=${malo}`);
      assert.match(json.error.message, new RegExp(campo === 'color' ? 'color' : `"${campo}"`, 'i'));
    }
  }

  const colorMalo = await pedir('POST', '/news-cards', { ...formularioApp, color: 'YELLOW' });
  assert.equal(colorMalo.status, 400);
  assert.match(colorMalo.json.error.message, /RED, BLUE, GREEN, PINK, PURPLE, BROWN/);

  assert.equal((await pedir('POST', '/news-cards', { ...formularioApp, duration_hours: 24.5 })).status, 400);
  assert.equal((await pedir('POST', '/news-cards', { ...formularioApp, image_url: 5 })).status, 400);
  assert.equal((await pedir('POST', '/news-cards', [formularioApp])).status, 400);
  assert.equal(llamadas.length, 0);
});

test('PUT /news-cards/{id} edita con el id de la URL; los datos extra no llegan', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { actualizarTarjetaNoticia: tarjetaGraphQL } });

  assert.deepEqual(
    await pedir('PUT', '/news-cards/tn-1', { ...formularioApp, card_id: 'otra', author_id: 'yo' }),
    { status: 200, json: tarjetaApp }
  );
  assert.match(llamadas[0].query, /actualizarTarjetaNoticia\(/);
  assert.deepEqual(llamadas[0].variables, { id: 'tn-1', input: inputGraphQL });
});

test('DELETE /news-cards/{id} borra y regresa { card_id, deleted }', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { borrarTarjetaNoticia: { id: 'tn-1' } } });

  assert.deepEqual(await pedir('DELETE', '/news-cards/tn-1'), { status: 200, json: { card_id: 'tn-1', deleted: true } });
  assert.match(llamadas[0].query, /borrarTarjetaNoticia\(/);
  assert.deepEqual(llamadas[0].variables, { id: 'tn-1' });
});

test('métodos que no existen dan 405 sin llamar a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });
  assert.equal((await pedir('DELETE', '/news-cards')).status, 405);
  assert.equal((await pedir('POST', '/news-cards/tn-1', formularioApp)).status, 405);
  assert.equal(llamadas.length, 0);
});

test('los errores de deportes-service llegan con su código HTTP y su mensaje', async () => {
  const casos = [
    ['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404],
    ['CONFLICT', 409], ['BAD_USER_INPUT', 400]
  ];
  for (const [code, status] of casos) {
    const message = 'There can only be 10 news cards at a time.';
    const { pedir } = conRespuesta({ data: null, errors: [{ message, extensions: { code } }] });
    assert.deepEqual(await pedir('POST', '/news-cards', formularioApp), { status, json: { error: { code, message } } });
  }
});
