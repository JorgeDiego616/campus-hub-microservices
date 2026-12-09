// Qué hace este archivo: prueba las rutas de planes académicos del Gateway, sin prender Apollo
// ni los demás servicios (la respuesta de GraphQL es inventada).
//
// Por qué lo creé: para asegurar el JSON de las pantallas de planes y del horario.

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

// ---------------- Datos de ejemplo ----------------

const periodoGraphQL = { id: 'p-1', nombre: 'Fall 2027', fechaInicio: '2027-08-01T00:00:00.000Z', fechaFin: '2027-12-15T00:00:00.000Z' };
const periodoApp = { period_id: 'p-1', name: 'Fall 2027', start_date: '2027-08-01', end_date: '2027-12-15' };
const carreraGraphQL = { id: 'ca-1', nombre: 'Law' };
const carreraApp = { career_id: 'ca-1', name: 'Law' };
const materiaGraphQL = { id: 'm-1', nombre: 'Math', creditos: 8 };
const materiaApp = { subject_id: 'm-1', name: 'Math', credits: 8 };

const planGraphQL = {
  id: 'pl-1', nombre: 'Plan A', periodo: periodoGraphQL, carreras: [carreraGraphQL],
  materias: [{
    id: 'mp-1', materia: materiaGraphQL, profesorId: 'pr-1', profesor: 'Luis García', carreras: [carreraGraphQL],
    bloques: [{ diaSemana: 1, horaInicio: '08:00', horaFin: '10:00', aula: 'A-101' }, { diaSemana: 7, horaInicio: '08:00', horaFin: '10:00', aula: null }]
  }]
};
const clasesApp = [
  { day: 'MONDAY', start_time: '08:00', end_time: '10:00', classroom: 'A-101' },
  { day: 'SUNDAY', start_time: '08:00', end_time: '10:00', classroom: null }
];
const planApp = {
  plan_id: 'pl-1', name: 'Plan A', period: periodoApp, careers: [carreraApp],
  subjects: [{
    plan_subject_id: 'mp-1', subject: materiaApp, professor_id: 'pr-1', professor: 'Luis García', careers: [carreraApp], classes: clasesApp
  }]
};
const planPeticion = { name: 'Plan A', period_id: 'p-1', career_ids: ['ca-1'] };
const materiaPeticion = { subject_id: 'm-1', professor_id: 'pr-1', career_ids: ['ca-1'], classes: clasesApp };
const bloques = planGraphQL.materias[0].bloques;

// ---------------- Pruebas ----------------

