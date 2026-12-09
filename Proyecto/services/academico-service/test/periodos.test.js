// Qué hace este archivo: prueba la creación de periodos: quién puede y qué datos se aceptan.
// No prende Mongo.
//
// Por qué lo creé: sin un periodo vigente no se pueden armar planes académicos, así que ahora
// también los crea el COORDINADOR.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';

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
