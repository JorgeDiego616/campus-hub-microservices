// Qué hace este archivo: prueba crear, editar y borrar equipos (lo que va a
// usar ADMIN y COORDINADOR desde la app) sin prender Mongo ni RabbitMQ.
//
// Por qué lo creé: borrar un equipo no se puede deshacer y se lleva sus
// prácticas, así que quiero estar seguro de que funciona antes de subirlo a la
// nube. No lo puse en eventos-auditoria.test.js porque ese solo revisa los
// datos de auditoría y aquí necesito un repositorio falso que sí guarde equipos.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createSportsUseCases } from '../src/application/sports-use-cases.js';

const admin = { id: 'admin-1', rol: 'ADMIN', ip_origen: '189.2.3.4', jti: 'sesion-1' };
const practica = { id: 'pr-1', fecha: '2026-12-01', horaInicio: '10:00', horaFin: '11:00', ubicacionId: 'c-1' };

// Repositorio falso: guarda los equipos en un Map en vez de en Mongo.
function preparar() {
  const eventos = [];
  const borradas = [];
  const equipos = new Map([
    ['eq-1', { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL', entrenador: 'Ana Ruiz', fotoUrl: 'https://fotos.com/h.jpg', practicas: [practica] }],
    ['eq-2', { id: 'eq-2', nombre: 'Águilas', deporte: 'Voleibol', categoria: 'FEMENIL', entrenador: '', fotoUrl: '', practicas: [] }]
  ]);

  const equipoRepository = {
    async create(e) {
      const creado = { ...e, id: 'eq-nuevo' };
      equipos.set(creado.id, creado);
      return creado;
    },
    async findById(id) { return equipos.get(id) ?? null; },
    async existeRepetido({ id, nombre, deporte, categoria }) {
      return [...equipos.values()].some((e) => e.id !== id
        && e.nombre === nombre && e.deporte === deporte && e.categoria === categoria);
    },
    async update({ id, nombre, deporte, categoria, entrenador, fotoUrl }) {
      if (!equipos.has(id)) return null;
      const editado = { ...equipos.get(id), nombre, deporte, categoria, entrenador, fotoUrl };
      equipos.set(id, editado);
      return editado;
    },
    async deleteById(id) {
      const equipo = equipos.get(id) ?? null;
      equipos.delete(id);
      return equipo;
    }
  };

  const useCases = createSportsUseCases({
    repositories: {
      equipoRepository,
      // Hace como si cada equipo tuviera 3 inscritos y apunta de cuál se borraron.
      inscripcionRepository: { async deleteByEquipo(id) { borradas.push(id); return 3; } }
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });

  return { useCases, equipos, eventos, borradas };
}

const conCodigo = (codigo) => (error) => error.extensions.code === codigo;

test('editar cambia los datos, conserva las prácticas y audita el antes y después', async () => {
  const { useCases, eventos } = preparar();
  const editado = await useCases.actualizarEquipo(admin, {
    id: 'eq-1', nombre: ' Halcones Rojos ', deporte: 'Fútbol', categoria: 'mixto'
  });

  assert.equal(editado.nombre, 'Halcones Rojos'); // sin espacios de más
  assert.equal(editado.categoria, 'MIXTO');
  assert.deepEqual(editado.practicas, [practica]);

  const { event, payload } = eventos[0];
  assert.equal(event, 'EQUIPO_ACTUALIZADO');
  assert.equal(payload.usuario_id, 'admin-1');
  assert.equal(payload.antes.nombre, 'Halcones');
  assert.equal(payload.despues.nombre, 'Halcones Rojos');
});

test('editar sin cambiar nada no choca consigo mismo', async () => {
  const { useCases } = preparar();
  await assert.doesNotReject(() => useCases.actualizarEquipo(admin, {
    id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL'
  }));
});

test('no deja crear ni editar un equipo que quede repetido', async () => {
  const { useCases, equipos, eventos } = preparar();
  const repetido = { nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' };

  await assert.rejects(() => useCases.registrarEquipo(admin, repetido), conCodigo('CONFLICT'));
  await assert.rejects(() => useCases.actualizarEquipo(admin, { id: 'eq-2', ...repetido }), conCodigo('CONFLICT'));

  assert.equal(equipos.size, 2);
  assert.equal(equipos.get('eq-2').nombre, 'Águilas');
  assert.equal(eventos.length, 0); // si no cambió nada, no se audita nada
});

test('editar con datos inválidos da BAD_USER_INPUT y no guarda', async () => {
  const { useCases, equipos } = preparar();
  const base = { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' };

  await assert.rejects(() => useCases.actualizarEquipo(admin, { ...base, nombre: '  ' }), conCodigo('BAD_USER_INPUT'));
  await assert.rejects(() => useCases.actualizarEquipo(admin, { ...base, categoria: 'OTRA' }), conCodigo('BAD_USER_INPUT'));
  assert.equal(equipos.get('eq-1').nombre, 'Halcones');
});

test('entrenador y foto son opcionales al crear', async () => {
  const { useCases } = preparar();

  const sinDatos = await useCases.registrarEquipo(admin, { nombre: 'Lobos', deporte: 'Béisbol', categoria: 'MIXTO' });
  assert.equal(sinDatos.entrenador, ''); // "" y no null, para que la app no truene
  assert.equal(sinDatos.fotoUrl, '');

  const conDatos = await useCases.registrarEquipo(admin, {
    nombre: 'Tigres', deporte: 'Fútbol', categoria: 'MIXTO', entrenador: ' Carlos ', fotoUrl: 'https://fotos.com/t.jpg'
  });
  assert.equal(conDatos.entrenador, 'Carlos');
  assert.equal(conDatos.fotoUrl, 'https://fotos.com/t.jpg');
});

test('al editar, entrenador y foto se conservan si no los mando y se borran con ""', async () => {
  const { useCases } = preparar();
  const base = { id: 'eq-1', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' };

  const igual = await useCases.actualizarEquipo(admin, base);
  assert.equal(igual.entrenador, 'Ana Ruiz');
  assert.equal(igual.fotoUrl, 'https://fotos.com/h.jpg');

  const borrados = await useCases.actualizarEquipo(admin, { ...base, entrenador: '', fotoUrl: '' });
  assert.equal(borrados.entrenador, '');
  assert.equal(borrados.fotoUrl, '');
});

test('la foto tiene que ser una liga https', async () => {
  const { useCases } = preparar();
  for (const fotoUrl of ['hola', 'http://fotos.com/a.jpg', 'content://media/1', 'https://']) {
    await assert.rejects(
      () => useCases.registrarEquipo(admin, { nombre: 'X', deporte: 'Y', categoria: 'MIXTO', fotoUrl }),
      conCodigo('BAD_USER_INPUT')
    );
  }
});

test('borrar quita el equipo con sus prácticas y queda en auditoría como WARNING', async () => {
  const { useCases, equipos, eventos } = preparar();
  const eliminado = await useCases.eliminarEquipo(admin, 'eq-1');

  assert.equal(eliminado.id, 'eq-1');
  assert.equal(equipos.has('eq-1'), false);
  assert.equal(equipos.has('eq-2'), true); // el otro equipo sigue ahí

  const { event, payload } = eventos[0];
  assert.equal(event, 'EQUIPO_ELIMINADO');
  assert.equal(payload.severidad, 'WARNING');
  assert.equal(payload.usuario_id, 'admin-1');
  assert.equal(payload.practicasEliminadas, 1);
});

test('editar o borrar un equipo que no existe da NOT_FOUND', async () => {
  const { useCases, eventos } = preparar();

  await assert.rejects(
    () => useCases.actualizarEquipo(admin, { id: 'nada', nombre: 'A', deporte: 'B', categoria: 'MIXTO' }),
    conCodigo('NOT_FOUND')
  );
  await assert.rejects(() => useCases.eliminarEquipo(admin, 'nada'), conCodigo('NOT_FOUND'));
  assert.equal(eventos.length, 0);
});

test('borrar un equipo borra también sus inscripciones, y solo las suyas', async () => {
  const { useCases, eventos, borradas } = preparar();
  await useCases.eliminarEquipo(admin, 'eq-1');
  assert.deepEqual(borradas, ['eq-1']);
  assert.equal(eventos[0].payload.inscripcionesEliminadas, 3);

  await assert.rejects(() => useCases.eliminarEquipo(admin, 'nada'), conCodigo('NOT_FOUND'));
  assert.equal(borradas.length, 1);
});
