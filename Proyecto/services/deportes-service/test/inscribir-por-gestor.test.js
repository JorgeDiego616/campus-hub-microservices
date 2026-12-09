// Qué hace este archivo: prueba que un ADMIN o un COORDINADOR con permiso de deportes
// pueda inscribir y dar de baja a otro alumno, y que nadie más pueda. No prende Mongo
// (los datos viven en memoria), igual que inscribirse.test.js.
//
// Por qué lo creé: antes solo el propio estudiante se podía inscribir. Ahora el gestor
// también puede, y quiero estar seguro de que respeta lo mismo que el alumno (cupo,
// matrícula real, carrera del catálogo, no repetir) y de que no se le abre a otros roles.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createInscripcionesUseCases } from '../src/application/inscripciones-use-cases.js';
import { createSeguridadClient } from '../src/infrastructure/seguridad-client.js';

const formulario = {
  nombre: 'Ana', apellido: 'Núñez', matricula: '260001', carrera: 'Software Engineering', semestre: 7
};
const admin = { id: 'admin-1', rol: 'ADMIN' };
const coordinador = (permisos) => ({ id: 'coord-1', rol: 'COORDINADOR', permisos });
const conCodigo = (codigo, patron = /./) => (e) => e.extensions?.code === codigo && patron.test(e.message);

function preparar({
  cupo = 2,
  // Solo alumno-1 es un estudiante activo; para los demás seguridad regresa null.
  buscarMatriculaDeEstudiante = async (alumnoId) => (alumnoId === 'alumno-1' ? '260001' : null),
  listarCarreras = async () => ['Nursing', 'Software Engineering']
} = {}) {
  const eventos = [];
  const equipos = new Map([['eq-1', { id: 'eq-1', nombre: 'Halcones', cupo, inscritos: 0 }]]);
  const guardadas = new Map();
  const preguntas = [];

  const repositories = {
    equipoRepository: {
      async findById(id) { return equipos.get(id) ?? null; },
      async reservarLugar(id) {
        const equipo = equipos.get(id);
        if (!equipo || equipo.inscritos >= equipo.cupo) return null;
        equipo.inscritos += 1;
        return equipo;
      },
      async liberarLugar(id) { equipos.get(id).inscritos -= 1; }
    },
    inscripcionRepository: {
      async findByEquipoYUsuario(equipoId, usuarioId) { return guardadas.get(`${equipoId}/${usuarioId}`) ?? null; },
      async create(datos) {
        const clave = `${datos.equipoId}/${datos.usuarioId}`;
        if (guardadas.has(clave)) return null;
        guardadas.set(clave, datos);
        return { id: clave, ...datos };
      },
      async deleteByEquipoYUsuario(equipoId, usuarioId) {
        const clave = `${equipoId}/${usuarioId}`;
        const borrada = guardadas.get(clave);
        guardadas.delete(clave);
        return borrada ? { id: clave, ...borrada } : null;
      }
    }
  };

  const casos = createInscripcionesUseCases({
    repositories,
    buscarMatricula: async () => { throw new Error('el gestor no debe usar buscarMatricula'); },
    buscarMatriculaDeEstudiante: async (...datos) => { preguntas.push(datos); return buscarMatriculaDeEstudiante(...datos); },
    listarCarreras,
    eventPublisher: { async publish(event, payload) { eventos.push({ event, payload }); } }
  });

  return {
    equipos, guardadas, eventos, preguntas,
    inscribir: (actor, alumnoId = 'alumno-1', cambios = {}) =>
      casos.inscribirAlumno(actor, { equipoId: 'eq-1', alumnoId, ...formulario, ...cambios }, 'Bearer gestor'),
    darDeBaja: (actor, alumnoId = 'alumno-1') => casos.darDeBajaAlumno(actor, 'eq-1', alumnoId)
  };
}

test('el ADMIN inscribe a un alumno: se guarda a nombre del alumno y ocupa un lugar', async () => {
  const { inscribir, equipos, preguntas } = preparar();
  const inscripcion = await inscribir(admin);

  assert.deepEqual(inscripcion, { id: 'eq-1/alumno-1', equipoId: 'eq-1', usuarioId: 'alumno-1', ...formulario });
  assert.equal(equipos.get('eq-1').inscritos, 1);
  // Le pregunta a seguridad por ese alumno con el token del gestor.
  assert.deepEqual(preguntas, [['alumno-1', 'Bearer gestor']]);
});

test('el COORDINADOR con permiso de deportes también puede', async () => {
  for (const permisos of [['DEPORTES'], ['DEPORTES', 'ACADEMICO']]) {
    const { inscribir } = preparar();
    assert.equal((await inscribir(coordinador(permisos))).usuarioId, 'alumno-1');
  }
});

