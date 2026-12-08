// Qué hace este archivo: prueba que al inscribirse no haya repetidos ni se pase el
// cupo, aun si varios lo hacen al mismo tiempo. No prende Mongo (los datos viven
// en memoria).
//
// Por qué lo creé: lo difícil de probar a mano es que dos personas toquen el botón
// en el mismo instante. Va aparte de inscripcion.test.js, que solo revisa el
// formulario.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createInscripcionesUseCases } from '../src/application/inscripciones-use-cases.js';
import { InscripcionModel } from '../src/infrastructure/mongoose-models.js';

const formulario = {
  nombre: 'Ana', apellido: 'Núñez', matricula: '20260001', carrera: 'Ingeniería en Software', semestre: 7
};
const alumno = (n) => ({ id: `alumno-${n}`, rol: 'ESTUDIANTE' });
const conflicto = (patron) => (e) => e.extensions?.code === 'CONFLICT' && patron.test(e.message);

function preparar({ cupo = 2 } = {}) {
  const equipos = new Map(['eq-1', 'eq-2'].map((id) => [id, { id, cupo, inscritos: 0 }]));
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

  const { inscribirse } = createInscripcionesUseCases({ repositories });
  return {
    equipos, guardadas, repositories,
    inscribir: (actor, equipoId = 'eq-1', cambios = {}) => inscribirse(actor, { equipoId, ...formulario, ...cambios })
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
