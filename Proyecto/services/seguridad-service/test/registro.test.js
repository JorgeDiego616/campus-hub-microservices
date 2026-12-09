import assert from 'node:assert/strict';
import test from 'node:test';

import {
  rolSolicitadoEnRegistro,
  puedeRegistrarConRol,
  assertPuedeListarUsuarios,
  assertPuedeVerEntrenadores,
  assertPuedeVerEstudiantes,
  assertPuedeVerProfesores,
  assertPuedeVerUsuario
} from '../src/domain/authorization.js';
import { Usuario, nombreCompleto, normalizarEmail, usuarioRepetido } from '../src/domain/entities.js';
import { UsuarioModel } from '../src/infrastructure/mongoose-models.js';

// Estas pruebas no necesitan Mongo ni Redis: solo revisan las reglas del dominio.

const admin = { id: 'admin-1', rol: 'ADMIN' };
const estudiante = { id: 'alumno-1', rol: 'ESTUDIANTE' };

test('sin rol (o vacío) el registro queda como ESTUDIANTE', () => {
  assert.equal(rolSolicitadoEnRegistro(undefined), 'ESTUDIANTE');
  assert.equal(rolSolicitadoEnRegistro(null), 'ESTUDIANTE');
  assert.equal(rolSolicitadoEnRegistro('   '), 'ESTUDIANTE');
  assert.equal(rolSolicitadoEnRegistro(' profesor '), 'PROFESOR');
});

test('un anónimo solo se puede registrar como ESTUDIANTE (el bug era pedir ADMIN)', () => {
  assert.equal(puedeRegistrarConRol('ESTUDIANTE', null), true);
  assert.equal(puedeRegistrarConRol('ADMIN', null), false);
  assert.equal(puedeRegistrarConRol('PROFESOR', null), false);
});

test('un ESTUDIANTE logueado tampoco puede dar de alta a un ADMIN', () => {
  assert.equal(puedeRegistrarConRol('ADMIN', estudiante), false);
});

test('un ADMIN sí puede registrar usuarios con cualquier rol', () => {
  assert.equal(puedeRegistrarConRol('PROFESOR', admin), true);
  assert.equal(puedeRegistrarConRol('ADMIN', admin), true);
});

test('los profesores solo los ven ADMIN y COORDINADOR con permiso académico', () => {
  assert.doesNotThrow(() => assertPuedeVerProfesores(admin));
  assert.doesNotThrow(() => assertPuedeVerProfesores({ id: 'c-1', rol: 'COORDINADOR', permisos: ['ACADEMICO'] }));

  for (const permisos of [undefined, [], ['DEPORTES']]) {
    assert.throws(() => assertPuedeVerProfesores({ id: 'c-1', rol: 'COORDINADOR', permisos }), /manage academics/);
  }

  for (const rol of ['ESTUDIANTE', 'PROFESOR', 'ENTRENADOR']) {
    assert.throws(() => assertPuedeVerProfesores({ id: 'x', rol }), (e) => e.extensions.code === 'FORBIDDEN');
  }
  assert.throws(() => assertPuedeVerProfesores(null), (e) => e.extensions.code === 'UNAUTHENTICATED');
});

// Separé esta prueba de la de profesores porque ahora los estudiantes también los ve
// el coordinador de deportes (los necesita para inscribirlos a los equipos).
test('los estudiantes los ven ADMIN y COORDINADOR con permiso académico o de deportes', () => {
  assert.doesNotThrow(() => assertPuedeVerEstudiantes(admin));
  for (const permisos of [['ACADEMICO'], ['DEPORTES'], ['DEPORTES', 'ACADEMICO']]) {
    assert.doesNotThrow(() => assertPuedeVerEstudiantes({ id: 'c-1', rol: 'COORDINADOR', permisos }));
  }

  for (const permisos of [undefined, []]) {
    assert.throws(() => assertPuedeVerEstudiantes({ id: 'c-1', rol: 'COORDINADOR', permisos }), /academics or sports/);
  }

  for (const rol of ['ESTUDIANTE', 'PROFESOR', 'ENTRENADOR']) {
    assert.throws(() => assertPuedeVerEstudiantes({ id: 'x', rol }), (e) => e.extensions.code === 'FORBIDDEN');
  }
  assert.throws(() => assertPuedeVerEstudiantes(null), (e) => e.extensions.code === 'UNAUTHENTICATED');
});

test('la lista de entrenadores solo la ven ADMIN y COORDINADOR con permiso de deportes', () => {
  assert.doesNotThrow(() => assertPuedeVerEntrenadores(admin));
  assert.doesNotThrow(() => assertPuedeVerEntrenadores({ id: 'c-1', rol: 'COORDINADOR', permisos: ['DEPORTES'] }));

  for (const permisos of [undefined, [], ['ACADEMICO']]) {
    assert.throws(() => assertPuedeVerEntrenadores({ id: 'c-1', rol: 'COORDINADOR', permisos }), /manage sports/);
  }

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'ESTUDIANTE']) {
    assert.throws(() => assertPuedeVerEntrenadores({ id: 'x', rol }), (e) => e.extensions.code === 'FORBIDDEN');
  }
  assert.throws(() => assertPuedeVerEntrenadores(null), (e) => e.extensions.code === 'UNAUTHENTICATED');
});

test('el email se normaliza a minúsculas y sin espacios', () => {
  assert.equal(normalizarEmail('  Ana@Test.COM '), 'ana@test.com');
  assert.equal(normalizarEmail(undefined), '');
});

