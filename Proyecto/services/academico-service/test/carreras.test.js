// Qué hace este archivo: prueba el catálogo de carreras: quién las crea, qué nombres se
// aceptan y que al principio se guarden las seis iniciales. No prende Mongo.
//
// Por qué lo creé: este catálogo lo van a usar varias partes de la app (por ahora la
// inscripción a equipos), así que no deben entrar carreras repetidas ni mal escritas.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';
import { Carrera, CARRERAS_INICIALES } from '../src/domain/entities.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR', permisos: ['ACADEMICO'], ip_origen: '189.2.3.4', jti: 'sesion-1' };
const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;

function preparar(guardadas = []) {
  const eventos = [];
  const useCases = new AcademicUseCases({
    repositories: {
      carreras: {
        async findCatalogo() { return guardadas.map((nombre) => ({ id: nombre, nombre })); },
        async guardarEnCatalogo(nombre) {
          if (guardadas.some((g) => g.toLowerCase() === nombre.toLowerCase())) return null;
          guardadas.push(nombre);
          return { id: nombre, nombre };
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return { useCases, guardadas, eventos };
}

test('ADMIN y COORDINADOR crean carreras, y la auditoría dice quién fue', async () => {
  for (const actor of [coordinador, { id: 'a', rol: 'ADMIN' }]) {
    const { useCases, guardadas, eventos } = preparar(['Architecture']);

    assert.equal((await useCases.crearCarrera(actor, { nombre: '  Nursing ' })).nombre, 'Nursing');
    assert.deepEqual(guardadas, ['Architecture', 'Nursing']);
    assert.equal(eventos[0].event, 'CARRERA_CREADA');
    assert.equal(eventos[0].payload.usuario_id, actor.id);
  }
});

test('los demás roles no pueden crear carreras', async () => {
  const { useCases, guardadas } = preparar();

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    await assert.rejects(() => useCases.crearCarrera({ id: 'x', rol }, { nombre: 'Nursing' }), conCodigo('FORBIDDEN'));
  }
  await assert.rejects(() => useCases.crearCarrera(null, { nombre: 'Nursing' }), conCodigo('UNAUTHENTICATED'));
  assert.equal(guardadas.length, 0);
});

test('una carrera repetida da CONFLICT', async () => {
  const { useCases, guardadas, eventos } = preparar(['Architecture']);

  await assert.rejects(() => useCases.crearCarrera(coordinador, { nombre: 'ARCHITECTURE' }), conCodigo('CONFLICT'));
  assert.equal(guardadas.length, 1);
  assert.equal(eventos.length, 0);
});

test('el nombre de la carrera se valida', () => {
  for (const nombre of ['Law', 'Business & Finance', 'Design (Graphic)', 'Psicología', 'a'.repeat(60)]) {
    assert.equal(new Carrera({ nombre }).nombre, nombre);
  }
  for (const nombre of ['', '   ', null, 5, 'AB', 'a'.repeat(61), 'Law 2', '<b>Law</b>', '---', '$ne']) {
    assert.throws(() => new Carrera({ nombre }), conCodigo('BAD_USER_INPUT'), String(nombre));
  }
});

test('las seis iniciales se guardan solo si el catálogo está vacío', async () => {
  const vacia = preparar();
  await vacia.useCases.sembrarCarreras();
  await vacia.useCases.sembrarCarreras(); // prender el servicio otra vez no las duplica
  assert.deepEqual(vacia.guardadas, [...CARRERAS_INICIALES]);
  assert.equal(CARRERAS_INICIALES.length, 6);

  const conUna = preparar(['Nursing']);
  await conUna.useCases.sembrarCarreras();
  assert.deepEqual(conUna.guardadas, ['Nursing']);
});
