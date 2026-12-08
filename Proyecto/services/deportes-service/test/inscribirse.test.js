// Qué hace este archivo: prueba que al inscribirse no haya repetidos, ni se pase el
// cupo (aun si varios lo hacen al mismo tiempo), ni se usen datos falsos. No prende Mongo (los datos viven
// en memoria).
//
// Por qué lo creé: lo difícil de probar a mano es que dos personas toquen el botón
// en el mismo instante. Va aparte de inscripcion.test.js, que solo revisa el
// formulario.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createInscripcionesUseCases } from '../src/application/inscripciones-use-cases.js';
import { InscripcionModel } from '../src/infrastructure/mongoose-models.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';
import { createAcademicoClient } from '../src/infrastructure/academico-client.js';
import { assertCanEnroll } from '../src/domain/authorization.js';

const formulario = {
  nombre: 'Ana', apellido: 'Núñez', matricula: '20260001', carrera: 'Software Engineering', semestre: 7
};
const alumno = (n) => ({ id: `alumno-${n}`, rol: 'ESTUDIANTE' });
const conflicto = (patron) => (e) => e.extensions?.code === 'CONFLICT' && patron.test(e.message);

function preparar({
  cupo = 2,
  buscarMatricula = async () => '20260001',
  listarCarreras = async () => ['Nursing', 'Software Engineering']
} = {}) {
  const eventos = [];
  const equipos = new Map(['eq-1', 'eq-2'].map((id) => [id, { id, nombre: 'Halcones', cupo, inscritos: 0 }]));
  const guardadas = new Map();

  const repositories = {
    equipoRepository: {
      async findById(id) { return equipos.get(id) ?? null; },
      async reservarLugar(id) {
        const equipo = equipos.get(id);
        if (!equipo || equipo.inscritos >= equipo.cupo) return null;
        equipo.inscritos += 1;
        return equipo;
      },
      async liberarLugar(id) { equipos.get(id).inscritos -= 1; }
    },
    inscripcionRepository: {
      async findByEquipoYUsuario(equipoId, usuarioId) { return guardadas.get(`${equipoId}/${usuarioId}`) ?? null; },
      async create(datos) {
        const clave = `${datos.equipoId}/${datos.usuarioId}`;
        if (guardadas.has(clave)) return null;
        guardadas.set(clave, datos);
        return { id: clave, ...datos };
      }
    }
  };

  const { inscribirse } = createInscripcionesUseCases({
    repositories,
    buscarMatricula,
    listarCarreras,
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return {
    equipos, guardadas, repositories, eventos,
    inscribir: (actor, equipoId = 'eq-1', cambios = {}) => inscribirse(actor, { equipoId, ...formulario, ...cambios }, 'Bearer abc')
  };
}

test('inscribirse guarda los datos y ocupa un lugar', async () => {
  const { inscribir, equipos } = preparar();
  const inscripcion = await inscribir(alumno(1));

  assert.deepEqual(inscripcion, { id: 'eq-1/alumno-1', equipoId: 'eq-1', usuarioId: 'alumno-1', ...formulario });
  assert.equal(equipos.get('eq-1').inscritos, 1);
});

test('el usuario sale de la sesión aunque el formulario mande otro', async () => {
  const { inscribir } = preparar();
  assert.equal((await inscribir(alumno(1), 'eq-1', { usuarioId: 'alumno-9' })).usuarioId, 'alumno-1');
});

test('puede estar en varios equipos, pero no dos veces en el mismo', async () => {
  const { inscribir, equipos } = preparar();
  await inscribir(alumno(1), 'eq-1');
  await inscribir(alumno(1), 'eq-2');

  await assert.rejects(() => inscribir(alumno(1), 'eq-1'), conflicto(/already enrolled/));
  assert.equal(equipos.get('eq-1').inscritos, 1);
});

test('si el equipo está lleno no entra nadie más', async () => {
  const { inscribir, equipos, guardadas } = preparar({ cupo: 1 });
  await inscribir(alumno(1));

  await assert.rejects(() => inscribir(alumno(2)), conflicto(/full/));
  // Al que ya estaba dentro le dice eso, no que está lleno.
  await assert.rejects(() => inscribir(alumno(1)), conflicto(/already enrolled/));
  assert.equal(equipos.get('eq-1').inscritos, 1);
  assert.equal(guardadas.size, 1);
});

test('diez al mismo tiempo por tres lugares: entran tres', async () => {
  const { inscribir, equipos, guardadas } = preparar({ cupo: 3 });
  const resultados = await Promise.allSettled(Array.from({ length: 10 }, (_, n) => inscribir(alumno(n))));

  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 3);
  assert.equal(equipos.get('eq-1').inscritos, 3);
  assert.equal(guardadas.size, 3);
});

test('tocar el botón varias veces a la vez cuenta como una sola', async () => {
  const { inscribir, equipos, guardadas } = preparar({ cupo: 10 });
  const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => inscribir(alumno(1))));

  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(equipos.get('eq-1').inscritos, 1);
  assert.equal(guardadas.size, 1);
});

test('si falla al guardar, el lugar se regresa', async () => {
  const { inscribir, equipos, repositories } = preparar();
  repositories.inscripcionRepository.create = async () => { throw new Error('Mongo caído'); };

  await assert.rejects(() => inscribir(alumno(1)), /Mongo caído/);
  assert.equal(equipos.get('eq-1').inscritos, 0);
});

test('un equipo que no existe o un formulario malo no ocupan lugar', async () => {
  const { inscribir, equipos } = preparar();

  await assert.rejects(() => inscribir(alumno(1), 'nada'), (e) => e.extensions.code === 'NOT_FOUND');
  await assert.rejects(() => inscribir(alumno(1), 'eq-1', { semestre: 11 }), (e) => e.extensions.code === 'BAD_USER_INPUT');
  assert.equal(equipos.get('eq-1').inscritos, 0);
});

