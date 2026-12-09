import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, validate } from 'graphql';
import { buildSubgraphSchema } from '@apollo/subgraph';
import { GRAPHQL_ACCESS } from '../../seguridad-service/src/infrastructure/neo4j-routes.js';

test('edición de catálogos es compatible con Federation y RBAC ADMIN en ambos catálogos', () => {
  const schema = buildSubgraphSchema([{ typeDefs: parse(readFileSync(new URL('../src/schema.graphql', import.meta.url), 'utf8')) }]);
  const cql = readFileSync(new URL('../../../../init-rbac.cql', import.meta.url), 'utf8');
  const routes = readFileSync(new URL('../../seguridad-service/src/infrastructure/neo4j-routes.js', import.meta.url), 'utf8');
  for (const [entity, fields] of [['Carrera', 'id nombre'], ['Materia', 'id nombre creditos']]) {
    const operation = `actualizar${entity}`;
    assert.deepEqual(validate(schema, parse(`mutation($id: ID!, $input: ${entity}Input!) { ${operation}(id: $id, input: $input) { ${fields} } }`)), []);
    assert.ok(routes.includes(`path: 'gql:${operation}', title: 'Editar ${entity === 'Carrera' ? 'carrera' : 'materia'}', public: false`));
    assert.deepEqual(GRAPHQL_ACCESS.filter((item) => item.path === `gql:${operation}`).map((item) => item.role), ['ADMIN']);
    assert.ok(cql.includes(`{role: 'ADMIN', path: 'gql:${operation}'}`));
  }
});
