// Qué hace este archivo: prueba crear carreras y que al principio se guarden las seis
// iniciales. No prende Mongo.
//
// Por qué lo creé: lo que se guarde aquí le sale a todos los estudiantes en el
// formulario, así que no deben entrar carreras repetidas ni mal escritas.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createCarrerasUseCases } from '../src/application/carreras-use-cases.js';
import { CARRERAS_INICIALES, validarNombreCarrera } from '../src/domain/carrera.js';
import { CarreraModel } from '../src/infrastructure/mongoose-models.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR' };

function preparar(guardadas = []) {
  const eventos = [];
  const useCases = createCarrerasUseCases({
    repositories: {
      carreraRepository: {
        async findAll() { return [...guardadas]; },
        async create(nombre) {
          if (guardadas.some((g) => g.toLowerCase() === nombre.toLowerCase())) return null;
          guardadas.push(nombre);
          return nombre;
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return { useCases, guardadas, eventos };
}

test('crear una carrera la agrega a la lista y queda en auditoría', async () => {
  const { useCases, eventos } = preparar(['Architecture']);

  assert.equal(await useCases.crearCarrera(coordinador, '  Nursing '), 'Nursing');
  assert.deepEqual(await useCases.listarCarreras(), ['Architecture', 'Nursing']);
  assert.equal(eventos[0].event, 'CARRERA_DE_INSCRIPCION_CREADA');
  assert.equal(eventos[0].payload.usuario_id, 'coord-1');
});

test('una carrera repetida da CONFLICT', async () => {
  const { useCases, guardadas, eventos } = preparar(['Architecture']);

  await assert.rejects(
    () => useCases.crearCarrera(coordinador, 'ARCHITECTURE'),
    (e) => e.extensions.code === 'CONFLICT' && /already exists/.test(e.message)
  );
  assert.equal(guardadas.length, 1);
  assert.equal(eventos.length, 0);
});

test('el índice único de Mongo no distingue mayúsculas ni acentos', () => {
  const [campos, opciones] = CarreraModel.schema.indexes().find(([, o]) => o.unique);
  assert.deepEqual(campos, { nombre: 1 });
  assert.equal(opciones.collation.strength, 1);
});

test('el nombre de la carrera se valida', () => {
  for (const bueno of ['Law', 'Business & Finance', 'Design (Graphic)', 'Psicología', 'a'.repeat(60)]) {
    assert.equal(validarNombreCarrera(bueno), bueno);
  }
  for (const malo of ['', '   ', null, 5, 'AB', 'a'.repeat(61), 'Law 2', '<b>Law</b>', '---', '$ne']) {
    assert.throws(() => validarNombreCarrera(malo), (e) => e.extensions.code === 'BAD_USER_INPUT', String(malo));
  }
});

test('las seis iniciales se guardan solo si no hay ninguna', async () => {
  const vacia = preparar();
  await vacia.useCases.sembrarCarreras();
  await vacia.useCases.sembrarCarreras(); // prender el servicio otra vez no las duplica
  assert.deepEqual(vacia.guardadas, [...CARRERAS_INICIALES]);
  assert.equal(CARRERAS_INICIALES.length, 6);
  for (const nombre of CARRERAS_INICIALES) assert.equal(validarNombreCarrera(nombre), nombre);

  const conUna = preparar(['Nursing']);
  await conUna.useCases.sembrarCarreras();
  assert.deepEqual(conUna.guardadas, ['Nursing']);
});
