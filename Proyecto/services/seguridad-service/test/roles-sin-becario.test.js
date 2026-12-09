// Qué hace este archivo: revisa que el rol BECARIO ya no aparezca en los roles que
// se siembran ni en los permisos de GraphQL que usa el Gateway.
//
// Por qué lo creé: BECARIO se había quitado solo a medias (seguía con permisos de
// eventos en Neo4j aunque el rol ya no se creaba). Las becas ahora son de
// COORDINADOR, así que con esto me aseguro de que no se cuele otra vez.
import test from 'node:test';
import assert from 'node:assert/strict';

import { ROLES_POR_DEFECTO } from '../src/domain/entities.js';
import { GRAPHQL_ACCESS } from '../src/infrastructure/neo4j-routes.js';

test('BECARIO no está en los roles que se crean al arrancar', () => {
  assert.ok(!ROLES_POR_DEFECTO.includes('BECARIO'));
});

test('ningún permiso de GraphQL se le da a BECARIO', () => {
  assert.deepEqual(GRAPHQL_ACCESS.filter(({ role }) => role === 'BECARIO'), []);
});

test('las becas las maneja COORDINADOR (ADMIN lo hereda)', () => {
  for (const path of ['gql:registrarHorasBecarias', 'gql:asignarBeneficiarioBeca']) {
    assert.ok(GRAPHQL_ACCESS.some((acceso) => acceso.role === 'COORDINADOR' && acceso.path === path), path);
  }
});
