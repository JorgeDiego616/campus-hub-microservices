import test from 'node:test';
import assert from 'node:assert/strict';
import { AcademicUseCases } from '../src/application/academic-use-cases.js';

function setup() {
  const asignacion = { id: 'grupo', profesorId: 'docente' };
  const inscripcion = { id: 'inscripcion', alumnoId: 'alumno', asignacionMateriaId: 'grupo' };
  const rows = [];
  const repositories = {
    asignaciones: { requireById: async () => asignacion },
    inscripciones: { requireById: async () => inscripcion, findByAssignment: async () => [inscripcion] },
    sesionesClase: { findByAssignment: async () => [], findOrCreate: async (_id, fecha) => ({ id: fecha }) },
    asistenciasClase: { findByEnrollment: async () => rows, upsert: async (sesionId, inscripcionId, estado) => { const row = { id: 'a', sesionId, inscripcionId, estado }; rows.splice(0, rows.length, row); return row; } }
  };
  return { cases: new AcademicUseCases({ repositories, eventPublisher: { publish: async () => {} } }), rows };
}

test('profesor dueño registra y corrige asistencia por sesión fechada', async () => {
  const { cases, rows } = setup();
  const actor = { id: 'docente', rol: 'PROFESOR' };
  const input = { asignacionMateriaId: 'grupo', inscripcionId: 'inscripcion', fecha: '2026-12-08', estado: 'PRESENTE' };
  assert.equal((await cases.registrarAsistenciaClase(actor, input)).sesionId, '2026-12-08');
  await cases.registrarAsistenciaClase(actor, { ...input, estado: 'AUSENTE' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].estado, 'AUSENTE');
  assert.equal((await cases.inscripcionesDeAsignacion(actor, 'grupo')).length, 1);
  await assert.rejects(cases.registrarAsistenciaClase(actor, { ...input, fecha: '2026-02-30' }));
  await assert.rejects(cases.registrarAsistenciaClase(actor, { ...input, asignacionMateriaId: 'otro' }));
});

test('rechaza profesor ajeno y protege asistencia propia', async () => {
  const { cases } = setup();
  await assert.rejects(cases.inscripcionesDeAsignacion({ id: 'otro', rol: 'PROFESOR' }, 'grupo'), { extensions: { code: 'FORBIDDEN', http: { status: 403 } } });
  await assert.rejects(cases.asistenciasDeInscripcion({ id: 'otro', rol: 'ESTUDIANTE' }, 'inscripcion'));
  assert.deepEqual(await cases.asistenciasDeInscripcion({ id: 'alumno', rol: 'ESTUDIANTE' }, 'inscripcion'), []);
  await assert.rejects(cases.registrarAsistenciaClase({ id: 'alumno', rol: 'ESTUDIANTE' }, { inscripcionId: 'inscripcion' }));
});

test('solo ADMIN puede registrar la calificación histórica por inscripción', async () => {
  const { cases } = setup();
  cases.repositories.calificaciones = { create: async (value) => ({ id: 'nota', ...value }) };
  assert.equal((await cases.registrarCalificacion({ id: 'admin', rol: 'ADMIN' }, { inscripcionId: 'inscripcion', valor: 9 })).valor, 9);
  await assert.rejects(cases.registrarCalificacion({ id: 'docente', rol: 'PROFESOR' }, { inscripcionId: 'inscripcion', valor: 9 }));
  await assert.rejects(cases.registrarCalificacion({ id: 'otro', rol: 'PROFESOR' }, { inscripcionId: 'inscripcion', valor: 9 }));
  await assert.rejects(cases.registrarCalificacion({ id: 'alumno', rol: 'ESTUDIANTE' }, { inscripcionId: 'inscripcion', valor: 9 }));
});

test('solo ADMIN cambia docente y verifica que el profesor exista', async () => {
  const { cases } = setup();
  let change;
  cases.buscarProfesor = async (id) => id === 'nuevo' ? { id, nombre: 'Docente' } : null;
  cases.repositories.horarios = { findByAsignaciones: async () => [] };
  cases.repositories.asignaciones.update = async (id, value) => { change = { id, value }; };
  await assert.rejects(cases.cambiarProfesorAsignacion({ id: 'docente', rol: 'PROFESOR' }, 'grupo', 'nuevo'));
  await assert.rejects(cases.cambiarProfesorAsignacion({ id: 'admin', rol: 'ADMIN' }, 'grupo', 'inexistente'));
  await cases.cambiarProfesorAsignacion({ id: 'admin', rol: 'ADMIN' }, 'grupo', 'nuevo');
  assert.equal(change.value.profesorId, 'nuevo');
});
