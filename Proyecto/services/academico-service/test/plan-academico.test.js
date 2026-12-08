// Qué hace este archivo: prueba las reglas de los planes académicos (cruces, materias
// repetidas y límite por carrera). No prende Mongo.
//
// Por qué lo creé: un cruce que se nos pase deja a un alumno con dos clases a la misma hora.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  asegurarLimite,
  asegurarQueAlcanza,
  asegurarSinCruces,
  BloqueHorario,
  LIMITE_INICIAL,
  MateriaDePlan,
  PlanAcademico,
  validarLimite
} from '../src/domain/plan-academico.js';

const invalido = (error) => error.extensions?.code === 'BAD_USER_INPUT';
const conflicto = (texto) => (error) => error.extensions?.code === 'CONFLICT' && texto.test(error.message);

const bloque = (diaSemana, horaInicio, horaFin, aula = null) => ({ diaSemana, horaInicio, horaFin, aula });
const CARRERAS = ['soft', 'civil', 'arq'];

// Una materia nueva: Math, de Software, con el profesor 1, lunes de 8 a 10 en el A-101.
const nueva = (cambios = {}) => new MateriaDePlan({
  materiaId: 'math', profesorId: 'prof-1', carreraIds: ['soft'], bloques: [bloque(1, '08:00', '10:00', 'A-101')], ...cambios
}, CARRERAS);

// Una que ya estaba y que no comparte nada con la de arriba, solo la hora.
const ocupada = (cambios = {}) => ({
  nombre: 'Physics', materiaId: 'physics', profesorId: 'prof-2', carreraIds: ['civil'],
  bloques: [bloque(1, '08:00', '10:00', 'B-202')], ...cambios
});

test('el plan limpia el nombre y quita carreras repetidas', () => {
  const plan = new PlanAcademico({ nombre: '  Fall   2027 ', periodoId: 'p-1', carreraIds: ['soft', 'civil', 'soft'] });
  assert.deepEqual({ ...plan }, { nombre: 'Fall 2027', periodoId: 'p-1', carreraIds: ['soft', 'civil'] });

  const datos = { nombre: 'Fall 2027', periodoId: 'p-1', carreraIds: ['soft'] };
  for (const malo of [{ nombre: ' ' }, { nombre: 'ab' }, { nombre: 'a'.repeat(81) }, { nombre: 5 }, { periodoId: null }, { carreraIds: [] }, { carreraIds: null }]) {
    assert.throws(() => new PlanAcademico({ ...datos, ...malo }), invalido, JSON.stringify(malo));
  }
});

test('el bloque valida el día y las horas', () => {
  assert.equal(new BloqueHorario(bloque(1, '08:00', '10:00', '  A-101 ')).aula, 'A-101');
  assert.equal(new BloqueHorario(bloque(7, '00:00', '23:59', ' ')).aula, null);

  for (const malo of [
    bloque(0, '08:00', '10:00'), bloque(8, '08:00', '10:00'), bloque(1.5, '08:00', '10:00'), bloque('1', '08:00', '10:00'),
    bloque(1, '8:00', '10:00'), bloque(1, '08:00', '24:00'), bloque(1, '08:60', '10:00'), bloque(1, null, '10:00'),
    bloque(1, '10:00', '08:00'), bloque(1, '08:00', '08:00')
  ]) {
    assert.throws(() => new BloqueHorario(malo), invalido, JSON.stringify(malo));
  }
});

test('dos bloques se cruzan solo si comparten algún minuto del mismo día', () => {
  const base = new BloqueHorario(bloque(1, '08:00', '10:00'));

  for (const si of [bloque(1, '08:00', '10:00'), bloque(1, '09:59', '11:00'), bloque(1, '07:00', '08:01'), bloque(1, '08:30', '09:00'), bloque(1, '07:00', '12:00')]) {
    assert.equal(base.seCruzaCon(si), true, JSON.stringify(si));
  }
  for (const no of [bloque(1, '10:00', '12:00'), bloque(1, '06:00', '08:00'), bloque(2, '08:00', '10:00')]) {
    assert.equal(base.seCruzaCon(no), false, JSON.stringify(no));
  }
});

test('la materia del plan valida sus datos', () => {
  assert.deepEqual(nueva({ carreraIds: ['soft', 'civil', 'soft'] }).carreraIds, ['soft', 'civil']);

  for (const malo of [
    { materiaId: '' }, { profesorId: null }, { carreraIds: [] }, { carreraIds: ['de-otro-plan'] }, { carreraIds: ['soft', 'de-otro-plan'] },
    { bloques: [] }, { bloques: null }, { bloques: [bloque(1, '10:00', '08:00')] },
    // Dos clases de la misma materia a la vez.
    { bloques: [bloque(1, '08:00', '10:00'), bloque(3, '08:00', '10:00'), bloque(1, '09:00', '11:00')] }
  ]) {
    assert.throws(() => nueva(malo), invalido, JSON.stringify(malo));
  }
});

