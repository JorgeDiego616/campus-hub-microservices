// Qué hace este archivo: prueba los partidos sencillos de la app (encuentros) sin prender Mongo
// (equipos y partidos viven en memoria) y con un reloj falso que puedo adelantar.
//
// Por qué lo creé: quiero estar seguro de quién puede manejarlos, de que solo se enfrenten
// equipos del mismo deporte y categoría, de que el estado cambie solo con la hora y de que el
// score no se vea hasta que lo finalicen.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createEncuentrosUseCases } from '../src/application/encuentros-use-cases.js';

const HORA = 60 * 60 * 1000;
const INICIO_RELOJ = new Date('2026-12-09T12:00:00.000Z');
const enHoras = (horas) => new Date(INICIO_RELOJ.getTime() + horas * HORA).toISOString();

const admin = { id: 'admin-1', rol: 'ADMIN' };
const coordinador = (permisos = ['DEPORTES'], id = 'coord-1') => ({ id, rol: 'COORDINADOR', permisos });
const estudiante = { id: 'alu-1', rol: 'ESTUDIANTE' };
const conCodigo = (codigo, patron = /./) => (e) => e.extensions?.code === codigo && patron.test(e.message);

const formulario = { equipoLocalId: 'halcones', equipoVisitanteId: 'linces', iniciaEn: enHoras(2) };

function preparar() {
  let reloj = new Date(INICIO_RELOJ);
  const equipos = new Map(Object.entries({
    halcones: { id: 'halcones', nombre: 'Halcones', deporte: 'Fútbol', categoria: 'VARONIL' },
    linces: { id: 'linces', nombre: 'Linces', deporte: ' futbol ', categoria: 'VARONIL' },
    pumas: { id: 'pumas', nombre: 'Pumas', deporte: 'Fútbol', categoria: 'FEMENIL' },
    aguilas: { id: 'aguilas', nombre: 'Águilas', deporte: 'Básquetbol', categoria: 'VARONIL' }
  }));
  const guardados = new Map();
  const eventos = [];
  let siguiente = 1;

  // Hace lo mismo que el repositorio de Mongo, incluidos los filtros por finalizadoEn.
  const repository = {
    async listar() { return [...guardados.values()].map((e) => ({ ...e })).sort((a, b) => a.iniciaEn - b.iniciaEn); },
    async buscar(id) { return guardados.has(id) ? { ...guardados.get(id) } : null; },
    async crear(datos) {
      const e = { id: `en-${siguiente++}`, finalizadoEn: null, finalizadoPor: null, marcadorLocal: null, marcadorVisitante: null, ...datos };
      guardados.set(e.id, e);
      return { ...e };
    },
    async actualizarSinTerminar(id, cambios) {
      const e = guardados.get(id);
      if (!e || e.finalizadoEn) return null;
      Object.assign(e, cambios);
      return { ...e };
    },
    async finalizar(id, datos) { return this.actualizarSinTerminar(id, datos); },
    async corregirMarcador(id, marcador) {
      const e = guardados.get(id);
      if (!e || !e.finalizadoEn) return null;
      Object.assign(e, marcador);
      return { ...e };
    },
    async borrar(id) { const e = guardados.get(id); guardados.delete(id); return e ?? null; }
  };

  const casos = createEncuentrosUseCases({
    repository,
    equipoRepository: { async findById(id) { return equipos.get(id) ?? null; } },
    eventPublisher: { async publish(tipo, datos) { eventos.push({ tipo, datos }); } },
    ahora: () => new Date(reloj)
  });

  const adelantar = (horas) => { reloj = new Date(reloj.getTime() + horas * HORA); };
  return { casos, eventos, guardados, equipos, adelantar };
}

test('ADMIN y COORDINADOR con permiso de deportes crean partidos', async () => {
  const { casos } = preparar();

  const deAdmin = await casos.crear(admin, formulario);
  assert.equal(deAdmin.estado, 'PROGRAMADO');
  assert.equal(deAdmin.deporte, 'Fútbol');
  assert.equal(deAdmin.categoria, 'VARONIL');
  assert.equal(deAdmin.creadoPor, 'admin-1');
  assert.equal(deAdmin.marcadorLocal, null);

  const deCoordinador = await casos.crear(coordinador(), { ...formulario, iniciaEn: enHoras(5) });
  assert.equal(deCoordinador.estado, 'PROGRAMADO');
});

