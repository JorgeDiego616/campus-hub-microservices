// Qué hace este archivo: prueba las reglas de cambiar el rol, sin prender las bases.
//
// Por qué lo creé: un error aquí dejaría a alguien con un rol que ya le quitaron.
import test from 'node:test';
import assert from 'node:assert/strict';

import { assertNoEsElMismo } from '../src/domain/authorization.js';
import { cerrarSesionesDe } from '../src/infrastructure/sesiones-redis.js';

test('un ADMIN no se puede cambiar el rol a sí mismo', () => {
  const admin = { id: 'a1', rol: 'ADMIN' };
  assert.throws(() => assertNoEsElMismo(admin, 'a1'), (error) => error.extensions?.code === 'FORBIDDEN');
  assert.doesNotThrow(() => assertNoEsElMismo(admin, 'a2'));
});

test('al cambiar el rol se cierran todas sus sesiones y ninguna de los demás', async () => {
  const sesiones = new Map([
    ['session:1', JSON.stringify({ userId: 'u1', rol: 'ADMIN' })],
    ['session:2', JSON.stringify({ userId: 'u2', rol: 'ADMIN' })],
    ['session:3', JSON.stringify({ userId: 'u1', rol: 'ADMIN' })]
  ]);
  const redis = {
    async *scanIterator() {
      // session:9 venció entre que se encontró y se leyó.
      yield ['session:1', 'session:9'];
      yield ['session:2', 'session:3'];
    },
    get: async (clave) => sesiones.get(clave) ?? null,
    del: async (clave) => sesiones.delete(clave)
  };

  assert.equal(await cerrarSesionesDe(redis, 'u1'), 2);
  assert.deepEqual([...sesiones.keys()], ['session:2']);
});
