import test from 'node:test';
import assert from 'node:assert/strict';
import { AcademicUseCases } from '../src/application/academic-use-cases.js';
const admin = { id: 'admin', rol: 'ADMIN' };
for (const [kind, input] of [['carreras', { nombre: 'Ingeniería' }], ['materias', { nombre: 'Matemáticas', creditos: 5 }]]) {
  function fixture(save = async (id, data) => ({ id, ...data })) {
    const calls = [];
    const useCases = new AcademicUseCases({ repositories: { [kind]: { requireById: async (id) => { calls.push(id); return { id }; }, actualizarSinRepetir: save }, asignaciones: { findAll: async () => [] } }, eventPublisher: { publish: async () => {} } });
    return { useCases, calls };
  }
  test(`${kind}: ADMIN edita conservando identidad`, async () => {
    const { useCases } = fixture();
    assert.deepEqual(await useCases.actualizarCatalogo(admin, kind, 'id', input), { id: 'id', ...input });
  });
  test(`${kind}: rechaza roles antes de acceder al repositorio`, async () => {
    const { useCases, calls } = fixture();
    for (const rol of ['ESTUDIANTE', 'PROFESOR', 'COORDINADOR', 'BECARIO', 'ENTRENADOR']) await assert.rejects(useCases.actualizarCatalogo({ id: 'u', rol }, kind, 'id', input), (e) => e.extensions.code === 'FORBIDDEN');
    assert.equal(calls.length, 0);
  });
  test(`${kind}: valida datos, duplicados y errores de persistencia`, async () => {
    await assert.rejects(fixture().useCases.actualizarCatalogo(admin, kind, 'id', { ...input, nombre: '' }), (e) => e.extensions.code === 'BAD_USER_INPUT');
    await assert.rejects(fixture(async () => null).useCases.actualizarCatalogo(admin, kind, 'id', input), (e) => e.extensions.code === 'CONFLICT');
    await assert.rejects(fixture(async () => { throw new Error('Persistencia no disponible'); }).useCases.actualizarCatalogo(admin, kind, 'id', input), /Persistencia/);
  });
}