test('nadie más puede inscribir a otro, y no se ocupa lugar', async () => {
  const sinPermiso = [
    coordinador(undefined), coordinador([]), coordinador(['ACADEMICO']),
    ...['ENTRENADOR', 'PROFESOR', 'ESTUDIANTE'].map((rol) => ({ id: 'x', rol }))
  ];
  for (const actor of sinPermiso) {
    const { inscribir, equipos, preguntas } = preparar();
    await assert.rejects(() => inscribir(actor), conCodigo('FORBIDDEN'));
    assert.equal(equipos.get('eq-1').inscritos, 0);
    assert.equal(preguntas.length, 0); // ni siquiera le pregunta a seguridad
  }
  await assert.rejects(() => preparar().inscribir(null), conCodigo('UNAUTHENTICATED'));
});

test('si el alumno no existe o no es estudiante activo: NOT_FOUND sin ocupar lugar', async () => {
  const { inscribir, equipos } = preparar();
  await assert.rejects(() => inscribir(admin, 'alumno-9'), conCodigo('NOT_FOUND', /does not exist or is not active/));
  assert.equal(equipos.get('eq-1').inscritos, 0);
});

test('la matrícula tiene que ser la de ese alumno y la carrera del catálogo', async () => {
  const { inscribir, equipos } = preparar();
  await assert.rejects(() => inscribir(admin, 'alumno-1', { matricula: '269999' }), conCodigo('BAD_USER_INPUT', /student's account/));
  await assert.rejects(() => inscribir(admin, 'alumno-1', { carrera: 'Magic' }), conCodigo('BAD_USER_INPUT', /career/));
  await assert.rejects(() => inscribir(admin, 'alumno-1', { matricula: '123' }), conCodigo('BAD_USER_INPUT', /4 to 6 digits/));
  assert.equal(equipos.get('eq-1').inscritos, 0);
});

test('no se inscribe dos veces y respeta el cupo', async () => {
  const { inscribir, equipos } = preparar({ cupo: 1, buscarMatriculaDeEstudiante: async () => '260001' });
  await inscribir(admin, 'alumno-1');
  await assert.rejects(() => inscribir(admin, 'alumno-1'), conCodigo('CONFLICT', /already enrolled/));
  await assert.rejects(() => inscribir(admin, 'alumno-2'), conCodigo('CONFLICT'));
  assert.equal(equipos.get('eq-1').inscritos, 1);
});

test('dar de baja a un alumno libera su lugar y regresa el equipo', async () => {
  const { inscribir, darDeBaja, equipos, guardadas } = preparar();
  await inscribir(admin);

  const equipo = await darDeBaja(coordinador(['DEPORTES']));
  assert.equal(equipo.inscritos, 0);
  assert.equal(guardadas.size, 0);
  assert.equal(equipos.get('eq-1').inscritos, 0);

  // Si ya no estaba, no libera otro lugar.
  await assert.rejects(() => darDeBaja(admin), conCodigo('NOT_FOUND', /not enrolled/));
  assert.equal(equipos.get('eq-1').inscritos, 0);
});

test('dar de baja a otro tampoco lo pueden los demás roles', async () => {
  const { inscribir, darDeBaja, equipos } = preparar();
  await inscribir(admin);
  for (const actor of [coordinador(['ACADEMICO']), { id: 'x', rol: 'ENTRENADOR' }, { id: 'alumno-2', rol: 'ESTUDIANTE' }]) {
    await assert.rejects(() => darDeBaja(actor), conCodigo('FORBIDDEN'));
  }
  assert.equal(equipos.get('eq-1').inscritos, 1);
});

test('la auditoría dice qué gestor fue y a qué alumno, sin datos personales', async () => {
  const { inscribir, darDeBaja, eventos } = preparar();
  await inscribir(admin);
  await darDeBaja(admin);

  assert.deepEqual(eventos.map(({ event, payload }) => [event, payload.operacion, payload.alumnoId]), [
    ['INSCRIPCION_EQUIPO_CREADA', 'inscribirAlumnoEnEquipo', 'alumno-1'],
    ['INSCRIPCION_EQUIPO_CANCELADA', 'darDeBajaAlumnoDeEquipo', 'alumno-1']
  ]);
  assert.doesNotMatch(JSON.stringify(eventos), /260001|Núñez/);
});

test('buscarMatriculaDeEstudiante usa estudiante(id) con el token del gestor', async () => {
  const enviados = [];
  const peticion = (data) => async (url, { headers, body }) => {
    enviados.push({ headers, ...JSON.parse(body) });
    return { async json() { return { data }; } };
  };

  const cliente = createSeguridadClient({ url: 'http://seguridad/', peticion: peticion({ estudiante: { matricula: '260001' } }) });
  assert.equal(await cliente.buscarMatriculaDeEstudiante('alumno-1', 'Bearer gestor'), '260001');
  assert.match(enviados[0].query, /estudiante\(id: \$id\)/);
  assert.equal(enviados[0].headers.authorization, 'Bearer gestor');
  assert.deepEqual(enviados[0].variables, { id: 'alumno-1' });

  const vacio = createSeguridadClient({ url: 'http://seguridad/', peticion: peticion({ estudiante: null }) });
  assert.equal(await vacio.buscarMatriculaDeEstudiante('alumno-9', 'Bearer gestor'), null);
});
