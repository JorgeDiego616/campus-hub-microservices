import test from 'node:test';
import assert from 'node:assert/strict';
import { AcademicUseCases } from '../src/application/academic-use-cases.js';

test('ADMIN guarda calificación general y el alumno solo consulta su perfil', async () => {
  let saved = null;
  const repositories = { carreras: { requireById: async () => ({}) }, perfiles: { upsertByUser: async (p) => (saved = { ...saved, ...p }), findByUser: async (id) => saved?.usuarioId === id ? saved : null } };
  const cases = new AcademicUseCases({ repositories, eventPublisher: { publish: async () => {} } });
  const input = { usuarioId: 'alumno', carreraId: 'carrera', semestre: 2, creditosAcumulados: 4, calificacionGeneral: 8.5 };
  await cases.crearPerfil({ id: 'admin', rol: 'ADMIN' }, input);
  assert.equal((await cases.perfilAcademico({ id: 'alumno', rol: 'ESTUDIANTE' }, 'alumno')).calificacionGeneral, 8.5);
  await assert.rejects(cases.perfilAcademico({ id: 'otro', rol: 'ESTUDIANTE' }, 'alumno'));
  await assert.rejects(cases.crearPerfil({ id: 'docente', rol: 'PROFESOR' }, input));
  await assert.rejects(cases.crearPerfil({ id: 'admin', rol: 'ADMIN' }, { ...input, calificacionGeneral: 11 }));
  await cases.crearPerfil({ id: 'admin', rol: 'ADMIN' }, { usuarioId: 'alumno', carreraId: 'carrera', semestre: 3, creditosAcumulados: 4 });
  assert.equal(saved.calificacionGeneral, 8.5);
});
