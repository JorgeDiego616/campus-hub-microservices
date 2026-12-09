// Qué hace este archivo: prueba la asignación de carrera a un alumno: quién puede, a quién
// y con qué carreras. No prende Mongo ni usa la red.
//
// Por qué lo creé: de la carrera depende qué horario ve el alumno, así que no cualquiera
// debe poder cambiarla.

import assert from 'node:assert/strict';
import test from 'node:test';

import { AcademicUseCases } from '../src/application/academic-use-cases.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';

const coordinador = { id: 'coord-1', rol: 'COORDINADOR', permisos: ['ACADEMICO'], ip_origen: '189.2.3.4', jti: 'sesion-1' };
const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;

function preparar(perfiles = {}) {
  const eventos = [];
  const tokens = [];
  const useCases = new AcademicUseCases({
    repositories: {
      carreras: {
        async findCatalogo() { return [{ id: 'car-1', nombre: 'Law' }, { id: 'car-2', nombre: 'Nursing' }]; },
        async findAll() { return [...await this.findCatalogo(), { id: 'vieja', nombre: 'Old career' }]; }
      },
      perfiles: {
        async findAll() { return Object.values(perfiles); },
        async findByUser(id) { return perfiles[id] ? { ...perfiles[id] } : null; },
        async asignarCarrera(id, carreraId) {
          perfiles[id] = { semestre: 1, ...perfiles[id], usuarioId: id, carreraId };
          return { ...perfiles[id] };
        }
      }
    },
    buscarEstudiante: async (id, authorization) => {
      tokens.push(authorization);
      return id === 'alumno-1' ? { id, matricula: '20260001', nombre: 'Ana Ruiz' } : null;
    },
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });
  return { useCases, perfiles, eventos, tokens };
}

test('ADMIN y COORDINADOR asignan carrera con su propio token', async () => {
  for (const actor of [coordinador, { id: 'a', rol: 'ADMIN' }]) {
    const { useCases, perfiles, eventos, tokens } = preparar();

    const resultado = await useCases.asignarCarrera(actor, { alumnoId: 'alumno-1', carreraId: 'car-1' }, 'Bearer x');
    assert.deepEqual(resultado, { alumnoId: 'alumno-1', carrera: { id: 'car-1', nombre: 'Law' } });
    assert.equal(perfiles['alumno-1'].carreraId, 'car-1');
    assert.deepEqual(tokens, ['Bearer x']);
    assert.equal(eventos[0].event, 'CARRERA_ASIGNADA');
    assert.equal(eventos[0].payload.usuario_id, actor.id);
    assert.equal(eventos[0].payload.metadata.carrera_anterior, null);
  }
});

test('se puede cambiar la carrera, y la auditoría guarda la anterior', async () => {
  const { useCases, perfiles, eventos } = preparar({ 'alumno-1': { usuarioId: 'alumno-1', carreraId: 'car-1', semestre: 5 } });

  await useCases.asignarCarrera(coordinador, { alumnoId: 'alumno-1', carreraId: 'car-2' });
  assert.equal(perfiles['alumno-1'].carreraId, 'car-2');
  assert.equal(perfiles['alumno-1'].semestre, 5);
  assert.equal(eventos[0].payload.metadata.carrera_anterior, 'car-1');
  assert.equal(eventos[0].payload.metadata.carrera_nueva, 'car-2');
});

test('los demás roles no pueden, ni el alumno a sí mismo', async () => {
  const { useCases, perfiles, tokens } = preparar();
  const datos = { alumnoId: 'alumno-1', carreraId: 'car-1' };

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    await assert.rejects(() => useCases.asignarCarrera({ id: 'alumno-1', rol }, datos), conCodigo('FORBIDDEN'), rol);
  }
  await assert.rejects(() => useCases.asignarCarrera(null, datos), conCodigo('UNAUTHENTICATED'));
  assert.deepEqual(perfiles, {});
  assert.equal(tokens.length, 0);
});

test('si la carrera o el alumno no existen, no guarda nada', async () => {
  const { useCases, perfiles, eventos } = preparar();

  for (const datos of [{ alumnoId: 'alumno-1', carreraId: 'vieja' }, { alumnoId: 'profe-1', carreraId: 'car-1' }]) {
    await assert.rejects(() => useCases.asignarCarrera(coordinador, datos), conCodigo('NOT_FOUND'));
  }
  assert.deepEqual(perfiles, {});
  assert.equal(eventos.length, 0);
});

test('carrerasDeAlumnos trae la carrera de cada alumno, aunque sea una vieja', async () => {
  const { useCases } = preparar({
    a: { usuarioId: 'a', carreraId: 'car-1' },
    b: { usuarioId: 'b', carreraId: 'vieja' },
    c: { usuarioId: 'c', carreraId: 'borrada' }
  });

  const lista = await useCases.carrerasDeAlumnos(coordinador);
  assert.deepEqual(lista.map(({ alumnoId, carrera }) => [alumnoId, carrera.nombre]), [['a', 'Law'], ['b', 'Old career']]);

  for (const rol of ['ENTRENADOR', 'PROFESOR', 'BECARIO', 'ESTUDIANTE']) {
    await assert.rejects(() => useCases.carrerasDeAlumnos({ id: 'a', rol }), conCodigo('FORBIDDEN'), rol);
  }
  await assert.rejects(() => useCases.carrerasDeAlumnos(null), conCodigo('UNAUTHENTICATED'));
});

test('el cliente manda el token a seguridad y avisa si no contesta', async () => {
  let enviado;
  const responde = (cuerpo) => async (url, opciones) => { enviado = opciones; return { json: async () => cuerpo }; };
  const cliente = (peticion) => createSeguridadClient({ url: 'http://x/', peticion });

  const estudiante = { id: 'a', matricula: '20260001', nombre: 'Ana' };
  assert.deepEqual(await cliente(responde({ data: { estudiante } })).buscarEstudiante('a', 'Bearer x'), estudiante);
  assert.equal(enviado.headers.authorization, 'Bearer x');
  assert.deepEqual(JSON.parse(enviado.body).variables, { id: 'a' });
  assert.equal(await cliente(responde({ data: { estudiante: null } })).buscarEstudiante('b'), null);

  const profesores = [{ id: 'p', nombre: 'Luis' }];
  assert.deepEqual(await cliente(responde({ data: { profesores } })).buscarProfesor('p', 'Bearer y'), profesores[0]);
  assert.equal(enviado.headers.authorization, 'Bearer y');
  assert.equal(await cliente(responde({ data: { profesores } })).buscarProfesor('otro'), null);

  const fallas = [responde({ errors: [{ message: 'no' }] }), responde({}), async () => { throw new Error('apagado'); }];
  for (const falla of fallas) {
    await assert.rejects(() => cliente(falla).buscarEstudiante('a'), conCodigo('SERVICE_UNAVAILABLE'));
    await assert.rejects(() => cliente(falla).buscarProfesor('p'), conCodigo('SERVICE_UNAVAILABLE'));
  }
});