test('nadie más puede crear, editar, finalizar ni borrar', async () => {
  const { casos } = preparar();
  const partido = await casos.crear(admin, formulario);

  const sinPermiso = [coordinador(['ACADEMICO']), coordinador(null), estudiante, { id: 'p', rol: 'PROFESOR' }, { id: 'e', rol: 'ENTRENADOR' }];
  for (const actor of sinPermiso) {
    await assert.rejects(casos.crear(actor, formulario), conCodigo('FORBIDDEN'));
    await assert.rejects(casos.actualizar(actor, partido.id, formulario), conCodigo('FORBIDDEN'));
    await assert.rejects(casos.finalizar(actor, partido.id, 1, 0), conCodigo('FORBIDDEN'));
    await assert.rejects(casos.borrar(actor, partido.id), conCodigo('FORBIDDEN'));
  }
  await assert.rejects(casos.crear(coordinador(['ACADEMICO']), formulario), conCodigo('FORBIDDEN', /sports/));
  await assert.rejects(casos.crear(null, formulario), conCodigo('UNAUTHENTICATED'));
});

test('solo equipos distintos, del mismo deporte y de la misma categoría', async () => {
  const { casos } = preparar();

  await assert.rejects(casos.crear(admin, { ...formulario, equipoVisitanteId: 'halcones' }), conCodigo('BAD_USER_INPUT', /two different/));
  await assert.rejects(casos.crear(admin, { ...formulario, equipoVisitanteId: 'aguilas' }), conCodigo('BAD_USER_INPUT', /same sport/));
  await assert.rejects(casos.crear(admin, { ...formulario, equipoVisitanteId: 'pumas' }), conCodigo('BAD_USER_INPUT', /same category/));
  await assert.rejects(casos.crear(admin, { ...formulario, equipoVisitanteId: 'no-existe' }), conCodigo('NOT_FOUND', /team/));
  await assert.rejects(casos.crear(admin, { ...formulario, equipoLocalId: '' }), conCodigo('BAD_USER_INPUT', /home/));

  // "Fútbol" y " futbol " cuentan como el mismo deporte.
  assert.equal((await casos.crear(admin, formulario)).estado, 'PROGRAMADO');
});

test('la fecha tiene que traer hora y ser a futuro', async () => {
  const { casos } = preparar();

  for (const iniciaEn of ['2026-12-12', 'mañana', '', enHoras(-1), enHoras(0)]) {
    await assert.rejects(casos.crear(admin, { ...formulario, iniciaEn }), conCodigo('BAD_USER_INPUT'), iniciaEn);
  }
});

test('el estado cambia solo con la hora: programado, en vivo y finalizado', async () => {
  const { casos, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario); // empieza en 2 h

  assert.equal((await casos.listar(estudiante))[0].estado, 'PROGRAMADO');
  adelantar(2);
  assert.equal((await casos.listar(estudiante))[0].estado, 'EN_VIVO');
  adelantar(1);
  await casos.finalizar(coordinador(), partido.id, 3, 1);
  assert.equal((await casos.listar(estudiante))[0].estado, 'FINALIZADO');
});

test('el score no se ve hasta que se finaliza, y se guarda la hora en que se presionó el botón', async () => {
  const { casos, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario);
  adelantar(2.5);

  const finalizado = await casos.finalizar(admin, partido.id, 2, 2);
  assert.deepEqual([finalizado.marcadorLocal, finalizado.marcadorVisitante], [2, 2]);
  assert.equal(finalizado.finalizadoEn.toISOString(), enHoras(2.5));
  assert.equal(finalizado.finalizadoPor, 'admin-1');

  const [visto] = await casos.listar(estudiante);
  assert.deepEqual([visto.marcadorLocal, visto.marcadorVisitante], [2, 2]);
});

test('antes de finalizar el score sale en null aunque esté guardado en la base', async () => {
  const { casos, guardados, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario);
  // Por si alguien lo escribe directo en la base: igual no lo enseño.
  Object.assign(guardados.get(partido.id), { marcadorLocal: 5, marcadorVisitante: 0 });

  for (const horas of [0, 3]) {
    adelantar(horas);
    const [visto] = await casos.listar(estudiante);
    assert.deepEqual([visto.estado !== 'FINALIZADO', visto.marcadorLocal, visto.marcadorVisitante], [true, null, null]);
  }
});

test('solo se finaliza cuando ya está en vivo, una sola vez y con un score válido', async () => {
  const { casos, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario);

  await assert.rejects(casos.finalizar(admin, partido.id, 1, 0), conCodigo('CONFLICT', /not started/));
  adelantar(2);
  for (const [local, visitante] of [[-1, 0], [1.5, 0], [1000, 0], [null, 0], [0, '2']]) {
    await assert.rejects(casos.finalizar(admin, partido.id, local, visitante), conCodigo('BAD_USER_INPUT', /score/));
  }

  await casos.finalizar(coordinador(), partido.id, 1, 0);
  await assert.rejects(casos.finalizar(admin, partido.id, 4, 4), conCodigo('CONFLICT', /already finished/));
  await assert.rejects(casos.finalizar(admin, 'no-existe', 1, 0), conCodigo('NOT_FOUND'));
});

