// Qué hace este archivo: prueba los permisos de los coordinadores sin prender las bases.
//
// Por qué lo creé: si esto falla, alguien podría manejar deportes o académico sin permiso.
import test from 'node:test';
import assert from 'node:assert/strict';

import { permisosDe } from '../src/domain/permisos.js';
import { UsuarioModel } from '../src/infrastructure/mongoose-models.js';
import { upsertUserGraph } from '../src/infrastructure/neo4j-users.js';

test('un coordinador tiene solo los permisos que le dieron', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['ACADEMICO'] }), ['ACADEMICO']);
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['ACADEMICO', 'DEPORTES'] }), ['DEPORTES', 'ACADEMICO']);
});

test('un coordinador que no tiene el campo empieza sin permisos', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR' }), []);
  assert.deepEqual([...new UsuarioModel({ rol: 'COORDINADOR' }).permisos], []);
});

test('los permisos no cuentan si no es coordinador', () => {
  for (const rol of ['ADMIN', 'PROFESOR', 'ENTRENADOR', 'BECARIO', 'ESTUDIANTE']) {
    assert.deepEqual(permisosDe({ rol, permisos: ['DEPORTES', 'ACADEMICO'] }), []);
  }
});

test('un permiso inventado no cuenta ni se puede guardar', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['TODO'] }), []);

  const error = new UsuarioModel({ rol: 'COORDINADOR', permisos: ['TODO'] }).validateSync();
  assert.ok(error.errors['permisos.0']);
});

test('en Neo4j primero se quitan los permisos viejos y luego se ponen los nuevos', async () => {
  const consultas = [];
  const tx = { run: async (cypher, params) => consultas.push({ cypher, params }) };
  const driver = { session: () => ({ executeWrite: (accion) => accion(tx), close: async () => {} }) };

  await upsertUserGraph(driver, { _id: 'u1', rol: 'COORDINADOR', permisos: ['DEPORTES'] });

  const [quitar, poner] = consultas.filter(({ cypher }) => cypher.includes('HAS_PERMISSION'));
  assert.match(quitar.cypher, /DELETE/);
  assert.match(poner.cypher, /MERGE/);
  assert.deepEqual(poner.params, { id: 'u1', permisos: ['DEPORTES'] });
});
