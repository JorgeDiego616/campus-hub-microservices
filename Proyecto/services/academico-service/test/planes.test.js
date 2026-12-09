// Qué hace este archivo: prueba crear, ver y editar planes académicos y cambiar el límite de
// materias, con una base de datos inventada.
//
// Por qué lo creé: plan-academico.test.js prueba las reglas sueltas; aquí reviso quién puede
// hacer cada cosa y que de verdad se apliquen al guardar.

import assert from 'node:assert/strict';
import test from 'node:test';

import { PlanesUseCases } from '../src/application/planes-use-cases.js';

const admin = { id: 'admin-1', rol: 'ADMIN' };
const coordinador = { id: 'coord-1', rol: 'COORDINADOR', permisos: ['ACADEMICO'], ip_origen: '189.2.3.4', jti: 'sesion-1' };
const alumno = { id: 'alumno-1', rol: 'ESTUDIANTE' };
const conCodigo = (codigo, texto = /./) => (error) => error.extensions?.code === codigo && texto.test(error.message);

const datos = { nombre: 'Fall 2027', periodoId: 'p-1', carreraIds: ['soft', 'civil'] };

// asignaciones: { planId, periodoId, carreraIds }
function preparar({ asignaciones = [] } = {}) {
  const eventos = [];
  const planes = [];
  const base = { limite: null };
  const carreras = [
    { id: 'soft', nombre: 'Software', enCatalogo: true },
    { id: 'civil', nombre: 'Civil', enCatalogo: true },
    { id: 'vieja', nombre: 'Old', enCatalogo: false }
  ];
  const periodos = [
    { id: 'p-1', nombre: 'Actual', fechaFin: new Date('2027-12-31') },
    { id: 'p-0', nombre: 'Pasado', fechaFin: new Date('2020-12-31') }
  ];
  const repetido = (plan, id) => planes.some((otro) => otro.id !== id && otro.nombre === plan.nombre && otro.periodoId === plan.periodoId);

  const useCases = new PlanesUseCases({
    ahora: () => new Date('2027-09-01'),
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } },
    repositories: {
      carreras: {
        async findCatalogo() { return carreras.filter((c) => c.enCatalogo); },
        async findByIds(ids) { return carreras.filter((c) => ids.includes(c.id)); }
      },
      periodos: {
        async findAll() { return periodos; },
        async findById(id) { return periodos.find((p) => p.id === id) ?? null; },
        async findByIds(ids) { return periodos.filter((p) => ids.includes(p.id)); }
      },
      planes: {
        async findAll(periodoId) { return planes.filter((p) => !periodoId || p.periodoId === periodoId); },
        async findById(id) { return planes.find((p) => p.id === id) ?? null; },
        async create(plan) {
          if (repetido(plan)) return null;
          planes.push({ id: `plan-${planes.length + 1}`, ...plan });
          return planes.at(-1);
        },
        async update(id, cambios) {
          const i = planes.findIndex((p) => p.id === id);
          const nuevo = { ...planes[i], ...cambios };
          if (repetido(nuevo, id)) return null;
          return (planes[i] = nuevo);
        }
      },
      asignaciones: {
        async findByPlanes() { return []; },
        async findByPlan(id) { return asignaciones.filter((a) => a.planId === id); },
        async findDePlanes(periodoId) { return asignaciones.filter((a) => a.periodoId === periodoId); }
      },
      materias: { async findByIds() { return []; } },
      horarios: { async findByAsignaciones() { return []; } },
      ajustes: {
        async leerLimite() { return base.limite; },
        async guardarLimite(limite) { base.limite = limite; }
      }
    }
  });
  return { useCases, planes, eventos, base, carreras };
}

test('ADMIN y COORDINADOR crean planes, y cualquiera con sesión los ve', async () => {
  for (const actor of [admin, coordinador]) {
    const { useCases, eventos } = preparar();

    const plan = await useCases.crearPlan(actor, datos);
    assert.equal(plan.periodo.nombre, 'Actual');
    assert.deepEqual(plan.carreras.map((c) => c.nombre), ['Software', 'Civil']);
    assert.equal(eventos[0].event, 'PLAN_CREADO');
    assert.equal(eventos[0].payload.usuario_id, actor.id);

    assert.deepEqual((await useCases.planes(alumno)).map((p) => p.nombre), ['Fall 2027']);
    assert.equal((await useCases.plan(alumno, plan.id)).carreras.length, 2);
    assert.deepEqual(await useCases.planes(alumno, 'p-0'), []);
    assert.equal(await useCases.plan(alumno, 'no-existe'), null);
  }
});

test('los demás roles no crean, no editan y no cambian el límite', async () => {
  const { useCases, planes, base } = preparar();
  const intentos = (actor) => [
    () => useCases.crearPlan(actor, datos),
    () => useCases.actualizarPlan(actor, 'plan-1', datos),
    () => useCases.actualizarLimite(actor, 8)
  ];

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    for (const intento of intentos({ id: 'x', rol })) await assert.rejects(intento, conCodigo('FORBIDDEN'), rol);
  }
  for (const intento of [...intentos(null), () => useCases.planes(null), () => useCases.plan(null, 'x'), () => useCases.limite(null)]) {
    await assert.rejects(intento, conCodigo('UNAUTHENTICATED'));
  }
  assert.equal(planes.length, 0);
  assert.equal(base.limite, null);
});

