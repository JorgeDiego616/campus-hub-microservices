// Qué hace este archivo: prueba la creación de materias: quién puede y qué datos se
// aceptan. No prende Mongo.
//
// Por qué lo creé: con estas materias se arman los planes académicos, así que no deben
// entrar repetidas ni mal escritas.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';
import { Materia } from '../src/domain/entities.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR', permisos: ['ACADEMICO'], ip_origen: '189.2.3.4', jti: 'sesion-1' };
const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;

function preparar(guardadas = []) {
  const eventos = [];
  const useCases = new AcademicUseCases({
    repositories: {
      materias: {
        async crearSinRepetir(materia) {
          if (guardadas.some((g) => g.toLowerCase() === materia.nombre.toLowerCase())) return null;
          guardadas.push(materia.nombre);
          return { id: materia.nombre, ...materia };
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return { useCases, guardadas, eventos };
}

test('ADMIN y COORDINADOR crean materias, y la auditoría dice quién fue', async () => {
  for (const actor of [coordinador, { id: 'a', rol: 'ADMIN' }]) {
    const { useCases, guardadas, eventos } = preparar();

    const materia = await useCases.crearMateria(actor, { nombre: '  Calculus   2 ', creditos: 8 });
    assert.deepEqual(materia, { id: 'Calculus 2', nombre: 'Calculus 2', creditos: 8 });
    assert.deepEqual(guardadas, ['Calculus 2']);
    assert.equal(eventos[0].event, 'MATERIA_CREADA');
    assert.equal(eventos[0].payload.usuario_id, actor.id);
  }
});

test('los demás roles no pueden crear materias', async () => {
  const { useCases, guardadas } = preparar();
  const datos = { nombre: 'Calculus', creditos: 8 };

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    await assert.rejects(() => useCases.crearMateria({ id: 'x', rol }, datos), conCodigo('FORBIDDEN'), rol);
  }
  await assert.rejects(() => useCases.crearMateria(null, datos), conCodigo('UNAUTHENTICATED'));
  assert.equal(guardadas.length, 0);
});

test('una materia repetida da CONFLICT y no se audita', async () => {
  const { useCases, guardadas, eventos } = preparar(['Calculus']);

  await assert.rejects(() => useCases.crearMateria(coordinador, { nombre: 'CALCULUS', creditos: 8 }), conCodigo('CONFLICT'));
  assert.equal(guardadas.length, 1);
  assert.equal(eventos.length, 0);
});

test('el nombre y los créditos se validan', () => {
  for (const nombre of ['Calculus 2', 'C++', 'C#', 'Física', 'Research & Development', 'Systems: Lab', 'TCP/IP', 'a'.repeat(80)]) {
    assert.equal(new Materia({ nombre, creditos: 0 }).nombre, nombre);
  }
  for (const nombre of ['', '   ', null, 5, 'A', 'a'.repeat(81), '2 Calculus', '<b>Math</b>', '$ne', '---']) {
    assert.throws(() => new Materia({ nombre, creditos: 8 }), conCodigo('BAD_USER_INPUT'), String(nombre));
  }
  for (const creditos of [-1, NaN, Infinity, '8', null, undefined]) {
    assert.throws(() => new Materia({ nombre: 'Math', creditos }), conCodigo('BAD_USER_INPUT'), String(creditos));
  }
});
