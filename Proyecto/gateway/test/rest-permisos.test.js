// Qué hace este archivo: prueba las rutas de permisos del Gateway, sin prender Apollo ni los
// demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de la pantalla donde el ADMIN da los permisos.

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

test('GET /coordinators dice qué maneja cada coordinador', async () => {
  const { pedir } = conRespuesta({
    data: {
      coordinadores: [
        { id: 'u-1', nombre: 'Ana Ruiz', permisos: ['DEPORTES', 'ACADEMICO'] },
        { id: 'u-2', nombre: 'Beto Díaz', permisos: [] }
      ]
    }
  });

  assert.deepEqual(await pedir('GET', '/coordinators'), {
    status: 200,
    json: [
      { coordinator_id: 'u-1', name: 'Ana Ruiz', sports: true, academics: true },
      { coordinator_id: 'u-2', name: 'Beto Díaz', sports: false, academics: false }
    ]
  });
});

test('PUT /coordinators/{id}/permissions manda los permisos que quedaron en true', async () => {
  const casos = [
    [{ sports: true, academics: false }, ['DEPORTES']],
    [{ sports: false, academics: true }, ['ACADEMICO']],
    [{ sports: true, academics: true }, ['DEPORTES', 'ACADEMICO']],
    [{ sports: false, academics: false }, []]
  ];

  for (const [cuerpo, permisos] of casos) {
    const { pedir, llamadas } = conRespuesta({
      data: { cambiarPermisosCoordinador: { id: 'u-1', nombre: 'Ana Ruiz', permisos } }
    });

    // El id sale de la URL; el del JSON se ignora.
    assert.deepEqual(await pedir('PUT', '/coordinators/u-1/permissions', { ...cuerpo, coordinator_id: 'otro' }), {
      status: 200, json: { coordinator_id: 'u-1', name: 'Ana Ruiz', ...cuerpo }
    });
    assert.deepEqual(llamadas[0].variables, { id: 'u-1', permisos });
  }
});

test('GET /my-permissions dice qué puede manejar quien pregunta', async () => {
  const { pedir } = conRespuesta({ data: { misPermisos: ['ACADEMICO'] } });
  assert.deepEqual(await pedir('GET', '/my-permissions'), { status: 200, json: { sports: false, academics: true } });
});

test('si falta un permiso o no es true/false da 400, y otro método da 405', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const cuerpo of [{}, { sports: true }, { academics: true }, { sports: 'true', academics: false }, { sports: null, academics: true }, []]) {
    assert.equal((await pedir('PUT', '/coordinators/u-1/permissions', cuerpo)).status, 400);
  }
  assert.equal((await pedir('DELETE', '/coordinators')).status, 405);
  assert.equal((await pedir('PUT', '/my-permissions', { sports: true, academics: true })).status, 405);
  assert.equal(llamadas.length, 0);
});

test('los errores llegan con su código HTTP y su mensaje', async () => {
  for (const [code, status] of [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['SERVICE_UNAVAILABLE', 503]]) {
    const { pedir } = conRespuesta({ data: null, errors: [{ message: 'Nope.', extensions: { code } }] });
    const esperado = { status, json: { error: { code, message: 'Nope.' } } };

    assert.deepEqual(await pedir('GET', '/coordinators'), esperado);
    assert.deepEqual(await pedir('PUT', '/coordinators/u-1/permissions', { sports: true, academics: true }), esperado);
    assert.deepEqual(await pedir('GET', '/my-permissions'), esperado);
  }
});
