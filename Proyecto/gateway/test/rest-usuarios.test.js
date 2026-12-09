// Qué hace este archivo: prueba las rutas de usuarios y roles del Gateway, sin prender Apollo
// ni los demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de la pantalla donde el ADMIN cambia los roles.

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import { crearManejadorRest } from '../src/rest-eventos.js';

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

const ana = { id: 'u-1', matricula: '20260001', nombre: 'Ana', apellido: 'Ruiz', rol: 'COORDINADOR', activo: true };

test('GET /users trae a los activos en orden alfabético y sin email', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: {
      allUsuarios: [
        { ...ana, id: 'u-2', matricula: '20260002', nombre: 'Zoe', apellido: '', rol: 'ESTUDIANTE' },
        { ...ana, id: 'u-3', activo: false },
        ana
      ]
    }
  });

  assert.deepEqual(await pedir('GET', '/users'), {
    status: 200,
    json: [
      { user_id: 'u-1', student_id: '20260001', name: 'Ana Ruiz', role: 'COORDINADOR' },
      { user_id: 'u-2', student_id: '20260002', name: 'Zoe', role: 'ESTUDIANTE' }
    ]
  });
  assert.doesNotMatch(llamadas[0].query, /email/);
});

test('PUT /users/{id}/role cambia el rol', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { cambiarRolUsuario: ana } });

  // El id sale de la URL; el del JSON se ignora.
  assert.deepEqual(await pedir('PUT', '/users/u-1/role', { role: 'COORDINADOR', user_id: 'otro' }), {
    status: 200, json: { user_id: 'u-1', student_id: '20260001', name: 'Ana Ruiz', role: 'COORDINADOR' }
  });
  assert.deepEqual(llamadas[0].variables, { id: 'u-1', rol: 'COORDINADOR' });
});

test('GET /roles trae los nombres para la lista', async () => {
  const { pedir } = conRespuesta({ data: { roles: [{ nombre: 'ADMIN' }, { nombre: 'PROFESOR' }] } });
  assert.deepEqual(await pedir('GET', '/roles'), { status: 200, json: ['ADMIN', 'PROFESOR'] });
});

test('si falta el rol da 400, y otro método da 405', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const cuerpo of [{}, { role: null }, { role: 5 }, []]) {
    assert.equal((await pedir('PUT', '/users/u-1/role', cuerpo)).status, 400);
  }
  assert.equal((await pedir('DELETE', '/users')).status, 405);
  assert.equal(llamadas.length, 0);
});

test('los errores llegan con su código HTTP y su mensaje', async () => {
  for (const [code, status] of [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['BAD_USER_INPUT', 400], ['SERVICE_UNAVAILABLE', 503]]) {
    const { pedir } = conRespuesta({ data: null, errors: [{ message: 'Nope.', extensions: { code } }] });
    const esperado = { status, json: { error: { code, message: 'Nope.' } } };

    assert.deepEqual(await pedir('GET', '/users'), esperado);
    assert.deepEqual(await pedir('PUT', '/users/u-1/role', { role: 'ADMIN' }), esperado);
    assert.deepEqual(await pedir('GET', '/roles'), esperado);
  }
});
