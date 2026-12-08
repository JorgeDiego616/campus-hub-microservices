// Qué hace este archivo: prueba las rutas /teams y /coaches del Gateway con peticiones HTTP
// de verdad, pero sin prender Apollo ni deportes-service (la respuesta de GraphQL
// es inventada).
//
// Por qué lo creé: para asegurar el JSON que va a leer Android. Si alguien del
// equipo le cambia el nombre a un campo, la app se rompería sin avisar; con esto
// nos damos cuenta antes. Va aparte de rest-eventos.test.js igual que su código.

import assert from 'node:assert/strict';
import test from 'node:test';

import { crearManejadorRest } from '../src/rest-eventos.js';
import { crearServidorHttp, crearManejadorHttp } from '../src/servidor-http.js';

const foto = 'https://fotos.com/h.jpg';
const datosGraphQL = { nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL', entrenador: 'Ana Ruiz', fotoUrl: foto };
const formularioApp = { name: 'Halcones', sport: 'Fútbol', category: 'MEN', coach_name: 'Ana Ruiz', photo_url: foto };
const equipoGraphQL = {
  id: 'eq-1', ...datosGraphQL, entrenadorId: 'coach-1',
  cupo: 20, inscritos: 12, lugaresDisponibles: 8, estadoCupo: 'DISPONIBLE', estoyInscrito: true
};
const equipoApp = {
  team_id: 'eq-1', ...formularioApp, coach_id: 'coach-1',
  capacity: 20, enrolled: 12, spots_left: 8, status: 'AVAILABLE', already_enrolled: true
};

// Prende un Gateway de mentiras, corre la prueba y lo apaga aunque falle.
// pedir(metodo, ruta, cuerpo) -> { status, json }; llamadas = lo que se mandó a GraphQL.
async function conGateway(resultado, prueba) {
  const llamadas = [];
  const construirContexto = async (req) => ({ authorization: req.headers.authorization ?? null });

  const servidor = crearServidorHttp();
  servidor.on('request', crearManejadorHttp({
    apollo: { async executeHTTPGraphQLRequest() { throw new Error('/teams no debe llegar directo a Apollo'); } },
    construirContexto,
    manejadorRest: crearManejadorRest({
      construirContexto,
      async ejecutarOperacion(query, variables, contexto) {
        llamadas.push({ query, variables, contexto });
        return resultado;
      }
    })
  }));
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));

  const pedir = async (metodo, ruta, cuerpo) => {
    const respuesta = await fetch(`http://127.0.0.1:${servidor.address().port}${ruta}`, {
      method: metodo,
      headers: {
        authorization: 'Bearer abc',
        ...(cuerpo === undefined ? {} : { 'content-type': 'application/json; charset=UTF-8' })
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    });
    return { status: respuesta.status, json: await respuesta.json() };
  };

  try {
    await prueba({ pedir, llamadas });
  } finally {
    await new Promise((resolve) => servidor.close(resolve));
  }
}

test('GET /teams regresa la lista con los nombres de la app', async () => {
  await conGateway({ data: { allEquipos: [equipoGraphQL] } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('GET', '/teams'), { status: 200, json: [equipoApp] });
    assert.equal(llamadas[0].contexto.authorization, 'Bearer abc'); // va con la sesión
  });

  // Sin equipos es lista vacía, no 404: la app muestra "no hay equipos".
  await conGateway({ data: { allEquipos: [] } }, async ({ pedir }) => {
    assert.deepEqual(await pedir('GET', '/teams'), { status: 200, json: [] });
  });
});

test('GET /teams/{id} regresa el equipo, o 404 si no existe', async () => {
  await conGateway({ data: { verEquipo: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('GET', '/teams/eq-1'), { status: 200, json: equipoApp });
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1' });
  });

  await conGateway({ data: { verEquipo: null } }, async ({ pedir }) => {
    assert.deepEqual(await pedir('GET', '/teams/nada'), {
      status: 404, json: { error: { code: 'NOT_FOUND', message: 'The team does not exist.' } }
    });
  });
});

