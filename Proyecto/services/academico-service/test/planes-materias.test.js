// Qué hace este archivo: prueba agregar, editar y quitar las materias de un plan académico, y
// que por las operaciones viejas de horarios no se puedan brincar sus reglas.
//
// Por qué lo creé: aquí es donde se guardan los horarios, así que reviso que nada quede a
// medias y que los cruces y el límite se revisen contra todo el periodo.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';
import { PlanesUseCases } from '../src/application/planes-use-cases.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR' };
const conCodigo = (codigo, texto = /./) => (error) => error.extensions?.code === codigo && texto.test(error.message);
const bloque = (diaSemana, horaInicio, horaFin, aula = null) => ({ diaSemana, horaInicio, horaFin, aula });

const datos = (cambios = {}) => ({
  materiaId: 'm-1', profesorId: 'prof-1', carreraIds: ['soft'], bloques: [bloque(1, '08:00', '10:00', 'A-101')], ...cambios
});

// Una base de datos inventada que sí guarda, para ver cómo queda después de cada cambio.
function preparar() {
  let contador = 0;
  const base = {
    planes: [
      { id: 'plan-1', nombre: 'Uno', periodoId: 'p-1', carreraIds: ['soft', 'civil'] },
      { id: 'plan-2', nombre: 'Dos', periodoId: 'p-1', carreraIds: ['soft'] },
      { id: 'plan-0', nombre: 'Pasado', periodoId: 'p-0', carreraIds: ['soft'] }
    ],
    asignaciones: [], horarios: [], inscritos: {}, examenes: {}, fallar: null
  };
  const periodos = [{ id: 'p-1', fechaFin: '2027-12-31' }, { id: 'p-0', fechaFin: '2020-12-31' }];
  const carreras = [{ id: 'soft', nombre: 'Software' }, { id: 'civil', nombre: 'Civil' }];
  const materias = Array.from({ length: 9 }, (_, i) => ({ id: `m-${i + 1}`, nombre: `Subject ${i + 1}` }));
  const profesores = [{ id: 'prof-1', nombre: 'Luis García' }, { id: 'prof-2', nombre: 'Ana Ruiz' }];
  const eventos = [];
  const invalidadas = [];
  const porIds = (lista) => async (ids) => lista.filter(({ id }) => ids.includes(id));
  const porId = (lista) => async (id) => lista.find((item) => item.id === id) ?? null;

  const repositories = {
    planes: { findById: porId(base.planes) },
    periodos: { findById: porId(periodos), findByIds: porIds(periodos) },
    carreras: { findByIds: porIds(carreras) },
    materias: { findById: porId(materias), findByIds: porIds(materias) },
    ajustes: { async leerLimite() { return null; } },
    inscripciones: { async findAlumnoIdsByAsignacion(id) { return base.inscritos[id] ?? []; } },
    examenes: { async findByAsignacion(id) { return base.examenes[id] ?? []; } },
    asignaciones: {
      async findAll(periodoId) { return base.asignaciones.filter((a) => a.periodoId === periodoId); },
      async findByPlanes(ids) { return base.asignaciones.filter((a) => ids.includes(a.planId)); },
      async findById(id) { return base.asignaciones.find((a) => a.id === id) ?? null; },
      async requireById(id) { return base.asignaciones.find((a) => a.id === id); },
      async create(data) { base.asignaciones.push({ id: `a-${++contador}`, ...data }); return base.asignaciones.at(-1); },
      async update(id, data) {
        if (base.fallar === 'update') throw new Error('se cayó Mongo');
        Object.assign(base.asignaciones.find((a) => a.id === id), data);
      },
      async delete(id) { base.asignaciones = base.asignaciones.filter((a) => a.id !== id); }
    },
    horarios: {
      async findByAsignaciones(ids) { return base.horarios.filter((h) => ids.includes(h.asignacionMateriaId)); },
      async requireById(id) { return base.horarios.find((h) => h.id === id); },
      async createMany(lista) {
        if (base.fallar === 'createMany') throw new Error('se cayó Mongo');
        const nuevos = lista.map((h) => ({ id: `h-${++contador}`, ...h }));
        base.horarios.push(...nuevos);
        return nuevos;
      },
      async deleteMany(ids) { base.horarios = base.horarios.filter((h) => !ids.includes(h.id)); }
    }
  };
  const eventPublisher = { async publish(event) { eventos.push(event); } };
  const useCases = new PlanesUseCases({
    repositories,
    eventPublisher,
    ahora: () => new Date('2027-09-01'),
    buscarProfesor: porId(profesores),
    invalidarHorarios: async ({ id }) => { invalidadas.push(id); }
  });
  const agregar = (cambios, planId = 'plan-1') => useCases.agregarMateria(coordinador, planId, datos(cambios), 'Bearer x');
  return { useCases, agregar, base, eventos, invalidadas, repositories, eventPublisher };
}

