// Qué hace este archivo: prueba que un coordinador solo maneje deportes si tiene permiso.
//
// Por qué lo creé: el Gateway revisa las mutaciones, pero la lista de inscritos es una
// consulta y solo la protege este servicio.
import test from 'node:test';
import assert from 'node:assert/strict';

import { assertCanEditCapacity, assertCanManageTeams, assertCanSeeEnrolled } from '../src/domain/authorization.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';

const equipo = { id: 'eq-1', entrenadorId: 'coach-1' };
const REGLAS = [assertCanManageTeams, assertCanEditCapacity, assertCanSeeEnrolled];
const sinPermiso = (error) => error.extensions?.code === 'FORBIDDEN' && /manage sports/.test(error.message);

test('un coordinador sin el permiso de deportes no pasa ninguna regla', () => {
  for (const permisos of [undefined, [], ['ACADEMICO']]) {
    for (const regla of REGLAS) {
      assert.throws(() => regla({ id: 'c', rol: 'COORDINADOR', permisos }, equipo), sinPermiso);
    }
  }
});

test('con el permiso de deportes pasa todas, y el ADMIN no lo necesita', () => {
  for (const actor of [
    { id: 'c', rol: 'COORDINADOR', permisos: ['DEPORTES'] },
    { id: 'c', rol: 'COORDINADOR', permisos: ['ACADEMICO', 'DEPORTES'] },
    { id: 'a', rol: 'ADMIN' }
  ]) {
    for (const regla of REGLAS) assert.doesNotThrow(() => regla(actor, equipo));
  }
});

test('el permiso no le sirve a quien no es coordinador', () => {
  assert.throws(() => assertCanManageTeams({ id: 'x', rol: 'PROFESOR', permisos: ['DEPORTES'] }));
});

test('a seguridad solo le pregunto por los coordinadores, con su token', async () => {
  const enviados = [];
  const { conPermisos } = createSeguridadClient({
    url: 'http://seguridad/',
    async peticion(_, opciones) {
      enviados.push(opciones.headers.authorization);
      return { async json() { return { data: { misPermisos: ['DEPORTES'] } }; } };
    }
  });

  for (const actor of [null, { id: 'a', rol: 'ADMIN' }, { id: 'e', rol: 'ESTUDIANTE' }]) {
    assert.equal(await conPermisos(actor, 'Bearer abc'), actor);
  }
  assert.equal(enviados.length, 0);

  const coordinador = { id: 'c', rol: 'COORDINADOR', jti: 's1' };
  assert.deepEqual(await conPermisos(coordinador, 'Bearer abc'), { ...coordinador, permisos: ['DEPORTES'] });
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
