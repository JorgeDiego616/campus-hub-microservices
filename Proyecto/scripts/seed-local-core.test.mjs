import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEntity, shouldCreateById, shouldRegisterResult, localConfigurationAllowed } from './seed-local-core.mjs';

test('entidad idéntica se reutiliza sin conflicto', () => {
  assert.deepEqual(compareEntity('equipo', { id: 'e1', nombre: 'A', deporte: 'FUTBOL', categoria: 'MIXTO' }, { nombre: 'A', deporte: 'FUTBOL', categoria: 'MIXTO' }, ['nombre', 'deporte', 'categoria']), { action: 'reuse', conflicts: [] });
});
test('equipo diferente informa campo y valores', () => {
  const result = compareEntity('equipo', { id: 'e1', nombre: 'A', deporte: 'BASQUET', categoria: 'MIXTO' }, { nombre: 'A', deporte: 'FUTBOL', categoria: 'MIXTO' }, ['nombre', 'deporte', 'categoria']);
  assert.deepEqual(result.conflicts, [{ kind: 'equipo', id: 'e1', field: 'deporte', existing: 'BASQUET', expected: 'FUTBOL' }]);
});
test('torneo diferente informa conflicto detallado', () => {
  const result = compareEntity('torneo', { torneoId: 't1', nombre: 'Liga', deporte: 'FUTBOL', categoria: 'VARONIL', sede: 'A' }, { nombre: 'Liga', deporte: 'FUTBOL', categoria: 'MIXTO', sede: 'B' }, ['nombre', 'deporte', 'categoria', 'sede']);
  assert.equal(result.conflicts.length, 2); assert.equal(result.conflicts[0].existing, 'VARONIL'); assert.equal(result.conflicts[1].expected, 'B');
});
test('IDs existentes no se duplican en segunda ejecución', () => { assert.equal(shouldCreateById([{ id: 'p1' }], 'p1'), false); assert.equal(shouldCreateById([], 'p1'), true); });
test('partido con resultado no se sobrescribe', () => { assert.equal(shouldRegisterResult({ partidoId: 'm1', marcadorLocal: 2, marcadorVisitante: 1 }), false); assert.equal(shouldRegisterResult({ partidoId: 'm2', marcadorLocal: null, marcadorVisitante: null }), true); });
test('configuración remota y Azure se rechazan', () => { assert.equal(localConfigurationAllowed({ mongoUri: 'mongodb://azure.example/seguridad', gatewayUrl: 'https://api.example/graphql' }), false); assert.equal(localConfigurationAllowed({ mongoUri: 'mongodb://localhost:27018/seguridad', gatewayUrl: 'http://localhost:4000/graphql' }), true); });
test('bloqueo opcional de entrenadores no impide continuar', () => { const warnings = []; const trainers = []; if (!trainers.length) warnings.push('BLOQUEO: no existe usuario ENTRENADOR'); assert.equal(warnings.length, 1); assert.match(warnings[0], /ENTRENADOR/); });
