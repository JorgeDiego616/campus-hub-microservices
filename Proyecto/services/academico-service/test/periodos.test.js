// Qué hace este archivo: prueba crear, editar y borrar periodos: quién puede y qué datos se
// aceptan. No prende Mongo.
//
// Por qué lo creé: sin un periodo vigente no se pueden armar planes académicos, así que ahora
// también los crea el COORDINADOR.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';
import { PeriodosUseCases } from '../src/application/periodos-use-cases.js';

const datos = { nombre: ' Fall 2027 ', fechaInicio: '2027-08-01', fechaFin: '2027-12-15' };
const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;

function preparar() {
  const guardados = [];
  const eventos = [];
  const useCases = new AcademicUseCases({
    repositories: {
      periodos: {
        async crearSinRepetir(periodo) {
          if (guardados.includes(periodo.nombre)) return null;
          guardados.push(periodo.nombre);
          return { id: 'p-1', ...periodo };
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return { useCases, guardados, eventos };
}

test('ADMIN y COORDINADOR crean periodos, sin repetir el nombre', async () => {
  for (const actor of [{ id: 'a', rol: 'ADMIN' }, { id: 'c', rol: 'COORDINADOR', permisos: ['ACADEMICO'] }]) {
    const { useCases, guardados, eventos } = preparar();

    assert.equal((await useCases.crearPeriodo(actor, datos)).nombre, 'Fall 2027');
    await assert.rejects(() => useCases.crearPeriodo(actor, datos), conCodigo('CONFLICT'));
    assert.deepEqual(guardados, ['Fall 2027']);
    assert.deepEqual(eventos.map((e) => [e.event, e.payload.usuario_id]), [['PERIODO_CREADO', actor.id]]);
  }
});

test('los demás roles no pueden, y los datos se validan', async () => {
  const { useCases, guardados } = preparar();

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    await assert.rejects(() => useCases.crearPeriodo({ id: 'x', rol }, datos), conCodigo('FORBIDDEN'), rol);
  }
  await assert.rejects(() => useCases.crearPeriodo(null, datos), conCodigo('UNAUTHENTICATED'));

  for (const malo of [{ nombre: ' ' }, { nombre: 'a'.repeat(61) }, { fechaFin: '2027-07-31' }, { fechaInicio: 'hola' }]) {
    await assert.rejects(() => useCases.crearPeriodo({ id: 'a', rol: 'ADMIN' }, { ...datos, ...malo }), conCodigo('BAD_USER_INPUT'));
  }
  assert.equal(guardados.length, 0);
});

// ---------------- Editar y borrar ----------------

const admin = { id: 'a', rol: 'ADMIN' };

// Un periodo ya guardado. uso es lo que lo está usando, si hay algo.
function conPeriodo({ uso = null, examenesFuera = false, repetido = false } = {}) {
  const guardados = new Map([['p-1', {
    id: 'p-1', nombre: '2027-1', fechaInicio: new Date('2027-01-15'), fechaFin: new Date('2027-05-30')
  }]]);
  const eventos = [];
  const periodos = {
    findById: async (id) => guardados.get(id) ?? null,
    tieneExamenesFuera: async () => examenesFuera,
    queLoUsa: async () => uso,
    eliminar: async (id) => { guardados.delete(id); },
    async actualizarSinRepetir(id, cambios) {
      if (repetido) return null;
      guardados.set(id, { id, ...cambios });
      return guardados.get(id);
    }
  };
  const casos = new PeriodosUseCases({
    repositories: { periodos },
    enFila: (tarea) => tarea(),
    auditar: async (evento, actor, operacion, metadata) => eventos.push({ evento, actor: actor.id, metadata })
  });
  return { casos, guardados, eventos };
}

test('editar cambia el nombre y las fechas, y la auditoría dice cómo estaba antes', async () => {
  for (const actor of [admin, { id: 'c', rol: 'COORDINADOR', permisos: ['ACADEMICO'] }]) {
    const { casos, guardados, eventos } = conPeriodo();

    assert.equal((await casos.actualizar(actor, 'p-1', datos)).nombre, 'Fall 2027');
    assert.equal(guardados.get('p-1').fechaFin.toISOString().slice(0, 10), '2027-12-15');
    assert.deepEqual(eventos, [{
      evento: 'PERIODO_ACTUALIZADO',
      actor: actor.id,
      metadata: {
        periodo_id: 'p-1',
        antes: { nombre: '2027-1', inicio: '2027-01-15', fin: '2027-05-30' },
        despues: { nombre: 'Fall 2027', inicio: '2027-08-01', fin: '2027-12-15' }
      }
    }]);
  }
});

test('no se edita con datos malos, con un nombre repetido o dejando exámenes afuera', async () => {
  for (const malo of [{ nombre: ' ' }, { fechaFin: '2027-07-31' }, { fechaInicio: 'hola' }]) {
    await assert.rejects(conPeriodo().casos.actualizar(admin, 'p-1', { ...datos, ...malo }), conCodigo('BAD_USER_INPUT'));
  }

  for (const caso of [{ repetido: true }, { examenesFuera: true }]) {
    const { casos, guardados, eventos } = conPeriodo(caso);
    await assert.rejects(casos.actualizar(admin, 'p-1', datos), conCodigo('CONFLICT'));
    assert.equal(guardados.get('p-1').nombre, '2027-1');
    assert.equal(eventos.length, 0);
  }
});

test('un periodo que nadie usa se borra', async () => {
  const { casos, guardados, eventos } = conPeriodo();

  assert.equal(await casos.eliminar(admin, 'p-1'), 'p-1');
  assert.equal(guardados.size, 0);
  assert.deepEqual(eventos.map(({ evento, metadata }) => [evento, metadata.nombre]), [['PERIODO_ELIMINADO', '2027-1']]);
});

test('uno que está en uso no se borra, y el mensaje dice por qué', async () => {
  const { casos, guardados, eventos } = conPeriodo({ uso: 'academic plans' });

  await assert.rejects(casos.eliminar(admin, 'p-1'), (error) =>
    error.extensions.code === 'CONFLICT' && /it has academic plans/.test(error.message));
  assert.equal(guardados.size + eventos.length, 1);
});

test('editar o borrar uno que no existe: NOT_FOUND', async () => {
  const { casos } = conPeriodo();
  await assert.rejects(casos.actualizar(admin, 'otro', datos), conCodigo('NOT_FOUND'));
  await assert.rejects(casos.eliminar(admin, 'otro'), conCodigo('NOT_FOUND'));
});

test('editar y borrar solo lo hacen el ADMIN y el COORDINADOR con permiso', async () => {
  const { casos, guardados } = conPeriodo();
  const sinPermiso = [
    ...['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE'].map((rol) => ({ id: 'x', rol })),
    { id: 'c', rol: 'COORDINADOR', permisos: ['DEPORTES'] }
  ];

  for (const actor of sinPermiso) {
    await assert.rejects(casos.actualizar(actor, 'p-1', datos), conCodigo('FORBIDDEN'));
    await assert.rejects(casos.eliminar(actor, 'p-1'), conCodigo('FORBIDDEN'));
  }
  await assert.rejects(casos.eliminar(null, 'p-1'), conCodigo('UNAUTHENTICATED'));
  assert.equal(guardados.get('p-1').nombre, '2027-1');
});