test('cada ruta manda lo correcto a GraphQL y contesta lo que espera la app', async () => {
  const casos = [
    ['GET', '/subjects', undefined, { materias: [materiaGraphQL] }, {}, 200, [materiaApp]],
    ['POST', '/subjects', { name: 'Math', credits: 8 }, { crearMateria: materiaGraphQL }, { input: { nombre: 'Math', creditos: 8 } }, 201, materiaApp],
    ['GET', '/periods', undefined, { periodos: [periodoGraphQL] }, {}, 200, [periodoApp]],
    ['POST', '/periods', { name: 'Fall 2027', start_date: '2027-08-01', end_date: '2027-12-15' }, { crearPeriodo: periodoGraphQL },
      { input: { nombre: 'Fall 2027', fechaInicio: '2027-08-01', fechaFin: '2027-12-15' } }, 201, periodoApp],
    ['PUT', '/periods/p-1', { name: 'Fall 2027', start_date: '2027-08-01', end_date: '2027-12-15' }, { actualizarPeriodo: periodoGraphQL },
      { id: 'p-1', input: { nombre: 'Fall 2027', fechaInicio: '2027-08-01', fechaFin: '2027-12-15' } }, 200, periodoApp],
    ['DELETE', '/periods/p-1', undefined, { eliminarPeriodo: 'p-1' }, { id: 'p-1' }, 200, { period_id: 'p-1', deleted: true }],
    ['GET', '/professors', undefined, { profesores: [{ id: 'pr-1', nombre: 'Luis' }] }, {}, 200, [{ professor_id: 'pr-1', name: 'Luis' }]],
    ['GET', '/subject-limit', undefined, { limiteMaterias: 6 }, {}, 200, { limit: 6 }],
    ['PUT', '/subject-limit', { limit: 7 }, { actualizarLimiteMaterias: 7 }, { limite: 7 }, 200, { limit: 7 }],
    ['GET', '/plans', undefined, { planesAcademicos: [planGraphQL] }, { periodoId: null }, 200, [planApp]],
    ['GET', '/plans?period_id=p-1', undefined, { planesAcademicos: [] }, { periodoId: 'p-1' }, 200, []],
    ['GET', '/plans?period_id=', undefined, { planesAcademicos: [] }, { periodoId: null }, 200, []],
    ['POST', '/plans', planPeticion, { crearPlanAcademico: planGraphQL },
      { input: { nombre: 'Plan A', periodoId: 'p-1', carreraIds: ['ca-1'] } }, 201, planApp],
    ['GET', '/plans/pl-1', undefined, { planAcademico: planGraphQL }, { id: 'pl-1' }, 200, planApp],
    // Al editar, el periodo y la materia no se mandan aunque vengan.
    ['PUT', '/plans/pl-1', planPeticion, { actualizarPlanAcademico: planGraphQL },
      { id: 'pl-1', input: { nombre: 'Plan A', carreraIds: ['ca-1'] } }, 200, planApp],
    ['DELETE', '/plans/pl-1', undefined, { eliminarPlanAcademico: 'pl-1' }, { id: 'pl-1' }, 200, { plan_id: 'pl-1', deleted: true }],
    ['POST', '/plans/pl-1/subjects', materiaPeticion, { agregarMateriaAPlan: planGraphQL },
      { planId: 'pl-1', input: { materiaId: 'm-1', profesorId: 'pr-1', carreraIds: ['ca-1'], bloques } }, 201, planApp],
    ['PUT', '/plan-subjects/mp-1', materiaPeticion, { actualizarMateriaDePlan: planGraphQL },
      { id: 'mp-1', input: { profesorId: 'pr-1', carreraIds: ['ca-1'], bloques } }, 200, planApp],
    ['DELETE', '/plan-subjects/mp-1', undefined, { quitarMateriaDePlan: planGraphQL }, { id: 'mp-1' }, 200, planApp]
  ];

  for (const [metodo, url, cuerpo, data, variables, status, json] of casos) {
    const { pedir, llamadas } = conRespuesta({ data });
    assert.deepEqual(await pedir(metodo, url, cuerpo), { status, json }, `${metodo} ${url}`);
    assert.deepEqual(llamadas[0].variables, variables, `${metodo} ${url}`);
  }
});

test('GET /schedule regresa el horario por día, con o sin filtros', async () => {
  const { pedir, llamadas } = conRespuesta({
    data: {
      horarioDeCarrera: {
        carrera: carreraGraphQL, periodo: periodoGraphQL,
        dias: [
          { diaSemana: 1, clases: [{ materiaDePlanId: 'mp-1', materia: 'Math', profesor: 'Luis', horaInicio: '08:00', horaFin: '10:00', aula: null }] },
          { diaSemana: 2, clases: [] }
        ]
      }
    }
  });
  assert.deepEqual(await pedir('GET', '/schedule'), {
    status: 200,
    json: {
      career: carreraApp, period: periodoApp,
      days: [
        { day: 'MONDAY', classes: [{ plan_subject_id: 'mp-1', subject: 'Math', professor: 'Luis', start_time: '08:00', end_time: '10:00', classroom: null }] },
        { day: 'TUESDAY', classes: [] }
      ]
    }
  });
  await pedir('GET', '/schedule?career_id=ca-1&period_id=p-1');
  assert.deepEqual(llamadas.map(({ variables }) => variables), [{ carreraId: null, periodoId: null }, { carreraId: 'ca-1', periodoId: 'p-1' }]);
});