test('el índice único de Mongo es por equipo y usuario', () => {
  const unico = InscripcionModel.schema.indexes().find(([, opciones]) => opciones.unique);
  assert.deepEqual(unico[0], { equipoId: 1, usuarioId: 1 });
});

// ---------------- Carrera y matrícula ----------------

test('la carrera debe existir; si no, no ocupa lugar', async () => {
  const { inscribir, equipos, guardadas } = preparar();

  for (const carrera of ['Magia', 'Engineering']) {
    await assert.rejects(
      () => inscribir(alumno(1), 'eq-1', { carrera }),
      (e) => e.extensions?.code === 'BAD_USER_INPUT' && /career from the list/.test(e.message)
    );
  }
  assert.equal(equipos.get('eq-1').inscritos, 0);
  assert.equal(guardadas.size, 0);

  assert.equal((await inscribir(alumno(1), 'eq-1', { carrera: 'Nursing' })).carrera, 'Nursing');
});

const datosMalos = (patron) => (e) => e.extensions?.code === 'BAD_USER_INPUT' && patron.test(e.message);
const noDisponible = (e) => e.extensions?.code === 'SERVICE_UNAVAILABLE';

test('la matrícula debe ser la de la cuenta', async () => {
  const preguntas = [];
  const { inscribir, equipos, guardadas } = preparar({
    async buscarMatricula(...datos) { preguntas.push(datos); return '20260001'; }
  });

  await assert.rejects(() => inscribir(alumno(1), 'eq-1', { matricula: '20269999' }), datosMalos(/does not match/));
  assert.equal(equipos.get('eq-1').inscritos, 0);
  assert.equal(guardadas.size, 0);
  // Pregunta por el usuario de la sesión y con su propio token.
  assert.deepEqual(preguntas, [['alumno-1', 'Bearer abc']]);
});

test('si la cuenta ya no existe no se puede inscribir', async () => {
  const { inscribir } = preparar({ buscarMatricula: async () => null });
  await assert.rejects(() => inscribir(alumno(1)), datosMalos(/does not match/));
});

test('si seguridad o académico no contestan, no se inscribe ni ocupa lugar', async () => {
  const peticion = async () => { throw new Error('ECONNREFUSED'); };
  const { buscarMatricula } = createSeguridadClient({ url: 'http://seguridad/', peticion });
  const { listarCarreras } = createAcademicoClient({ url: 'http://academico/', peticion });

  for (const caido of [{ buscarMatricula }, { listarCarreras }]) {
    const { inscribir, equipos, guardadas } = preparar(caido);
    await assert.rejects(() => inscribir(alumno(1)), noDisponible);
    assert.equal(equipos.get('eq-1').inscritos, 0);
    assert.equal(guardadas.size, 0);
  }
});

// Contesta con los datos que le doy y apunta lo que le mandaron.
function servicioFalso(data) {
  const enviados = [];
  return {
    enviados,
    async peticion(url, { headers, body }) {
      enviados.push({ url, headers, ...JSON.parse(body) });
      return { async json() { return { data }; } };
    }
  };
}

test('buscarMatricula le pregunta a seguridad con el token del estudiante', async () => {
  const { peticion, enviados } = servicioFalso({ verUsuario: { matricula: '20260001' } });
  const cliente = createSeguridadClient({ url: 'http://seguridad/', peticion });

  assert.equal(await cliente.buscarMatricula('alumno-1', 'Bearer abc'), '20260001');
  assert.equal(enviados[0].headers.authorization, 'Bearer abc');
  assert.deepEqual(enviados[0].variables, { id: 'alumno-1' });

  const vacio = createSeguridadClient({ url: 'http://seguridad/', peticion: servicioFalso({ verUsuario: null }).peticion });
  assert.equal(await vacio.buscarMatricula('alumno-1', 'Bearer abc'), null);
});

test('listarCarreras regresa solo los nombres y no manda token', async () => {
  const { peticion, enviados } = servicioFalso({ catalogoCarreras: [{ nombre: 'Law' }, { nombre: 'Nursing' }] });
  const cliente = createAcademicoClient({ url: 'http://academico/', peticion });

  assert.deepEqual(await cliente.listarCarreras(), ['Law', 'Nursing']);
  assert.equal('authorization' in enviados[0].headers, false);
});

// ---------------- Permisos y auditoría ----------------

test('solo un ESTUDIANTE se puede inscribir, aunque los demás hereden su rol', () => {
  assert.doesNotThrow(() => assertCanEnroll(alumno(1)));

  for (const rol of ['ADMIN', 'COORDINADOR', 'ENTRENADOR', 'PROFESOR', 'BECARIO']) {
    assert.throws(() => assertCanEnroll({ id: 'x', rol }), (e) => e.extensions.code === 'FORBIDDEN');
  }
  assert.throws(() => assertCanEnroll(null), (e) => e.extensions.code === 'UNAUTHENTICATED');
});

test('la auditoría dice quién y en qué equipo, sin datos personales', async () => {
  const { inscribir, eventos } = preparar({ cupo: 1 });
  await inscribir(alumno(1));
  await assert.rejects(() => inscribir(alumno(2))); // lleno: no se audita como inscripción

  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].event, 'INSCRIPCION_EQUIPO_CREADA');
  assert.equal(eventos[0].payload.usuario_id, 'alumno-1');
  assert.equal(eventos[0].payload.equipoId, 'eq-1');
  assert.doesNotMatch(JSON.stringify(eventos[0]), /20260001|Núñez/);
});