test('agregar una materia guarda su horario y regresa el plan completo', async () => {
  const { agregar, base, eventos } = preparar();
  const plan = await agregar({ carreraIds: ['soft', 'civil'], bloques: [bloque(1, '08:00', '10:00', 'A-101'), bloque(3, '08:00', '10:00')] });

  assert.equal(plan.materias.length, 1);
  const [materia] = plan.materias;
  assert.equal(materia.materia.nombre, 'Subject 1');
  assert.equal(materia.profesor, 'Luis García');
  assert.deepEqual(materia.carreras.map((c) => c.nombre), ['Software', 'Civil']);
  assert.deepEqual(materia.bloques.map((b) => [b.diaSemana, b.horaInicio, b.aula]), [[1, '08:00', 'A-101'], [3, '08:00', null]]);
  assert.equal(base.asignaciones[0].periodoId, 'p-1');
  assert.deepEqual(base.horarios[0].carreraIds, ['soft', 'civil']);
  assert.deepEqual(eventos, ['MATERIA_AGREGADA_A_PLAN']);
});

test('solo ADMIN y COORDINADOR cambian las materias', async () => {
  const { useCases, agregar, base } = preparar();
  await agregar();
  const id = base.asignaciones[0].id;
  const intentos = (actor) => [
    () => useCases.agregarMateria(actor, 'plan-1', datos({ materiaId: 'm-2' })),
    () => useCases.actualizarMateria(actor, id, datos()),
    () => useCases.quitarMateria(actor, id)
  ];

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    for (const intento of intentos({ id: 'x', rol })) await assert.rejects(intento, conCodigo('FORBIDDEN'), rol);
  }
  for (const intento of intentos(null)) await assert.rejects(intento, conCodigo('UNAUTHENTICATED'));
  assert.equal(base.asignaciones.length, 1);
  await useCases.quitarMateria({ id: 'a', rol: 'ADMIN' }, id);
  assert.equal(base.asignaciones.length, 0);
});

test('con datos que no existen o un periodo terminado no guarda nada', async () => {
  const { agregar, base } = preparar();

  await assert.rejects(() => agregar({}, 'x'), conCodigo('NOT_FOUND', /plan/));
  await assert.rejects(() => agregar({ materiaId: 'x' }), conCodigo('NOT_FOUND', /subject/));
  await assert.rejects(() => agregar({ profesorId: 'x' }), conCodigo('NOT_FOUND', /professor/));
  await assert.rejects(() => agregar({ carreraIds: ['civil'] }, 'plan-2'), conCodigo('BAD_USER_INPUT', /plan/));
  await assert.rejects(() => agregar({}, 'plan-0'), conCodigo('CONFLICT', /ended/));
  assert.deepEqual([base.asignaciones, base.horarios], [[], []]);
});

test('los cruces, los repetidos y el límite cuentan también los otros planes del periodo', async () => {
  const { agregar, base } = preparar();
  await agregar({}, 'plan-2');

  await assert.rejects(() => agregar(), conCodigo('CONFLICT', /Subject 1 is already/));
  await assert.rejects(() => agregar({ materiaId: 'm-2' }), conCodigo('CONFLICT', /careers.*Subject 1, Monday/));
  await assert.rejects(() => agregar({ materiaId: 'm-2', carreraIds: ['civil'] }), conCodigo('CONFLICT', /professor/));
  await assert.rejects(() => agregar({ materiaId: 'm-2', carreraIds: ['civil'], profesorId: 'prof-2' }), conCodigo('CONFLICT', /classroom/));

  for (let i = 2; i <= 6; i++) await agregar({ materiaId: `m-${i}`, bloques: [bloque(i, '08:00', '10:00')] });
  await assert.rejects(() => agregar({ materiaId: 'm-7', bloques: [bloque(7, '08:00', '10:00')] }), conCodigo('CONFLICT', /6 subjects/));
  assert.equal(base.asignaciones.length, 6);
});

test('también choca con las clases que ya existían fuera de los planes', async () => {
  const { agregar, base } = preparar();
  base.asignaciones.push({ id: 'vieja', materiaId: 'm-9', profesorId: 'prof-9', periodoId: 'p-1', planId: null, carreraIds: [] });
  base.horarios.push(
    { id: 'h-v1', asignacionMateriaId: 'vieja', ...bloque(1, '09:00', '11:00'), carreraIds: ['soft'] },
    { id: 'h-v2', asignacionMateriaId: 'vieja', ...bloque(2, '09:00', '11:00'), carreraIds: [] }
  );

  await assert.rejects(() => agregar(), conCodigo('CONFLICT', /Subject 9, Monday/));
  await agregar({ bloques: [bloque(2, '09:00', '11:00')] });
  assert.equal(base.asignaciones.length, 2);
});

