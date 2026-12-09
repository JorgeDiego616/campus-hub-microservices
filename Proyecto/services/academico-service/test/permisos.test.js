// Qué hace este archivo: prueba que un coordinador solo maneje lo académico si tiene permiso.
//
// Por qué lo creé: es la segunda capa; si alguien se salta el Gateway, esto lo detiene.
import test from 'node:test';
import assert from 'node:assert/strict';

import * as reglas from '../src/domain/authorization.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';

const REGLAS = [
  reglas.assertCanManageCareers,
  reglas.assertCanManageSubjects,
  reglas.assertCanManagePeriods,
  reglas.assertCanManagePlans,
  reglas.assertCanAssignCareer
];
const sinPermiso = (error) => error.extensions?.code === 'FORBIDDEN' && /manage academics/.test(error.message);

test('un coordinador sin el permiso académico no pasa ninguna regla', () => {
  for (const permisos of [undefined, [], ['DEPORTES']]) {
    for (const regla of REGLAS) assert.throws(() => regla({ id: 'c', rol: 'COORDINADOR', permisos }), sinPermiso);
  }
});

test('con el permiso académico pasa todas, y el ADMIN no lo necesita', () => {
  for (const actor of [
    { id: 'c', rol: 'COORDINADOR', permisos: ['ACADEMICO'] },
    { id: 'c', rol: 'COORDINADOR', permisos: ['DEPORTES', 'ACADEMICO'] },
    { id: 'a', rol: 'ADMIN' }
  ]) {
    for (const regla of REGLAS) assert.doesNotThrow(() => regla(actor));
  }
});

test('el permiso no le sirve a quien no es coordinador', () => {
  for (const regla of REGLAS) {
    assert.throws(() => regla({ id: 'x', rol: 'PROFESOR', permisos: ['ACADEMICO'] }), /Only an ADMIN or COORDINADOR/);
  }
});

test('a seguridad solo le pregunto por los coordinadores, con su token', async () => {
  const enviados = [];
  const { conPermisos } = createSeguridadClient({
    url: 'http://seguridad/',
    async peticion(_, opciones) {
      enviados.push(opciones.headers.authorization);
      return { async json() { return { data: { misPermisos: ['ACADEMICO'] } }; } };
    }
  });

  for (const actor of [null, { id: 'a', rol: 'ADMIN' }, { id: 'e', rol: 'ESTUDIANTE' }]) {
    assert.equal(await conPermisos(actor, 'Bearer abc'), actor);
  }
  assert.equal(enviados.length, 0);

  const coordinador = { id: 'c', rol: 'COORDINADOR', jti: 's1' };
  assert.deepEqual(await conPermisos(coordinador, 'Bearer abc'), { ...coordinador, permisos: ['ACADEMICO'] });
  assert.deepEqual(enviados, ['Bearer abc']);
});

test('si seguridad no contesta, el coordinador no pasa', async () => {
  const { conPermisos } = createSeguridadClient({
    url: 'http://seguridad/',
    peticion: async () => { throw new Error('ECONNREFUSED'); }
  });

  await assert.rejects(
    conPermisos({ id: 'c', rol: 'COORDINADOR' }, 'Bearer abc'),
    (error) => error.extensions?.code === 'SERVICE_UNAVAILABLE'
  );
});
