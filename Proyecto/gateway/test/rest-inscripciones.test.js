// Qué hace este archivo: prueba las rutas de inscripciones y carreras del Gateway, sin
// prender Apollo ni los demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON del formulario de inscripción que va a usar
// Android. Va aparte de rest-equipos.test.js igual que su código.

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import { crearManejadorRest } from '../src/rest-eventos.js';

const formularioApp = {
  first_name: 'Ana', last_name: 'Núñez', student_id: '20260001', career: 'Software Engineering', semester: 7
};
const inputGraphQL = {
  nombre: 'Ana', apellido: 'Núñez', matricula: '20260001', carrera: 'Software Engineering', semestre: 7
};
const fecha = '2026-12-07T18:00:00.000Z';
const inscripcionGraphQL = { id: 'in-1', usuarioId: 'u-1', ...inputGraphQL, inscritoEn: fecha };
const inscripcionApp = { enrollment_id: 'in-1', user_id: 'u-1', ...formularioApp, enrolled_at: fecha };

const equipoGraphQL = {
  id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'MIXTO', entrenador: '', entrenadorId: null,
  fotoUrl: '', cupo: 20, inscritos: 20, lugaresDisponibles: 0, estadoCupo: 'LLENO', estoyInscrito: true
};
const equipoApp = {
  team_id: 'eq-1', name: 'Halcones', sport: 'Fútbol', category: 'MIXED', coach_name: '', coach_id: null,
  photo_url: '', capacity: 20, enrolled: 20, spots_left: 0, status: 'FULL', already_enrolled: true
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

test('POST /teams/{id}/enrollments inscribe y regresa el equipo actualizado', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: { inscribirseEnEquipo: { ...inscripcionGraphQL, equipo: equipoGraphQL } }
  });

  assert.deepEqual(await pedir('POST', '/teams/eq-1/enrollments', formularioApp), {
    status: 201, json: { ...inscripcionApp, team: equipoApp }
  });
  assert.match(llamadas[0].query, /inscribirseEnEquipo\(/);
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1', input: inputGraphQL });
});

test('si borran el equipo justo al inscribirse, team llega como null', async () => {
  const { pedir } = conRespuesta({ data: { inscribirseEnEquipo: { ...inscripcionGraphQL, equipo: null } } });
  assert.equal((await pedir('POST', '/teams/eq-1/enrollments', formularioApp)).json.team, null);
});

test('si falta un campo o no es del tipo correcto da 400 y dice cuál', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });

  for (const campo of Object.keys(formularioApp)) {
    for (const malo of [undefined, null, campo === 'semester' ? '7' : 7]) {
      const { status, json } = await pedir('POST', '/teams/eq-1/enrollments', { ...formularioApp, [campo]: malo });
      assert.equal(status, 400);
      assert.match(json.error.message, new RegExp(`"${campo}"`));
    }
  }
  assert.equal((await pedir('POST', '/teams/eq-1/enrollments', { ...formularioApp, semester: 7.5 })).status, 400);
  assert.equal((await pedir('POST', '/teams/eq-1/enrollments', [formularioApp])).status, 400);
  assert.equal(llamadas.length, 0);
});

test('los datos extra del JSON no llegan a deportes-service', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { inscribirseEnEquipo: { ...inscripcionGraphQL, equipo: null } } });
  await pedir('POST', '/teams/eq-1/enrollments', { ...formularioApp, usuarioId: 'otro', equipoId: 'otro' });
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1', input: inputGraphQL });
});

test('DELETE /teams/{id}/enrollments/me da de baja y no se confunde con borrar el equipo', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { darseDeBajaDeEquipo: { ...equipoGraphQL, estoyInscrito: false } } });

  assert.deepEqual(await pedir('DELETE', '/teams/eq-1/enrollments/me'), {
    status: 200, json: { ...equipoApp, already_enrolled: false }
  });
  assert.match(llamadas[0].query, /darseDeBajaDeEquipo\(/);
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1' });
});

test('DELETE /teams/{id}/enrollments sin "me" da 405: no se puede sacar a todos', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });
  assert.equal((await pedir('DELETE', '/teams/eq-1/enrollments')).status, 405);
  assert.equal(llamadas.length, 0);
});

test('GET /teams/{id}/enrollments regresa la lista, que puede estar vacía', async () => {
  const llena = conRespuesta({ data: { inscritosDeEquipo: [inscripcionGraphQL] } });
  assert.deepEqual(await llena.pedir('GET', '/teams/eq-1/enrollments'), { status: 200, json: [inscripcionApp] });
  assert.deepEqual(llena.llamadas[0].variables, { equipoId: 'eq-1' });

  const vacia = conRespuesta({ data: { inscritosDeEquipo: [] } });
  assert.deepEqual(await vacia.pedir('GET', '/teams/eq-1/enrollments'), { status: 200, json: [] });
});