test('si dos personas agregan a la misma hora al mismo tiempo, solo entra una', async () => {
  const { agregar, base } = preparar();
  const intentos = await Promise.allSettled([1, 2, 3, 4].map((i) => agregar({ materiaId: `m-${i}` })));

  assert.equal(intentos.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(base.horarios.length, 1);
});

test('al editar cambia el profesor, las carreras y el horario, pero no la materia', async () => {
  const { useCases, agregar, base, invalidadas } = preparar();
  const id = (await agregar()).materias[0].id;

  // Moverla una hora choca con su propio horario viejo, y eso sí se vale.
  const plan = await useCases.actualizarMateria(coordinador, id, datos({
    materiaId: 'm-5', profesorId: 'prof-2', carreraIds: ['civil'], bloques: [bloque(1, '09:00', '11:00')]
  }));
  const [materia] = plan.materias;
  assert.equal(materia.id, id);
  assert.equal(materia.materia.id, 'm-1');
  assert.equal(materia.profesor, 'Ana Ruiz');
  assert.deepEqual(materia.carreras.map((c) => c.id), ['civil']);
  assert.deepEqual(base.horarios.map((h) => h.horaInicio), ['09:00']);
  assert.deepEqual(invalidadas, [id]);

  await agregar({ materiaId: 'm-2', bloques: [bloque(2, '08:00', '10:00')] });
  await assert.rejects(
    () => useCases.actualizarMateria(coordinador, id, datos({ bloques: [bloque(2, '09:00', '11:00')] })), conCodigo('CONFLICT')
  );
  await assert.rejects(() => useCases.actualizarMateria(coordinador, 'x', datos()), conCodigo('NOT_FOUND'));
  assert.equal(base.horarios.length, 2);
});

test('con el límite lleno todavía se puede editar', async () => {
  const { useCases, agregar, base } = preparar();
  for (let i = 1; i <= 6; i++) await agregar({ materiaId: `m-${i}`, bloques: [bloque(i, '08:00', '10:00')] });

  await useCases.actualizarMateria(coordinador, base.asignaciones[0].id, datos({ bloques: [bloque(7, '08:00', '10:00')] }));
  assert.equal(base.horarios.length, 6);
});

test('si Mongo falla a la mitad, no queda nada a medias', async () => {
  const { useCases, agregar, base } = preparar();

  base.fallar = 'createMany';
  await assert.rejects(() => agregar(), /Mongo/);
  assert.deepEqual([base.asignaciones, base.horarios], [[], []]);

  base.fallar = null;
  const id = (await agregar()).materias[0].id;
  const antes = structuredClone(base.horarios);
  for (const donde of ['createMany', 'update']) {
    base.fallar = donde;
    await assert.rejects(() => useCases.actualizarMateria(coordinador, id, datos({ bloques: [bloque(5, '08:00', '10:00')] })), /Mongo/);
    assert.deepEqual(base.horarios, antes, donde);
  }
});

test('se quita con su horario, salvo que tenga alumnos o exámenes', async () => {
  const { useCases, agregar, base, eventos } = preparar();
  const id = (await agregar()).materias[0].id;

  base.inscritos[id] = ['alumno-1'];
  await assert.rejects(() => useCases.quitarMateria(coordinador, id), conCodigo('CONFLICT', /students/));
  base.inscritos = {};
  base.examenes[id] = [{}];
  await assert.rejects(() => useCases.quitarMateria(coordinador, id), conCodigo('CONFLICT', /exams/));
  assert.equal(base.horarios.length, 1);

  base.examenes = {};
  assert.deepEqual((await useCases.quitarMateria(coordinador, id)).materias, []);
  assert.deepEqual([base.asignaciones, base.horarios], [[], []]);
  assert.equal(eventos.at(-1), 'MATERIA_QUITADA_DE_PLAN');
  await assert.rejects(() => useCases.quitarMateria(coordinador, id), conCodigo('NOT_FOUND'));
});

test('las operaciones viejas de horarios no tocan las clases de un plan', async () => {
  const { agregar, base, repositories, eventPublisher } = preparar();
  await agregar();
  const viejas = new AcademicUseCases({ repositories, eventPublisher });
  const admin = { id: 'a', rol: 'ADMIN' };
  const [{ id, asignacionMateriaId }] = base.horarios;

  await assert.rejects(() => viejas.crearSesionHorario(admin, { asignacionMateriaId, ...bloque(5, '08:00', '10:00') }), conCodigo('CONFLICT', /plan/));
  await assert.rejects(() => viejas.actualizarSesionHorario(admin, id, { horaFin: '12:00' }), conCodigo('CONFLICT', /plan/));
  await assert.rejects(() => viejas.eliminarSesionHorario(admin, id), conCodigo('CONFLICT', /plan/));
  assert.equal(base.horarios.length, 1);
});
