// Qué hace este archivo: prueba las reglas del formulario de inscripción con datos
// buenos y malos.
//
// Por qué lo creé: son muchos casos (acentos, espacios, números donde no van) y a
// mano en la app se me pasaría alguno.

import assert from 'node:assert/strict';
import test from 'node:test';

import { CARRERAS, inscripcionDesdeFormulario } from '../src/domain/inscripcion.js';

const formulario = {
  nombre: 'Ana María', apellido: 'Núñez', matricula: '20260001', carrera: 'Software Engineering', semestre: 7
};

const con = (cambios) => inscripcionDesdeFormulario({ ...formulario, ...cambios });

function falla(cambios, patron) {
  assert.throws(
    () => con(cambios),
    (e) => e.extensions.code === 'BAD_USER_INPUT' && patron.test(e.message),
    JSON.stringify(cambios)
  );
}

test('un formulario correcto pasa tal cual', () => {
  assert.deepEqual(con({}), formulario);
});

test('quita los espacios de sobra', () => {
  const datos = con({ nombre: '  Ana   María ', apellido: ' Núñez ', matricula: ' 20260001 ', carrera: ' Software  Engineering ' });
  assert.deepEqual(datos, formulario);
});

test('solo regresa los campos del formulario', () => {
  assert.deepEqual(con({ rol: 'ADMIN', equipoId: 'otro' }), formulario);
});

test('acepta acentos, ñ, guiones y apóstrofos en nombre y apellido', () => {
  for (const bueno of ['José', 'Íñigo', 'García-López', "O'Connor", 'De la Cruz', 'Li']) {
    assert.equal(con({ nombre: bueno }).nombre, bueno);
    assert.equal(con({ apellido: bueno }).apellido, bueno);
  }
  // La misma palabra, pero con el acento separado de la letra.
  assert.equal(con({ nombre: 'José' }).nombre, 'José');
});

test('rechaza números y símbolos en nombre y apellido', () => {
  for (const malo of ['Ana1', 'Ana@', '<b>Ana</b>', '---', '-Ana', 'Ana😀']) {
    falla({ nombre: malo }, /^First name can only contain letters/);
    falla({ apellido: malo }, /^Last name can only contain letters/);
  }
});

test('nombre y apellido van de 2 a 50 caracteres', () => {
  falla({ nombre: 'A' }, /between 2 and 50/);
  falla({ apellido: 'a'.repeat(51) }, /between 2 and 50/);
  assert.equal(con({ nombre: 'a'.repeat(50) }).nombre.length, 50);
});

test('la matrícula debe tener de 6 a 10 dígitos', () => {
  for (const mala of ['12345', '12345678901', '2026A001', '2026 0001', '-2026001']) {
    falla({ matricula: mala }, /^Student ID must be 6 to 10 digits/);
  }
  for (const buena of ['123456', '1234567890']) assert.equal(con({ matricula: buena }).matricula, buena);
});

test('la carrera debe ser una de las seis de la lista', () => {
  assert.equal(CARRERAS.length, 6);
  for (const buena of CARRERAS) assert.equal(con({ carrera: buena }).carrera, buena);
  for (const mala of ['Magia', 'Engineering', 'Ingeniería en Software', 'toString']) {
    falla({ carrera: mala }, /^Please choose a career from the list/);
  }
});

test('el semestre debe ser un entero del 1 al 10', () => {
  for (const malo of [0, 11, -1, 2.5, NaN, '7', null, undefined]) {
    falla({ semestre: malo }, /^Semester must be a whole number between 1 and 10/);
  }
  for (const bueno of [1, 10]) assert.equal(con({ semestre: bueno }).semestre, bueno);
});

test('todos los campos son obligatorios', () => {
  const campos = { nombre: 'First name', apellido: 'Last name', matricula: 'Student ID', carrera: 'Career' };

  for (const [campo, etiqueta] of Object.entries(campos)) {
    for (const vacio of ['', '   ', null, undefined, 123]) {
      falla({ [campo]: vacio }, new RegExp(`^${etiqueta} is required`));
    }
  }
  assert.throws(() => inscripcionDesdeFormulario(), (e) => e.extensions.code === 'BAD_USER_INPUT');
});