test('no se crea con un periodo o una carrera que no existe, ni con el nombre repetido', async () => {
  const { useCases, planes, eventos } = preparar();

  await assert.rejects(() => useCases.crearPlan(admin, { ...datos, periodoId: 'x' }), conCodigo('NOT_FOUND', /period/));
  for (const mala of ['x', 'vieja']) {
    await assert.rejects(() => useCases.crearPlan(admin, { ...datos, carreraIds: ['soft', mala] }), conCodigo('NOT_FOUND', /careers/));
  }
  await assert.rejects(() => useCases.crearPlan(admin, { ...datos, nombre: '' }), conCodigo('BAD_USER_INPUT'));
  assert.equal(planes.length, 0);

  // Si uno falla, los que siguen en la fila sí pasan.
  await useCases.crearPlan(admin, datos);
  await assert.rejects(() => useCases.crearPlan(admin, datos), conCodigo('CONFLICT', /name/));
  await useCases.crearPlan(admin, { ...datos, periodoId: 'p-0' });
  assert.equal(planes.length, 2);
  assert.equal(eventos.length, 2);
});

test('se editan el nombre y las carreras, pero no el periodo', async () => {
  const { useCases, eventos } = preparar();
  const { id } = await useCases.crearPlan(admin, datos);

  const plan = await useCases.actualizarPlan(coordinador, id, { nombre: 'Spring', carreraIds: ['soft'], periodoId: 'p-0' });
  assert.equal(plan.nombre, 'Spring');
  assert.deepEqual(plan.carreraIds, ['soft']);
  assert.equal(plan.periodoId, 'p-1');
  assert.equal(eventos[1].event, 'PLAN_ACTUALIZADO');
  assert.equal(eventos[1].payload.metadata.antes.nombre, 'Fall 2027');

  await assert.rejects(() => useCases.actualizarPlan(admin, 'x', datos), conCodigo('NOT_FOUND', /plan/));
  await assert.rejects(() => useCases.actualizarPlan(admin, id, { ...datos, carreraIds: [] }), conCodigo('BAD_USER_INPUT'));
  await assert.rejects(() => useCases.actualizarPlan(admin, id, { ...datos, carreraIds: ['x'] }), conCodigo('NOT_FOUND', /careers/));

  await useCases.crearPlan(admin, datos);
  await assert.rejects(() => useCases.actualizarPlan(admin, id, datos), conCodigo('CONFLICT', /name/));
});

test('no se quita del plan una carrera que todavía tiene materias', async () => {
  const { useCases, planes } = preparar({ asignaciones: [{ planId: 'plan-1', periodoId: 'p-1', carreraIds: ['civil'] }] });
  await useCases.crearPlan(admin, datos);

  await assert.rejects(() => useCases.actualizarPlan(admin, 'plan-1', { ...datos, carreraIds: ['soft'] }), conCodigo('CONFLICT', /career/));
  assert.deepEqual(planes[0].carreraIds, ['soft', 'civil']);
  // La que no tiene materias sí se puede quitar.
  await useCases.actualizarPlan(admin, 'plan-1', { ...datos, carreraIds: ['civil'] });
  assert.deepEqual(planes[0].carreraIds, ['civil']);
});

test('si sacan una carrera del catálogo, su plan se puede seguir editando', async () => {
  const { useCases, carreras } = preparar();
  const { id } = await useCases.crearPlan(admin, datos);
  carreras.find((c) => c.id === 'civil').enCatalogo = false;

  assert.equal((await useCases.actualizarPlan(admin, id, { ...datos, nombre: 'Otro' })).nombre, 'Otro');
});

test('el límite empieza en 6 y se puede cambiar', async () => {
  const { useCases, eventos } = preparar();
  assert.equal(await useCases.limite(alumno), 6);

  assert.equal(await useCases.actualizarLimite(coordinador, 8), 8);
  assert.equal(await useCases.actualizarLimite(admin, 7), 7);
  assert.equal(await useCases.limite(alumno), 7);
  assert.deepEqual(eventos.map((e) => [e.payload.metadata.antes, e.payload.metadata.despues]), [[6, 8], [8, 7]]);

  for (const malo of [0, 21, 5.5, null]) await assert.rejects(() => useCases.actualizarLimite(admin, malo), conCodigo('BAD_USER_INPUT'));
  assert.equal(await useCases.limite(alumno), 7);
});

test('el límite no baja de lo que ya lleva una carrera, salvo en periodos pasados', async () => {
  const materias = (periodoId, cuantas) => Array.from({ length: cuantas }, () => ({ planId: 'x', periodoId, carreraIds: ['soft'] }));
  const { useCases, base } = preparar({ asignaciones: [...materias('p-1', 3), ...materias('p-0', 5)] });

  await assert.rejects(() => useCases.actualizarLimite(admin, 2), conCodigo('CONFLICT', /already has 3/));
  assert.equal(base.limite, null);
  assert.equal(await useCases.actualizarLimite(admin, 3), 3);
});