test('GET /careers y POST /careers', async () => {
  const lista = conRespuesta({ data: { catalogoCarreras: [{ id: 'ca-1', nombre: 'Architecture' }] } });
  assert.deepEqual(await lista.pedir('GET', '/careers'), {
    status: 200, json: [{ career_id: 'ca-1', name: 'Architecture' }]
  });

  const nueva = conRespuesta({ data: { crearCarrera: { id: 'ca-2', nombre: 'Nursing' } } });
  assert.deepEqual(await nueva.pedir('POST', '/careers', { name: 'Nursing' }), {
    status: 201, json: { career_id: 'ca-2', name: 'Nursing' }
  });
  assert.deepEqual(nueva.llamadas[0].variables, { nombre: 'Nursing' });

  assert.equal((await nueva.pedir('POST', '/careers', {})).status, 400);
  assert.equal(nueva.llamadas.length, 1);
});

test('los errores llegan con su código HTTP y su mensaje', async () => {
  const casos = [
    ['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404],
    ['CONFLICT', 409], ['BAD_USER_INPUT', 400], ['SERVICE_UNAVAILABLE', 503]
  ];

  for (const [code, status] of casos) {
    const { pedir } = conRespuesta({ data: null, errors: [{ message: 'This team is full.', extensions: { code } }] });
    assert.deepEqual(await pedir('POST', '/teams/eq-1/enrollments', formularioApp), {
      status, json: { error: { code, message: 'This team is full.' } }
    });
  }
});

// ---------------- El gestor inscribe y da de baja a otro alumno ----------------

test('GET /teams/{id}/candidates regresa los alumnos que todavía no están en el equipo', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: {
      estudiantes: [
        { id: 'u-1', matricula: '260001', nombre: 'Ana Núñez' },
        { id: 'u-2', matricula: '260002', nombre: 'Beto Ruiz' }
      ],
      inscritosDeEquipo: [{ usuarioId: 'u-1' }]
    }
  });

  assert.deepEqual(await pedir('GET', '/teams/eq-1/candidates'), {
    status: 200, json: [{ user_id: 'u-2', student_id: '260002', name: 'Beto Ruiz' }]
  });
  assert.match(llamadas[0].query, /estudiantes \{/);
  assert.match(llamadas[0].query, /inscritosDeEquipo\(/);
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1' });
});

test('POST /teams/{id}/enrollments/{user_id} inscribe a ese alumno con el mismo formulario', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: { inscribirAlumnoEnEquipo: { ...inscripcionGraphQL, equipo: equipoGraphQL } }
  });

  assert.deepEqual(await pedir('POST', '/teams/eq-1/enrollments/u-2', formularioApp), {
    status: 201, json: { ...inscripcionApp, team: equipoApp }
  });
  assert.match(llamadas[0].query, /inscribirAlumnoEnEquipo\(/);
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1', alumnoId: 'u-2', input: inputGraphQL });
});

test('el formulario del gestor se revisa igual: si falta un campo da 400 y no llama a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });
  const { status, json } = await pedir('POST', '/teams/eq-1/enrollments/u-2', { ...formularioApp, career: undefined });
  assert.equal(status, 400);
  assert.match(json.error.message, /"career"/);
  assert.equal(llamadas.length, 0);
});

test('DELETE /teams/{id}/enrollments/{user_id} da de baja a ese alumno y regresa el equipo', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { darDeBajaAlumnoDeEquipo: { ...equipoGraphQL, inscritos: 19 } } });

  const { status, json } = await pedir('DELETE', '/teams/eq-1/enrollments/u-2');
  assert.equal(status, 200);
  assert.equal(json.enrolled, 19);
  assert.match(llamadas[0].query, /darDeBajaAlumnoDeEquipo\(/);
  assert.deepEqual(llamadas[0].variables, { equipoId: 'eq-1', alumnoId: 'u-2' });
});

// Lo que más me preocupaba: que "me" se tomara como el id de un alumno y la baja
// propia de Android dejara de funcionar.
test('"me" sigue siendo la baja propia y no se toma como id de alumno', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { darseDeBajaDeEquipo: { ...equipoGraphQL, estoyInscrito: false } } });

  await pedir('DELETE', '/teams/eq-1/enrollments/me');
  assert.match(llamadas[0].query, /darseDeBajaDeEquipo\(/);
  assert.doesNotMatch(llamadas[0].query, /darDeBajaAlumnoDeEquipo/);

  // POST a "me" no existe (cada quien se inscribe con POST /enrollments): 405.
  assert.equal((await pedir('POST', '/teams/eq-1/enrollments/me', formularioApp)).status, 405);
  assert.equal(llamadas.length, 1);
});

// Sin user_id en la lista, el encargado no tenía qué mandar en el DELETE de un alumno.
test('la lista de inscritos trae el user_id y sirve para dar de baja a ese alumno', async () => {
  const lista = conRespuesta({ data: { inscritosDeEquipo: [inscripcionGraphQL] } });
  const { json } = await lista.pedir('GET', '/teams/eq-1/enrollments');
  assert.equal(json[0].user_id, 'u-1');
  assert.match(lista.llamadas[0].query, /usuarioId/);

  const baja = conRespuesta({ data: { darDeBajaAlumnoDeEquipo: equipoGraphQL } });
  await baja.pedir('DELETE', `/teams/eq-1/enrollments/${json[0].user_id}`);
  assert.deepEqual(baja.llamadas[0].variables, { equipoId: 'eq-1', alumnoId: 'u-1' });
});