test('un plan que no existe da 404', async () => {
  const { pedir } = conRespuesta({ data: { planAcademico: null } });
  assert.deepEqual(await pedir('GET', '/plans/x'), {
    status: 404, json: { error: { code: 'NOT_FOUND', message: 'That plan does not exist.' } }
  });
});

test('si falta un dato o no es del tipo correcto da 400 y no llega a GraphQL', async () => {
  const { pedir, llamadas } = conRespuesta({ data: {} });
  const clase = clasesApp[0];
  const conClase = (cambios) => ({ ...materiaPeticion, classes: [{ ...clase, ...cambios }] });

  const malos = [
    ['POST', '/subjects', { name: 'Math' }], ['POST', '/subjects', { name: 'Math', credits: '8' }], ['POST', '/subjects', { credits: 8 }],
    ['PUT', '/periods/p-1', { name: 'X' }], ['PUT', '/periods/p-1', { name: 'X', start_date: '2027-02-31', end_date: '2027-12-01' }],
    ['POST', '/periods', { name: 'X', start_date: '2027-08-01' }], ['POST', '/periods', { name: 'X', start_date: '01/08/2027', end_date: '2027-12-01' }],
    ['POST', '/periods', { name: 'X', start_date: '2027-02-31', end_date: '2027-12-01' }], ['POST', '/periods', { name: 'X', start_date: '2027-13-01', end_date: '2028-01-01' }],
    ['PUT', '/subject-limit', {}], ['PUT', '/subject-limit', { limit: '6' }], ['PUT', '/subject-limit', { limit: 6.5 }],
    ...Object.keys(planPeticion).map((campo) => ['POST', '/plans', { ...planPeticion, [campo]: undefined }]),
    ['POST', '/plans', { ...planPeticion, career_ids: 'ca-1' }], ['POST', '/plans', { ...planPeticion, career_ids: [1] }], ['PUT', '/plans/x', []],
    ...Object.keys(materiaPeticion).map((campo) => ['POST', '/plans/x/subjects', { ...materiaPeticion, [campo]: null }]),
    ...[{ day: 'LUNES' }, { day: 1 }, { day: '' }, { start_time: null }, { end_time: 10 }, { classroom: 101 }].map((c) => ['PUT', '/plan-subjects/x', conClase(c)]),
    ['PUT', '/plan-subjects/x', { ...materiaPeticion, classes: ['hola'] }]
  ];

  for (const [metodo, url, cuerpo] of malos) {
    assert.equal((await pedir(metodo, url, cuerpo)).status, 400, `${url} ${JSON.stringify(cuerpo)}`);
  }
  assert.equal(llamadas.length, 0);
});

test('el día se acepta en minúsculas y el salón puede faltar', async () => {
  const { pedir, llamadas } = conRespuesta({ data: { actualizarMateriaDePlan: planGraphQL } });
  await pedir('PUT', '/plan-subjects/mp-1', { ...materiaPeticion, classes: [{ day: ' friday ', start_time: '08:00', end_time: '09:00' }] });
  assert.deepEqual(llamadas[0].variables.input.bloques, [{ diaSemana: 5, horaInicio: '08:00', horaFin: '09:00', aula: null }]);
});

test('los errores llegan con su código HTTP y su mensaje', async () => {
  for (const [code, status] of [['UNAUTHENTICATED', 401], ['FORBIDDEN', 403], ['NOT_FOUND', 404], ['CONFLICT', 409], ['BAD_USER_INPUT', 400], ['SERVICE_UNAVAILABLE', 503]]) {
    const { pedir } = conRespuesta({ data: null, errors: [{ message: 'Nope.', extensions: { code } }] });
    assert.deepEqual(await pedir('POST', '/plans/x/subjects', materiaPeticion), { status, json: { error: { code, message: 'Nope.' } } });
  }
});
