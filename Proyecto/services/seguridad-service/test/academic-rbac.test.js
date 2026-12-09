import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GRAPHQL_OPERATIONS, GRAPHQL_ACCESS, PERMISSION_ACCESS } from '../src/infrastructure/neo4j-routes.js';

const cql = readFileSync(new URL('../../../../init-rbac.cql', import.meta.url), 'utf8');
const schema = readFileSync(new URL('../../academico-service/src/schema.graphql', import.meta.url), 'utf8');
const administrative = ['crearCarrera', 'actualizarCarrera', 'crearMateria', 'actualizarMateria', 'crearPeriodo', 'actualizarPeriodo', 'eliminarPeriodo', 'crearPlanAcademico', 'actualizarPlanAcademico', 'eliminarPlanAcademico', 'agregarMateriaAPlan', 'actualizarMateriaDePlan', 'quitarMateriaDePlan', 'actualizarLimiteMaterias', 'asignarCarrera', 'guardarPerfilAcademico', 'crearAsignacionMateria', 'cambiarProfesorAsignacion', 'crearSesionHorario', 'actualizarSesionHorario', 'eliminarSesionHorario'];

test('todas las mutaciones académicas tienen rutas privadas en ambos catálogos', () => {
  const mutations = schema.match(/type Mutation\s*\{([\s\S]*?)\n\}/)[1];
  const names = [...mutations.matchAll(/^\s+(\w+)\(/gm)].map((match) => match[1]);
  for (const name of names) {
    const path = `gql:${name}`;
    const routes = GRAPHQL_OPERATIONS.filter((route) => route.path === path);
    assert.equal(routes.length, 1, path);
    assert.equal(routes[0].public, false, path);
    assert.match(cql, new RegExp(`path: '${path}', title: '[^']*', public: false`));
  }
});

test('ADMIN tiene todas las operaciones administrativas; CQL y JavaScript coinciden', () => {
  for (const name of administrative) {
    const path = `gql:${name}`;
    const direct = GRAPHQL_ACCESS.some((access) => access.role === 'ADMIN' && access.path === path);
    const permission = PERMISSION_ACCESS.ACADEMICO.includes(path);
    assert.ok(direct || permission, path);
    if (direct) assert.ok(cql.includes(`{role: 'ADMIN', path: '${path}'}`), path);
    if (permission) assert.ok(cql.includes(`{permiso: 'ACADEMICO', path: '${path}'}`), path);
  }
  for (const name of ['actualizarCarrera', 'actualizarMateria']) {
    const path = `gql:${name}`;
    assert.deepEqual(GRAPHQL_ACCESS.filter((access) => access.path === path).map((access) => access.role), ['ADMIN']);
    assert.ok(!Object.values(PERMISSION_ACCESS).some((paths) => paths.includes(path)));
  }
});