test('validaciones de registro: email, nombre y contraseña', () => {
  const valido = new Usuario(null, '20260001', 'Ana', 'ana@test.com', 'ESTUDIANTE');
  assert.doesNotThrow(() => valido.validarEmail());
  assert.doesNotThrow(() => valido.validarNombre());

  assert.throws(() => new Usuario(null, '20260001', 'Ana', 'hola', 'ESTUDIANTE').validarEmail(), /Email is not valid/);
  assert.throws(() => new Usuario(null, '20260001', '  ', 'a@b.com', 'ESTUDIANTE').validarNombre(), /First name/);

  assert.throws(() => Usuario.validarPassword('12345'), /at least 6/);
  assert.doesNotThrow(() => Usuario.validarPassword('123456'));
});

// --------------------------------------------------
// Nombre y apellido
// --------------------------------------------------

const persona = (nombre, apellido) => new Usuario(null, '20260001', nombre, 'a@b.com', 'ESTUDIANTE', apellido);

test('nombre y apellido se limpian y aceptan acentos, ñ, guiones y apóstrofos', () => {
  const usuario = persona('  Ana   María ', ' Núñez ');
  usuario.validarNombre();
  usuario.validarApellido();
  assert.equal(usuario.nombre, 'Ana María');
  assert.equal(usuario.apellido, 'Núñez');

  for (const bueno of ['José', 'García-López', "O'Connor", 'De la Cruz', 'Li', 'a'.repeat(50)]) {
    assert.doesNotThrow(() => persona(bueno, bueno).validarNombre());
    assert.doesNotThrow(() => persona(bueno, bueno).validarApellido());
  }
});

test('nombre y apellido vacíos, muy cortos, muy largos o con símbolos se rechazan', () => {
  for (const malo of ['', '   ', null, undefined, 5, 'A', 'a'.repeat(51), 'Ana1', 'Ana@', '<b>Ana</b>', '---']) {
    const esperado = (campo) => (e) => e.extensions.code === 'BAD_USER_INPUT' && e.message.startsWith(campo);
    assert.throws(() => persona(malo, 'Núñez').validarNombre(), esperado('First name'), String(malo));
    assert.throws(() => persona('Ana', malo).validarApellido(), esperado('Last name'), String(malo));
  }
});

test('cada error de registro dice a qué campo del formulario pertenece', () => {
  const malo = new Usuario(null, 'abc', '', 'hola', 'ESTUDIANTE', '');
  const casos = [
    [() => malo.validarMatricula(), 'student_id'],
    [() => malo.validarNombre(), 'first_name'],
    [() => malo.validarApellido(), 'last_name'],
    [() => malo.validarEmail(), 'email'],
    [() => Usuario.validarPassword('123'), 'password']
  ];

  for (const [validar, campo] of casos) {
    assert.throws(validar, (e) => e.extensions.code === 'BAD_USER_INPUT' && e.extensions.field === campo, campo);
  }
});

test('el repetido dice si fue la matrícula o el email', () => {
  const matricula = usuarioRepetido('matricula');
  assert.deepEqual({ ...matricula.extensions }, { code: 'CONFLICT', field: 'student_id' });
  assert.match(matricula.message, /student ID/);

  const email = usuarioRepetido('email');
  assert.deepEqual({ ...email.extensions }, { code: 'CONFLICT', field: 'email' });
  assert.match(email.message, /email/);
});

test('nombreCompleto junta nombre y apellido, y no deja espacios si falta', () => {
  assert.equal(nombreCompleto({ nombre: 'Ana', apellido: 'Núñez' }), 'Ana Núñez');
  assert.equal(nombreCompleto({ nombre: 'Ana', apellido: '' }), 'Ana');
  assert.equal(nombreCompleto({ nombre: 'Ana' }), 'Ana');
});

test('los usuarios viejos, sin apellido, se siguen pudiendo leer y guardar', async () => {
  const viejo = new UsuarioModel({
    matricula: '20260001', nombre: 'Ana', email: 'a@b.com', passwordHash: 'x', rol: 'ESTUDIANTE'
  });
  assert.equal(viejo.apellido, '');
  await assert.doesNotReject(() => viejo.validate());
});

// --------------------------------------------------
// Consultas de usuarios (antes cualquiera sin token veía a todos)
// --------------------------------------------------

test('allUsuarios: sin sesión es 401 y un ESTUDIANTE es 403', () => {
  assert.throws(() => assertPuedeListarUsuarios(null), (e) => e.extensions.code === 'UNAUTHENTICATED');
  assert.throws(() => assertPuedeListarUsuarios(estudiante), (e) => e.extensions.code === 'FORBIDDEN');
  assert.doesNotThrow(() => assertPuedeListarUsuarios(admin));
});

test('verUsuario: cada quien ve el suyo y el ADMIN ve cualquiera', () => {
  assert.throws(() => assertPuedeVerUsuario(null, 'alumno-1'), (e) => e.extensions.code === 'UNAUTHENTICATED');
  assert.doesNotThrow(() => assertPuedeVerUsuario(estudiante, 'alumno-1'));
  assert.throws(() => assertPuedeVerUsuario(estudiante, 'otro-id'), (e) => e.extensions.code === 'FORBIDDEN');
  assert.doesNotThrow(() => assertPuedeVerUsuario(admin, 'otro-id'));
});

test('los errores de validación salen como BAD_USER_INPUT (antes INTERNAL_SERVER_ERROR)', () => {
  assert.throws(
    () => new Usuario(null, 'abc', 'Ana', 'ana@test.com', 'ESTUDIANTE').validarMatricula(),
    (e) => e.extensions.code === 'BAD_USER_INPUT' && /Student ID/.test(e.message)
  );
});
