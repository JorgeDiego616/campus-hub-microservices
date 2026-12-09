// Qué hace este archivo: prueba darse de baja de un equipo y quién puede ver la lista
// de inscritos. No prende Mongo (los datos viven en memoria).
//
// Por qué lo creé: la lista tiene datos personales, así que quiero estar seguro de
// que no la ve quien no debe, y de que una baja no libera lugares de más.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createInscripcionesUseCases } from '../src/application/inscripciones-use-cases.js';

const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;
const ana = { id: 'ana', rol: 'ESTUDIANTE' };

// Equipo de la entrenadora coach-1, lleno con Ana y Beto. Ana también está en eq-2.
function preparar() {
  const eventos = [];
  const equipos = new Map([
    ['eq-1', { id: 'eq-1', nombre: 'Halcones', entrenadorId: 'coach-1', cupo: 2, inscritos: 2 }],
    ['eq-2', { id: 'eq-2', nombre: 'Lobos', entrenadorId: null, cupo: 5, inscritos: 1 }]
  ]);
  let guardadas = [['eq-1', 'ana'], ['eq-1', 'beto'], ['eq-2', 'ana']]
    .map(([equipoId, usuarioId]) => ({ id: `${equipoId}/${usuarioId}`, equipoId, usuarioId, matricula: '20260001' }));

  const useCases = createInscripcionesUseCases({
    repositories: {
      equipoRepository: {
        async findById(id) { return equipos.has(id) ? { ...equipos.get(id) } : null; },
        async liberarLugar(id) { equipos.get(id).inscritos -= 1; }
      },
      inscripcionRepository: {
        async findByEquipo(equipoId) { return guardadas.filter((i) => i.equipoId === equipoId); },
        async findEquiposDeUsuario(usuarioId) {
          return guardadas.filter((i) => i.usuarioId === usuarioId).map((i) => i.equipoId);
        },
        async deleteByEquipoYUsuario(equipoId, usuarioId) {
          const borrada = guardadas.find((i) => i.equipoId === equipoId && i.usuarioId === usuarioId) ?? null;
          guardadas = guardadas.filter((i) => i !== borrada);
          return borrada;
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });

  return { useCases, equipos, eventos, ids: () => guardadas.map((i) => i.id) };
}

// ---------------- Darse de baja ----------------

test('darse de baja libera un lugar y solo borra su inscripción de ese equipo', async () => {
  const { useCases, ids, eventos } = preparar();
  const equipo = await useCases.darseDeBaja(ana, 'eq-1');

  assert.equal(equipo.inscritos, 1); // ya viene actualizado
  assert.deepEqual(ids(), ['eq-1/beto', 'eq-2/ana']);
  assert.equal(eventos[0].event, 'INSCRIPCION_EQUIPO_CANCELADA');
  assert.equal(eventos[0].payload.usuario_id, 'ana');
  assert.equal(eventos[0].payload.equipoId, 'eq-1');
});

test('tocar el botón de baja varias veces libera un solo lugar', async () => {
  const { useCases, equipos, eventos } = preparar();
  const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => useCases.darseDeBaja(ana, 'eq-1')));

  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(equipos.get('eq-1').inscritos, 1);
  assert.equal(eventos.length, 1);
});

test('si no estaba inscrito o el equipo no existe da NOT_FOUND', async () => {
  const { useCases, equipos } = preparar();
  const ajeno = { id: 'carla', rol: 'ESTUDIANTE' };

  await assert.rejects(() => useCases.darseDeBaja(ajeno, 'eq-1'), (e) => conCodigo('NOT_FOUND')(e) && /not enrolled/.test(e.message));
  await assert.rejects(() => useCases.darseDeBaja(ana, 'nada'), conCodigo('NOT_FOUND'));
  assert.equal(equipos.get('eq-1').inscritos, 2);
});

test('equiposDelUsuario regresa solo los suyos', async () => {
  const { useCases } = preparar();
  assert.deepEqual([...await useCases.equiposDelUsuario(ana)], ['eq-1', 'eq-2']);
  assert.deepEqual([...await useCases.equiposDelUsuario({ id: 'beto' })], ['eq-1']);
  assert.equal((await useCases.equiposDelUsuario({ id: 'nadie' })).size, 0);
});

// ---------------- Lista de inscritos ----------------

test('ADMIN, COORDINADOR y el entrenador del equipo ven la lista, y queda registrado', async () => {
  for (const actor of [{ id: 'a', rol: 'ADMIN' }, { id: 'c', rol: 'COORDINADOR', permisos: ['DEPORTES'] }, { id: 'coach-1', rol: 'ENTRENADOR' }]) {
    const { useCases, eventos } = preparar();
    const lista = await useCases.inscritosDeEquipo(actor, 'eq-1');

    assert.deepEqual(lista.map((i) => i.usuarioId), ['ana', 'beto']);
    assert.equal(eventos[0].event, 'CONSULTA_DATOS_SENSIBLES');
    assert.equal(eventos[0].payload.usuario_id, actor.id);
    assert.doesNotMatch(JSON.stringify(eventos[0]), /20260001/);
  }
});

test('los estudiantes y los entrenadores de otro equipo no ven la lista', async () => {
  const { useCases, eventos } = preparar();
  const negados = [
    ana, // aunque esté inscrita
    { id: 'coach-2', rol: 'ENTRENADOR' }, { id: 'x', rol: 'PROFESOR' }, { id: 'x', rol: 'BECARIO' }
  ];

  for (const actor of negados) {
    await assert.rejects(() => useCases.inscritosDeEquipo(actor, 'eq-1'), conCodigo('FORBIDDEN'));
  }
  // eq-2 no tiene entrenador: ninguno la ve.
  await assert.rejects(() => useCases.inscritosDeEquipo({ id: 'coach-1', rol: 'ENTRENADOR' }, 'eq-2'), conCodigo('FORBIDDEN'));
  assert.equal(eventos.length, 0);
});