test('POST /teams crea el equipo y responde 201', async () => {
  await conGateway({ data: { registrarEquipo: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('POST', '/teams', formularioApp), { status: 201, json: equipoApp });
    assert.match(llamadas[0].query, /registrarEquipo\(/);
    assert.deepEqual(llamadas[0].variables, datosGraphQL);
  });
});

test('coach_name y photo_url pueden faltar, pero si vienen deben ser texto', async () => {
  await conGateway({ data: { registrarEquipo: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    const basico = { name: 'Halcones', sport: 'Fútbol', category: 'MEN' };
    assert.equal((await pedir('POST', '/teams', basico)).status, 201);
    assert.equal(llamadas[0].variables.entrenador, null);
    assert.equal(llamadas[0].variables.fotoUrl, null);

    // "" sí se manda tal cual: así es como la app borra el dato.
    await pedir('POST', '/teams', { ...basico, coach_name: '' });
    assert.equal(llamadas[1].variables.entrenador, '');

    const malo = await pedir('POST', '/teams', { ...basico, photo_url: 5 });
    assert.equal(malo.status, 400);
    assert.match(malo.json.error.message, /"photo_url"/);
  });
});

test('PUT /teams/{id} edita y usa el id de la URL, no el del JSON', async () => {
  await conGateway({ data: { actualizarEquipo: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    const respuesta = await pedir('PUT', '/teams/eq-1', { ...formularioApp, team_id: 'otro', id: 'otro' });
    assert.deepEqual(respuesta, { status: 200, json: equipoApp });
    assert.match(llamadas[0].query, /actualizarEquipo\(/);
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1', ...datosGraphQL });
  });
});

test('DELETE /teams/{id} no necesita cuerpo y confirma qué se borró', async () => {
  await conGateway({ data: { eliminarEquipo: { id: 'eq-1' } } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('DELETE', '/teams/eq-1'), {
      status: 200, json: { team_id: 'eq-1', deleted: true }
    });
    assert.match(llamadas[0].query, /eliminarEquipo\(/);
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1' });
  });
});

test('si falta un campo o el JSON no es objeto da 400 y no llega a GraphQL', async () => {
  await conGateway({ data: {} }, async ({ pedir, llamadas }) => {
    const sinNombre = await pedir('POST', '/teams', { sport: 'Fútbol', category: 'MIXED' });
    assert.equal(sinNombre.status, 400);
    assert.match(sinNombre.json.error.message, /"name"/);

    assert.equal((await pedir('PUT', '/teams/eq-1', { ...formularioApp, category: 5 })).status, 400);
    assert.equal((await pedir('POST', '/teams', [formularioApp])).status, 400);
    assert.equal(llamadas.length, 0);
  });
});

test('los errores de permisos, repetido y no encontrado llegan con su código HTTP', async () => {
  const casos = [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['CONFLICT', 409]];

  for (const [code, status] of casos) {
    await conGateway({ data: null, errors: [{ message: 'x', extensions: { code } }] }, async ({ pedir }) => {
      const esperado = { status, json: { error: { code, message: 'x' } } };
      assert.deepEqual(await pedir('PUT', '/teams/eq-1', formularioApp), esperado);
      assert.deepEqual(await pedir('DELETE', '/teams/eq-1'), esperado);
    });
  }
});

test('DELETE /teams sin id da 405: no se pueden borrar todos de un jalón', async () => {
  await conGateway({ data: {} }, async ({ pedir, llamadas }) => {
    assert.equal((await pedir('DELETE', '/teams')).status, 405);
    assert.equal(llamadas.length, 0);
  });
});

// ---------------- Categorías en inglés ----------------

test('las categorías se traducen de ida y de regreso', async () => {
  for (const [app, bd] of [['MEN', 'VARONIL'], ['WOMEN', 'FEMENIL'], ['MIXED', 'MIXTO']]) {
    await conGateway({ data: { registrarEquipo: { ...equipoGraphQL, categoria: bd } } }, async ({ pedir, llamadas }) => {
      const respuesta = await pedir('POST', '/teams', { ...formularioApp, category: app.toLowerCase() });
      assert.equal(llamadas[0].variables.categoria, bd);
      assert.equal(respuesta.json.category, app);
    });
  }
});

test('una categoría que no existe da 400 y dice cuáles valen', async () => {
  await conGateway({ data: {} }, async ({ pedir, llamadas }) => {
    for (const category of ['VARONIL', 'KIDS', '', 'toString']) {
      const respuesta = await pedir('POST', '/teams', { ...formularioApp, category });
      assert.equal(respuesta.status, 400);
      assert.match(respuesta.json.error.message, /MEN, WOMEN, MIXED/);
    }
    assert.equal(llamadas.length, 0);
  });
});

// ---------------- Cupo ----------------

test('un equipo lleno sale como FULL y sin entrenador sale coach_id null', async () => {
  const lleno = { ...equipoGraphQL, entrenadorId: null, inscritos: 20, lugaresDisponibles: 0, estadoCupo: 'LLENO' };
  await conGateway({ data: { verEquipo: lleno } }, async ({ pedir }) => {
    const { json } = await pedir('GET', '/teams/eq-1');
    assert.equal(json.status, 'FULL');
    assert.equal(json.spots_left, 0);
    assert.equal(json.coach_id, null);
  });
});

test('PUT /teams/{id}/capacity cambia el cupo', async () => {
  await conGateway({ data: { actualizarCupo: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('PUT', '/teams/eq-1/capacity', { capacity: 20 }), { status: 200, json: equipoApp });
    assert.match(llamadas[0].query, /actualizarCupo\(/);
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1', cupo: 20 });
  });
});

test('si capacity falta o no es entero da 400 y no llega a GraphQL', async () => {
  await conGateway({ data: {} }, async ({ pedir, llamadas }) => {
    for (const cuerpo of [{}, { capacity: '20' }, { capacity: 20.5 }, { capacity: null }, [20]]) {
      assert.equal((await pedir('PUT', '/teams/eq-1/capacity', cuerpo)).status, 400);
    }
    assert.equal(llamadas.length, 0);
  });
});

// ---------------- Entrenadores ----------------

test('GET /coaches regresa la lista con id y nombre', async () => {
  await conGateway({ data: { entrenadores: [{ id: 'coach-1', nombre: 'Ana Ruiz' }] } }, async ({ pedir }) => {
    assert.deepEqual(await pedir('GET', '/coaches'), { status: 200, json: [{ coach_id: 'coach-1', name: 'Ana Ruiz' }] });
  });
});

test('PUT /teams/{id}/coach asigna y DELETE quita', async () => {
  await conGateway({ data: { asignarEntrenador: equipoGraphQL } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('PUT', '/teams/eq-1/coach', { coach_id: 'coach-1' }), { status: 200, json: equipoApp });
    assert.match(llamadas[0].query, /asignarEntrenador\(/);
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1', entrenadorId: 'coach-1' });

    assert.equal((await pedir('PUT', '/teams/eq-1/coach', {})).status, 400);
    assert.equal(llamadas.length, 1);
  });

  const sinEntrenador = { ...equipoGraphQL, entrenador: '', entrenadorId: null };
  await conGateway({ data: { quitarEntrenador: sinEntrenador } }, async ({ pedir, llamadas }) => {
    assert.deepEqual(await pedir('DELETE', '/teams/eq-1/coach'), {
      status: 200, json: { ...equipoApp, coach_name: '', coach_id: null }
    });
    // Que no se confunda con borrar el equipo.
    assert.match(llamadas[0].query, /quitarEntrenador\(/);
    assert.deepEqual(llamadas[0].variables, { id: 'eq-1' });
  });
});
