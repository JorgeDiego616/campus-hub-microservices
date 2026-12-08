// Qué hace este archivo: prueba asignar y quitar al entrenador de un equipo, y la
// consulta que deportes le hace a seguridad. No prende Mongo ni seguridad-service.
//
// Por qué lo creé: de esta asignación va a depender qué equipos puede manejar cada
// entrenador, así que un error aquí le daría permisos a quien no debe.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createSportsUseCases } from '../src/application/sports-use-cases.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR', ip_origen: '189.2.3.4', jti: 'sesion-1' };
const conCodigo = (codigo) => (error) => error.extensions.code === codigo;

const equipoNuevo = (id, nombre) => ({
  id, nombre, deporte: 'Fútbol', categoria: 'MIXTO', entrenador: '', entrenadorId: null, fotoUrl: '', practicas: []
});

function preparar() {
  const eventos = [];
  const equipos = new Map([
    ['eq-1', equipoNuevo('eq-1', 'Halcones')],
    ['eq-2', equipoNuevo('eq-2', 'Lobos')]
  ]);
  const cambiar = (id, datos) => {
    if (!equipos.has(id)) return null;
    equipos.set(id, { ...equipos.get(id), ...datos });
    return equipos.get(id);
  };

  const useCases = createSportsUseCases({
    repositories: {
      equipoRepository: {
        async findById(id) { return equipos.get(id) ?? null; },
        async existeRepetido() { return false; },
        async update({ id, nombre, deporte, categoria, entrenador, fotoUrl }) {
          return cambiar(id, { nombre, deporte, categoria, entrenador, fotoUrl });
        },
        async updateEntrenador(id, { entrenadorId, entrenador }) {
          return cambiar(id, { entrenadorId: entrenadorId || null, entrenador });
        }
      }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } },
    async buscarEntrenador(id) {
      return [{ id: 'coach-1', nombre: 'Ana Ruiz' }, { id: 'coach-2', nombre: 'Luis Soto' }]
        .find((e) => e.id === id) ?? null;
    }
  });

  return { useCases, equipos, eventos };
}

test('asignar guarda el id y el nombre, y queda en auditoría quién lo hizo', async () => {
  const { useCases, eventos } = preparar();
  const equipo = await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-1', entrenadorId: 'coach-1' }, 'Bearer x');

  assert.equal(equipo.entrenadorId, 'coach-1');
  assert.equal(equipo.entrenador, 'Ana Ruiz');
  assert.equal(eventos[0].event, 'ENTRENADOR_ASIGNADO');
  assert.equal(eventos[0].payload.usuario_id, 'coord-1');
  assert.equal(eventos[0].payload.despues.entrenadorId, 'coach-1');
});

test('un entrenador puede tener varios equipos, y un equipo puede cambiar de entrenador', async () => {
  const { useCases, equipos } = preparar();
  await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-1', entrenadorId: 'coach-1' });
  await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-2', entrenadorId: 'coach-1' });
  assert.deepEqual([...equipos.values()].map((e) => e.entrenadorId), ['coach-1', 'coach-1']);

  await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-2', entrenadorId: 'coach-2' });
  assert.equal(equipos.get('eq-1').entrenadorId, 'coach-1'); // el otro no se mueve
  assert.equal(equipos.get('eq-2').entrenador, 'Luis Soto');
});

test('no deja asignar a alguien que no es entrenador ni a un equipo que no existe', async () => {
  const { useCases, equipos, eventos } = preparar();

  await assert.rejects(
    () => useCases.asignarEntrenador(coordinador, { equipoId: 'eq-1', entrenadorId: 'alumno-1' }),
    conCodigo('BAD_USER_INPUT')
  );
  await assert.rejects(
    () => useCases.asignarEntrenador(coordinador, { equipoId: 'nada', entrenadorId: 'coach-1' }),
    conCodigo('NOT_FOUND')
  );
  assert.equal(equipos.get('eq-1').entrenadorId, null);
  assert.equal(eventos.length, 0);
});

test('quitar deja el equipo sin entrenador; si no tenía, no hace nada', async () => {
  const { useCases, eventos } = preparar();
  await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-1', entrenadorId: 'coach-1' });

  const equipo = await useCases.quitarEntrenador(coordinador, 'eq-1');
  assert.equal(equipo.entrenadorId, null);
  assert.equal(equipo.entrenador, '');
  assert.equal(eventos[1].event, 'ENTRENADOR_QUITADO');

  await useCases.quitarEntrenador(coordinador, 'eq-1');
  assert.equal(eventos.length, 2);
  await assert.rejects(() => useCases.quitarEntrenador(coordinador, 'nada'), conCodigo('NOT_FOUND'));
});

test('editar el equipo no cambia el nombre del entrenador asignado', async () => {
  const { useCases } = preparar();
  const datos = { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'MIXTO', entrenador: 'Otro' };

  // Sin nadie asignado, el nombre sí se puede escribir a mano.
  assert.equal((await useCases.actualizarEquipo(coordinador, datos)).entrenador, 'Otro');

  await useCases.asignarEntrenador(coordinador, { equipoId: 'eq-1', entrenadorId: 'coach-1' });
  const editado = await useCases.actualizarEquipo(coordinador, { ...datos, entrenador: 'Alguien más' });
  assert.equal(editado.entrenador, 'Ana Ruiz');
  assert.equal(editado.entrenadorId, 'coach-1');
});

// ---------------- Consulta a seguridad ----------------

test('el cliente de seguridad manda el token y encuentra al entrenador por id', async () => {
  let enviado;
  const cliente = createSeguridadClient({
    url: 'http://seguridad/',
    async peticion(url, opciones) {
      enviado = { url, ...opciones };
      return { async json() { return { data: { entrenadores: [{ id: 'coach-1', nombre: 'Ana Ruiz' }] } }; } };
    }
  });

  assert.deepEqual(await cliente.buscarEntrenador('coach-1', 'Bearer abc'), { id: 'coach-1', nombre: 'Ana Ruiz' });
  assert.equal(await cliente.buscarEntrenador('otro', 'Bearer abc'), null);
  assert.equal(enviado.url, 'http://seguridad/');
  assert.equal(enviado.headers.authorization, 'Bearer abc');
});

test('si seguridad está caída o contesta con error, da SERVICE_UNAVAILABLE', async () => {
  const fallas = [
    async () => { throw new Error('ECONNREFUSED'); },
    async () => ({ async json() { return { errors: [{ message: 'x' }], data: null }; } })
  ];

  for (const peticion of fallas) {
    const cliente = createSeguridadClient({ url: 'http://seguridad/', peticion });
    await assert.rejects(() => cliente.buscarEntrenador('coach-1', 'Bearer abc'), conCodigo('SERVICE_UNAVAILABLE'));
  }
});
