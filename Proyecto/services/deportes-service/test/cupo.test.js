// Qué hace este archivo: prueba la cuenta de lugares de los equipos.
//
// Por qué lo creé: de esa cuenta depende que la app diga "Lugares disponibles" o
// "Cupo lleno", y lo fácil de equivocar es justo el último lugar.

import assert from 'node:assert/strict';
import test from 'node:test';

import { CUPO_POR_DEFECTO, estadoDelCupo, lugaresDelEquipo } from '../src/domain/cupo.js';
import { EquipoModel } from '../src/infrastructure/mongoose-models.js';

test('mientras quede un lugar está DISPONIBLE; con el último pasa a LLENO', () => {
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 0 }), 'DISPONIBLE');
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 19 }), 'DISPONIBLE');
  assert.equal(estadoDelCupo({ cupo: 20, inscritos: 20 }), 'LLENO');
});

test('los lugares nunca salen negativos', () => {
  assert.equal(lugaresDelEquipo({ cupo: 20, inscritos: 12 }), 8);
  assert.equal(lugaresDelEquipo({ cupo: 10, inscritos: 12 }), 0);
  assert.equal(estadoDelCupo({ cupo: 10, inscritos: 12 }), 'LLENO');
});

// hydrate arma el equipo como si viniera de Mongo, sin conectarse.
test('un equipo guardado antes de que hubiera cupos queda con 20 y 0 inscritos', () => {
  const viejo = EquipoModel.hydrate({
    _id: '6ae7fba681d41921814fca2e', nombre: 'Dorados', deporte: 'Futbol', categoria: 'FEMENIL'
  });

  assert.equal(CUPO_POR_DEFECTO, 20);
  assert.equal(viejo.cupo, 20);
  assert.equal(viejo.inscritos, 0);
});