test('cualquier gestor puede editar el partido de otro mientras no termine', async () => {
  const { casos, eventos, adelantar } = preparar();
  const partido = await casos.crear(coordinador(['DEPORTES'], 'coord-1'), formulario);

  const editado = await casos.actualizar(coordinador(['DEPORTES'], 'coord-2'), partido.id, {
    equipoLocalId: 'linces', equipoVisitanteId: 'halcones', iniciaEn: enHoras(4)
  });
  assert.equal(editado.equipoLocalId, 'linces');
  assert.equal(editado.iniciaEn.toISOString(), enHoras(4));
  assert.equal(editado.creadoPor, 'coord-1');

  // Ya en vivo se puede corregir un equipo sin tocar la hora, pero no poner una hora pasada.
  adelantar(5);
  const enVivo = await casos.actualizar(admin, partido.id, { ...formulario, iniciaEn: enHoras(4) });
  assert.equal(enVivo.estado, 'EN_VIVO');
  await assert.rejects(casos.actualizar(admin, partido.id, { ...formulario, iniciaEn: enHoras(3) }), conCodigo('BAD_USER_INPUT', /future/));

  // Y las mismas reglas de equipos.
  await assert.rejects(casos.actualizar(admin, partido.id, { ...formulario, equipoVisitanteId: 'pumas', iniciaEn: enHoras(4) }), conCodigo('BAD_USER_INPUT', /category/));
  assert.deepEqual(eventos.map((e) => e.tipo), ['ENCUENTRO_CREADO', 'ENCUENTRO_ACTUALIZADO', 'ENCUENTRO_ACTUALIZADO']);
});

test('ya finalizado no se editan equipos ni fecha, pero sí se corrige el score', async () => {
  const { casos, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario);

  await assert.rejects(casos.corregirMarcador(admin, partido.id, 1, 1), conCodigo('CONFLICT', /not finished/));
  adelantar(3);
  const finalizado = await casos.finalizar(admin, partido.id, 1, 0);

  await assert.rejects(casos.actualizar(admin, partido.id, { ...formulario, iniciaEn: enHoras(10) }), conCodigo('CONFLICT', /correct its score/));

  adelantar(1);
  const corregido = await casos.corregirMarcador(coordinador(), partido.id, 2, 0);
  assert.deepEqual([corregido.marcadorLocal, corregido.marcadorVisitante], [2, 0]);
  // La hora en que terminó no cambia al corregir.
  assert.equal(corregido.finalizadoEn.getTime(), finalizado.finalizadoEn.getTime());
  await assert.rejects(casos.corregirMarcador(admin, partido.id, -3, 0), conCodigo('BAD_USER_INPUT'));
});

test('se puede borrar en cualquier estado y luego ya no sale', async () => {
  const { casos, eventos, adelantar } = preparar();
  const programado = await casos.crear(admin, formulario);
  const otro = await casos.crear(admin, { ...formulario, iniciaEn: enHoras(1) });
  adelantar(1.5);
  await casos.finalizar(admin, otro.id, 0, 0);

  assert.equal((await casos.borrar(coordinador(), programado.id)).id, programado.id);
  assert.equal((await casos.borrar(admin, otro.id)).id, otro.id);
  assert.equal((await casos.listar(estudiante)).length, 0);
  await assert.rejects(casos.borrar(admin, programado.id), conCodigo('NOT_FOUND'));
  assert.equal(eventos.at(-1).tipo, 'ENCUENTRO_BORRADO');
});

test('todos los roles ven la lista, el más próximo primero', async () => {
  const { casos } = preparar();
  await casos.crear(admin, { ...formulario, iniciaEn: enHoras(10) });
  await casos.crear(admin, { ...formulario, iniciaEn: enHoras(3) });

  for (const actor of [estudiante, { id: 'p', rol: 'PROFESOR' }, { id: 'e', rol: 'ENTRENADOR' }, coordinador([])]) {
    const lista = await casos.listar(actor);
    assert.deepEqual(lista.map((e) => e.iniciaEn.toISOString()), [enHoras(3), enHoras(10)]);
  }
  await assert.rejects(casos.listar(null), conCodigo('UNAUTHENTICATED'));
});

test('a auditoría van los ids y el score solo cuando se finaliza o corrige', async () => {
  const { casos, eventos, adelantar } = preparar();
  const partido = await casos.crear(admin, formulario);
  adelantar(3);
  await casos.finalizar(admin, partido.id, 4, 2);

  const [creado, finalizado] = eventos;
  assert.equal(creado.datos.usuario_id, 'admin-1');
  assert.equal(creado.datos.id, partido.id);
  assert.equal(creado.datos.marcadorLocal, undefined);
  assert.equal(finalizado.tipo, 'ENCUENTRO_FINALIZADO');
  assert.deepEqual([finalizado.datos.marcadorLocal, finalizado.datos.marcadorVisitante], [4, 2]);
});
