// Qué hace este archivo: prueba la cuenta de lugares de los equipos y quién puede
// cambiar el cupo.
//
// Por qué lo creé: de esa cuenta depende que la app diga "Lugares disponibles" o
// "Cupo lleno", y lo fácil de equivocar es justo el último lugar.

import assert from 'node:assert/strict';
import test from 'node:test';

import { CUPO_POR_DEFECTO, estadoDelCupo, lugaresDelEquipo } from '../src/domain/cupo.js';
import { EquipoModel } from '../src/infrastructure/mongoose-models.js';
import { createSportsUseCases } from '../src/application/sports-use-cases.js';

test('mientras quede un lugar está DISPONIBLE; con el último pasa a LLENO', () => {
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 0 }), 'DISPONIBLE');
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 19 }), 'DISPONIBLE');
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 20 }), 'LLENO');
});

test('los lugares nunca salen negativos', () => {
  assert.equal(lugaresDelEquipo({ cupo: 20, inscritos: 12 }), 8);
  assert.equal(lugaresDelEquipo({ cupo: 10, inscritos: 12 }), 0);
  assert.equal(estadoDelCupo({ cupo: 10, inscritos: 12 }), 'LLENO');
});

// hydrate arma el equipo como si viniera de Mongo, sin conectarse.
test('un equipo guardado antes de que hubiera cupos queda con 20 y 0 inscritos', () => {
  const viejo = EquipoModel.hydrate({
    _id: '6ae7fba681d41921814fca2e', nombre: 'Dorados', deporte: 'Futbol', categoria: 'FEMENIL'
  });

  assert.equal(CUPO_POR_DEFECTO, 20);
  assert.equal(viejo.cupo, 20);
  assert.equal(viejo.inscritos, 0);
});

// ---------------- Editar el cupo ----------------

const conCodigo = (codigo) => (error) => error.extensions.code === codigo;

// Un equipo de la entrenadora coach-1, con cupo de 20 y 12 inscritos.
function preparar() {
  const eventos = [];
  const equipo = { id: 'eq-1', nombre: 'Halcones', entrenadorId: 'coach-1', cupo: 20, inscritos: 12 };

  const useCases = createSportsUseCases({
    repositories: {
      equipoRepository: {
        async findById(id) { return id === 'eq-1' ? { ...equipo } : null; },
        async updateCupo(_id, cupo) {
          if (equipo.inscritos > cupo) return null;
          equipo.cupo = cupo;
          return { ...equipo };
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });

  return { equipo, eventos, editar: (actor, cupo, equipoId = 'eq-1') => useCases.actualizarCupo(actor, { equipoId, cupo }) };
}

test('ADMIN, COORDINADOR y el entrenador del equipo pueden editar el cupo', async () => {
  const permitidos = [
    { id: 'a', rol: 'ADMIN' }, { id: 'c', rol: 'COORDINADOR', permisos: ['DEPORTES'] }, { id: 'coach-1', rol: 'ENTRENADOR' }
  ];

  for (const actor of permitidos) {
    const { editar, eventos } = preparar();
    assert.equal((await editar(actor, 30)).cupo, 30);

    assert.equal(eventos[0].event, 'CUPO_ACTUALIZADO');
    assert.equal(eventos[0].payload.usuario_id, actor.id);
    assert.equal(eventos[0].payload.antes, 20);
    assert.equal(eventos[0].payload.despues, 30);
  }
});

test('un entrenador no puede editar el cupo de un equipo ajeno, ni los demás roles', async () => {
  const { editar, equipo, eventos } = preparar();
  const negados = [
    { id: 'coach-2', rol: 'ENTRENADOR' },
    // Aunque el id coincida: si ya no es ENTRENADOR, ya no manda en el equipo.
    { id: 'coach-1', rol: 'ESTUDIANTE' },
    { id: 'x', rol: 'PROFESOR' }, { id: 'x', rol: 'BECARIO' }, { id: 'x', rol: 'ESTUDIANTE' }
  ];

  for (const actor of negados) await assert.rejects(() => editar(actor, 30), conCodigo('FORBIDDEN'));
  await assert.rejects(() => editar(null, 30), conCodigo('UNAUTHENTICATED'));
  assert.equal(equipo.cupo, 20);
  assert.equal(eventos.length, 0);
});

test('un equipo sin entrenador asignado no lo puede editar ningún entrenador', async () => {
  const { editar, equipo } = preparar();
  equipo.entrenadorId = null;
  await assert.rejects(() => editar({ id: 'coach-1', rol: 'ENTRENADOR' }, 30), conCodigo('FORBIDDEN'));
});

test('el cupo debe ser un entero de 1 a 500', async () => {
  const { editar } = preparar();
  for (const malo of [0, -5, 20.5, 501, NaN, '30', null]) {
    await assert.rejects(() => editar({ id: 'a', rol: 'ADMIN' }, malo), conCodigo('BAD_USER_INPUT'));
  }
  assert.equal((await editar({ id: 'a', rol: 'ADMIN' }, 500)).cupo, 500);
});

test('el cupo puede bajar hasta los inscritos, pero no menos', async () => {
  const { editar, equipo } = preparar();
  const admin = { id: 'a', rol: 'ADMIN' };

  await assert.rejects(() => editar(admin, 11), (e) => conCodigo('CONFLICT')(e) && /12 enrolled/.test(e.message));
  assert.equal(equipo.cupo, 20);

  const justo = await editar(admin, 12);
  assert.equal(estadoDelCupo(justo), 'LLENO');
  // Y si después le suben el cupo, vuelve a haber lugares.
  assert.equal(estadoDelCupo(await editar(admin, 13)), 'DISPONIBLE');
});

test('editar el cupo de un equipo que no existe da NOT_FOUND', async () => {
  const { editar } = preparar();
  await assert.rejects(() => editar({ id: 'a', rol: 'ADMIN' }, 30, 'nada'), conCodigo('NOT_FOUND'));
});