test('a la misma hora sí se puede si no comparten carrera, profesor ni salón', () => {
  assert.doesNotThrow(() => asegurarSinCruces(nueva(), []));
  assert.doesNotThrow(() => asegurarSinCruces(nueva(), [ocupada()]));
  // Sin salón en ninguna de las dos tampoco chocan.
  assert.doesNotThrow(() => asegurarSinCruces(
    nueva({ bloques: [bloque(1, '08:00', '10:00')] }), [ocupada({ bloques: [bloque(1, '08:00', '10:00')] })]
  ));
});

test('no se cruzan la carrera, el profesor ni el salón', () => {
  assert.throws(() => asegurarSinCruces(nueva({ carreraIds: ['soft', 'civil'] }), [ocupada()]), conflicto(/careers.*Physics, Monday 08:00-10:00/));
  assert.throws(() => asegurarSinCruces(nueva({ profesorId: 'prof-2' }), [ocupada()]), conflicto(/professor/));
  assert.throws(() => asegurarSinCruces(nueva({ bloques: [bloque(1, '09:00', '11:00', ' b-202 ')] }), [ocupada()]), conflicto(/classroom/));

  // Compartiendo todo, pero una después de la otra, sí se puede.
  const despues = nueva({ profesorId: 'prof-2', carreraIds: ['civil'], bloques: [bloque(1, '10:00', '12:00', 'B-202')] });
  assert.doesNotThrow(() => asegurarSinCruces(despues, [ocupada()]));
});

test('revisa todos los bloques y todas las materias, no solo los primeros', () => {
  const tres = nueva({ bloques: [bloque(2, '08:00', '10:00'), bloque(3, '08:00', '10:00'), bloque(5, '08:00', '10:00')] });
  const lista = [
    ocupada({ materiaId: 'x', bloques: [bloque(4, '08:00', '10:00')] }),
    ocupada({ carreraIds: ['soft'], bloques: [bloque(4, '08:00', '10:00'), bloque(5, '09:00', '11:00')] })
  ];
  assert.throws(() => asegurarSinCruces(tres, lista), conflicto(/Friday/));
});

test('una carrera no lleva la misma materia dos veces, pero otra carrera sí la puede llevar', () => {
  const misma = ocupada({ nombre: 'Math', materiaId: 'math', bloques: [bloque(4, '08:00', '10:00')] });

  assert.throws(() => asegurarSinCruces(nueva(), [{ ...misma, carreraIds: ['soft'] }]), conflicto(/Math is already/));
  assert.doesNotThrow(() => asegurarSinCruces(nueva(), [misma]));
});

test('el límite cuenta por carrera, y una materia compartida cuenta para todas', () => {
  const cinco = Array.from({ length: 5 }, () => ({ carreraIds: ['soft'] }));
  const compartida = { carreraIds: ['soft', 'civil'] };

  assert.equal(LIMITE_INICIAL, 6);
  assert.doesNotThrow(() => asegurarLimite(nueva(), cinco, 6));
  assert.throws(() => asegurarLimite(nueva(), [...cinco, compartida], 6), conflicto(/6 subjects/));
  assert.doesNotThrow(() => asegurarLimite(nueva(), [...cinco, compartida], 7));

  // Civil solo lleva una, así que todavía le caben.
  assert.doesNotThrow(() => asegurarLimite(nueva({ carreraIds: ['civil'] }), [...cinco, compartida], 6));
  // Si una de las dos ya está llena, la materia compartida no entra.
  assert.throws(() => asegurarLimite(nueva({ carreraIds: ['civil', 'soft'] }), [...cinco, compartida], 6), conflicto(/limit/));
});

test('el límite va de 1 a 20 y no se puede bajar de lo que ya llevan', () => {
  for (const bueno of [1, 6, 20]) assert.equal(validarLimite(bueno), bueno);
  for (const malo of [0, -1, 21, 5.5, '6', null, undefined, NaN]) assert.throws(() => validarLimite(malo), invalido, String(malo));

  const materias = [{ carreraIds: ['soft', 'civil'] }, { carreraIds: ['soft'] }];
  assert.doesNotThrow(() => asegurarQueAlcanza(2, materias));
  assert.throws(() => asegurarQueAlcanza(1, materias), conflicto(/already has 2/));
  assert.doesNotThrow(() => asegurarQueAlcanza(1, []));
});
