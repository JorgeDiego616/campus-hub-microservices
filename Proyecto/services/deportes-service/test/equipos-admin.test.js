// Qué hace este archivo: prueba crear, editar y borrar equipos (lo que va a
// usar el ADMIN desde la app) sin prender Mongo ni RabbitMQ.
//
// Por qué lo creé: borrar un equipo no se puede deshacer y se lleva sus
// prácticas, así que quiero estar seguro de que funciona antes de subirlo a la
// nube. No lo puse en eventos-auditoria.test.js porque ese solo revisa los
// datos de auditoría y aquí necesito un repositorio falso que sí guarde equipos.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createSportsUseCases } from '../src/application/sports-use-cases.js';

const admin = { id: 'admin-1', rol: 'ADMIN', ip_origen: '189.2.3.4', jti: 'sesion-1' };
const practica = { id: 'pr-1', fecha: '2026-12-01', horaInicio: '10:00', horaFin: '11:00', ubicacionId: 'c-1' };

// Repositorio falso: guarda los equipos en un Map en vez de en Mongo.
function preparar() {
  const eventos = [];
  const equipos = new Map([
    ['eq-1', { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL', practicas: [practica] }],
    ['eq-2', { id: 'eq-2', nombre: 'Águilas', deporte: 'Voleibol', categoria: 'FEMENIL', practicas: [] }]
  ]);

  const equipoRepository = {
    async create(e) {
      const creado = { ...e, id: 'eq-nuevo' };
      equipos.set(creado.id, creado);
      return creado;
    },
    async findById(id) { return equipos.get(id) ?? null; },
    async existeRepetido({ id, nombre, deporte, categoria }) {
      return [...equipos.values()].some((e) => e.id !== id
        && e.nombre === nombre && e.deporte === deporte && e.categoria === categoria);
    },
    async update({ id, nombre, deporte, categoria }) {
      if (!equipos.has(id)) return null;
      const editado = { ...equipos.get(id), nombre, deporte, categoria };
      equipos.set(id, editado);
      return editado;
    },
    async deleteById(id) {
      const equipo = equipos.get(id) ?? null;
      equipos.delete(id);
      return equipo;
    }
  };

  const useCases = createSportsUseCases({
    repositories: { equipoRepository },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });

  return { useCases, equipos, eventos };
}

const conCodigo = (codigo) => (error) => error.extensions.code === codigo;

test('editar cambia los datos, conserva las prácticas y audita el antes y después', async () => {
  const { useCases, eventos } = preparar();
  const editado = await useCases.actualizarEquipo(admin, {
    id: 'eq-1', nombre: ' Halcones Rojos ', deporte: 'Fútbol', categoria: 'mixto'
  });

  assert.equal(editado.nombre, 'Halcones Rojos'); // sin espacios de más
  assert.equal(editado.categoria, 'MIXTO');
  assert.deepEqual(editado.practicas, [practica]);

  const { event, payload } = eventos[0];
  assert.equal(event, 'EQUIPO_ACTUALIZADO');
  assert.equal(payload.usuario_id, 'admin-1');
  assert.equal(payload.antes.nombre, 'Halcones');
  assert.equal(payload.despues.nombre, 'Halcones Rojos');
});

test('editar sin cambiar nada no choca consigo mismo', async () => {
  const { useCases } = preparar();
  await assert.doesNotReject(() => useCases.actualizarEquipo(admin, {
    id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL'
  }));
});

test('no deja crear ni editar un equipo que quede repetido', async () => {
  const { useCases, equipos, eventos } = preparar();
  const repetido = { nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' };

  await assert.rejects(() => useCases.registrarEquipo(admin, repetido), conCodigo('CONFLICT'));
  await assert.rejects(() => useCases.actualizarEquipo(admin, { id: 'eq-2', ...repetido }), conCodigo('CONFLICT'));

  assert.equal(equipos.size, 2);
  assert.equal(equipos.get('eq-2').nombre, 'Águilas');
  assert.equal(eventos.length, 0); // si no cambió nada, no se audita nada
});

test('editar con datos inválidos da BAD_USER_INPUT y no guarda', async () => {
  const { useCases, equipos } = preparar();
  const base = { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' };

  await assert.rejects(() => useCases.actualizarEquipo(admin, { ...base, nombre: '  ' }), conCodigo('BAD_USER_INPUT'));
  await assert.rejects(() => useCases.actualizarEquipo(admin, { ...base, categoria: 'OTRA' }), conCodigo('BAD_USER_INPUT'));
  assert.equal(equipos.get('eq-1').nombre, 'Halcones');
});

test('borrar quita el equipo con sus prácticas y queda en auditoría como WARNING', async () => {
  const { useCases, equipos, eventos } = preparar();
  const eliminado = await useCases.eliminarEquipo(admin, 'eq-1');

  assert.equal(eliminado.id, 'eq-1');
  assert.equal(equipos.has('eq-1'), false);
  assert.equal(equipos.has('eq-2'), true); // el otro equipo sigue ahí

  const { event, payload } = eventos[0];
  assert.equal(event, 'EQUIPO_ELIMINADO');
  assert.equal(payload.severidad, 'WARNING');
  assert.equal(payload.usuario_id, 'admin-1');
  assert.equal(payload.practicasEliminadas, 1);
});

test('editar o borrar un equipo que no existe da NOT_FOUND', async () => {
  const { useCases, eventos } = preparar();

  await assert.rejects(
    () => useCases.actualizarEquipo(admin, { id: 'nada', nombre: 'A', deporte: 'B', categoria: 'MIXTO' }),
    conCodigo('NOT_FOUND')
  );
  await assert.rejects(() => useCases.eliminarEquipo(admin, 'nada'), conCodigo('NOT_FOUND'));
  assert.equal(eventos.length, 0);
});
