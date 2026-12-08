// Qué hace este archivo: prueba las rutas de alumnos del Gateway, sin prender Apollo ni los
// demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de la pantalla donde se asigna la carrera.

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

test('GET /students junta a cada alumno con su carrera', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: {
      estudiantes: [
        { id: 'u-1', matricula: '20260001', nombre: 'Ana Núñez' },
        { id: 'u-2', matricula: '20260002', nombre: 'Beto Ruiz' }
      ],
      // El de "u-9" ya no es estudiante activo: no debe salir.
      carrerasDeAlumnos: [
        { alumnoId: 'u-1', carrera: { id: 'ca-1', nombre: 'Architecture' } },
        { alumnoId: 'u-9', carrera: { id: 'ca-1', nombre: 'Architecture' } }
      ]
    }
  });

  assert.deepEqual(await pedir('GET', '/students'), {
    status: 200,
    json: [
      { user_id: 'u-1', student_id: '20260001', name: 'Ana Núñez', career_id: 'ca-1', career: 'Architecture' },
      { user_id: 'u-2', student_id: '20260002', name: 'Beto Ruiz', career_id: null, career: null }
    ]
  });
  assert.doesNotMatch(llamadas[0].query, /email/);
});

test('PUT /students/{id}/career asigna la carrera', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: { asignarCarrera: { alumnoId: 'u-1', carrera: { id: 'ca-1', nombre: 'Architecture' } } }
  });

  // El id sale de la URL; el del JSON se ignora.
  assert.deepEqual(await pedir('PUT', '/students/u-1/career', { career_id: 'ca-1', user_id: 'otro' }), {
    status: 200, json: { user_id: 'u-1', career_id: 'ca-1', career: 'Architecture' }
  });
  assert.deepEqual(llamadas[0].variables, { alumnoId: 'u-1', carreraId: 'ca-1' });
});

test('si falta career_id da 400, y otro método da 405', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const cuerpo of [{}, { career_id: null }, { career_id: 5 }, []]) {
    assert.equal((await pedir('PUT', '/students/u-1/career', cuerpo)).status, 400);
  }
  assert.equal((await pedir('DELETE', '/students')).status, 405);
  assert.equal(llamadas.length, 0);
});

test('los errores llegan con su código HTTP y su mensaje', async () => {
  for (const [code, status] of [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['SERVICE_UNAVAILABLE', 503]]) {
    const { pedir } = conRespuesta({ data: null, errors: [{ message: 'Nope.', extensions: { code } }] });
    const esperado = { status, json: { error: { code, message: 'Nope.' } } };

    assert.deepEqual(await pedir('GET', '/students'), esperado);
    assert.deepEqual(await pedir('PUT', '/students/u-1/career', { career_id: 'ca-1' }), esperado);
  }
});
