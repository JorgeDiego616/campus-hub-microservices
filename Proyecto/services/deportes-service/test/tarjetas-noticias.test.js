// Qué hace este archivo: prueba las tarjetas de noticias de la pestaña NEWS sin prender Mongo
// (las tarjetas viven en memoria) y con un reloj falso que puedo adelantar.
//
// Por qué lo creé: quiero estar seguro de quién puede crear, editar y borrar, de las reglas
// del formulario, del límite de 10 y de que las vencidas ya no salgan.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createTarjetasNoticiasUseCases } from '../src/application/tarjetas-noticias-use-cases.js';
import { MAXIMO_TARJETAS } from '../src/domain/tarjeta-noticia.js';

const HORA = 60 * 60 * 1000;
const admin = { id: 'admin-1', rol: 'ADMIN' };
const coordinador = (id = 'coord-1', permisos = ['ACADEMICO']) => ({ id, rol: 'COORDINADOR', permisos });
const estudiante = { id: 'alu-1', rol: 'ESTUDIANTE' };
const formulario = {
  titulo: 'Inscripciones abiertas',
  descripcion: 'Ya puedes inscribirte a los talleres del semestre.',
  color: 'AZUL',
  duracionHoras: 24
};
const conCodigo = (codigo, patron = /./) => (e) => e.extensions?.code === codigo && patron.test(e.message);

function preparar() {
  let reloj = new Date('2026-12-09T12:00:00.000Z');
  const tarjetas = new Map();
  const eventos = [];
  let siguiente = 1;
  const vigente = (t, ahora) => t.expiraEn.getTime() > ahora.getTime();

  // Hace lo mismo que el repositorio de Mongo, pero en memoria.
  const repository = {
    async listarVigentes(ahora) {
      return [...tarjetas.values()].filter((t) => vigente(t, ahora)).sort((a, b) => b.creadaEn - a.creadaEn);
    },
    async contarVigentes(ahora) { return (await this.listarVigentes(ahora)).length; },
    async buscarVigente(id, ahora) { const t = tarjetas.get(id); return t && vigente(t, ahora) ? { ...t } : null; },
    async crear(datos) { const t = { id: `t-${siguiente++}`, ...datos }; tarjetas.set(t.id, t); return { ...t }; },
    async actualizar(id, cambios) { const t = tarjetas.get(id); if (!t) return null; Object.assign(t, cambios); return { ...t }; },
    async borrar(id) { const t = tarjetas.get(id); tarjetas.delete(id); return t ?? null; }
  };

  const casos = createTarjetasNoticiasUseCases({
    repository,
    eventPublisher: { async publish(tipo, datos) { eventos.push({ tipo, datos }); } },
    ahora: () => new Date(reloj)
  });

  const adelantar = (horas) => { reloj = new Date(reloj.getTime() + horas * HORA); };
  return { casos, eventos, tarjetas, adelantar };
}

test('ADMIN y COORDINADOR con permiso académico crean tarjetas; expiran según la duración', async () => {
  const { casos } = preparar();

  const deAdmin = await casos.crear(admin, { ...formulario, imagenUrl: '  https://ulsa.mx/foto.jpg ' });
  assert.equal(deAdmin.autorId, 'admin-1');
  assert.equal(deAdmin.imagenUrl, 'https://ulsa.mx/foto.jpg');
  assert.equal(deAdmin.expiraEn.getTime() - deAdmin.creadaEn.getTime(), 24 * HORA);
  assert.equal(deAdmin.puedoEditar, true);

  const deCoordinador = await casos.crear(coordinador(), { ...formulario, color: 'CAFE', duracionHoras: 72 });
  assert.equal(deCoordinador.expiraEn.getTime() - deCoordinador.creadaEn.getTime(), 72 * HORA);
  assert.equal(deCoordinador.imagenUrl, '');
});

test('nadie más puede crear: coordinador sin permiso académico, profesor, entrenador ni estudiante', async () => {
  const { casos, tarjetas } = preparar();

  await assert.rejects(casos.crear(coordinador('c-2', ['DEPORTES']), formulario), conCodigo('FORBIDDEN', /academics/));
  await assert.rejects(casos.crear(coordinador('c-3', null), formulario), conCodigo('FORBIDDEN'));
  for (const rol of ['PROFESOR', 'ENTRENADOR', 'ESTUDIANTE']) {
    await assert.rejects(casos.crear({ id: 'x', rol }, formulario), conCodigo('FORBIDDEN'));
  }
  await assert.rejects(casos.crear(null, formulario), conCodigo('UNAUTHENTICATED'));
  assert.equal(tarjetas.size, 0);
});

test('las reglas del formulario', async () => {
  const { casos } = preparar();
  const malos = [
    [{ titulo: 'ab' }, /title/],
    [{ titulo: '      ' }, /title/],
    [{ titulo: 'x'.repeat(61) }, /title/],
    [{ descripcion: 'corta' }, /description/],
    [{ descripcion: 'x'.repeat(301) }, /description/],
    [{ color: 'AMARILLO' }, /color/],
    [{ duracionHoras: 12 }, /24, 48 or 72/],
    [{ duracionHoras: 96 }, /24, 48 or 72/],
    [{ duracionHoras: 36 }, /24, 48 or 72/],
    [{ imagenUrl: 'ftp://foto.jpg' }, /image/],
    [{ imagenUrl: 'https://foto con espacio.jpg' }, /image/]
  ];
  for (const [cambio, patron] of malos) {
    await assert.rejects(casos.crear(admin, { ...formulario, ...cambio }), conCodigo('BAD_USER_INPUT', patron));
  }

  // Los extremos sí pasan y se les quitan los espacios de las orillas.
  const ok = await casos.crear(admin, { ...formulario, titulo: '  abc  ', descripcion: 'x'.repeat(300), duracionHoras: 48 });
  assert.equal(ok.titulo, 'abc');
});

test('no se pueden tener más de 10 vigentes; al expirar una se puede crear otra', async () => {
  const { casos, adelantar } = preparar();

  await casos.crear(admin, formulario); // esta vence a las 24 h
  adelantar(1);
  for (let i = 1; i < MAXIMO_TARJETAS; i += 1) await casos.crear(admin, { ...formulario, duracionHoras: 72 });

  await assert.rejects(casos.crear(admin, formulario), conCodigo('CONFLICT', /10 news cards/));

  adelantar(24); // ya venció la primera
  await casos.crear(admin, formulario);
  assert.equal((await casos.listar(estudiante)).length, MAXIMO_TARJETAS);
});

test('todos los roles ven las tarjetas, las más nuevas primero, y las vencidas ya no salen', async () => {
  const { casos, adelantar } = preparar();
  await casos.crear(admin, { ...formulario, titulo: 'Primera' });
  adelantar(1);
  await casos.crear(admin, { ...formulario, titulo: 'Segunda', duracionHoras: 48 });

  for (const actor of [estudiante, { id: 'p', rol: 'PROFESOR' }, { id: 'e', rol: 'ENTRENADOR' }, coordinador('c-9', [])]) {
    const lista = await casos.listar(actor);
    assert.deepEqual(lista.map((t) => t.titulo), ['Segunda', 'Primera']);
    assert.ok(lista.every((t) => t.puedoEditar === false));
  }

  adelantar(24);
  assert.deepEqual((await casos.listar(estudiante)).map((t) => t.titulo), ['Segunda']);
  await assert.rejects(casos.listar(null), conCodigo('UNAUTHENTICATED'));
});

test('puedoEditar: el ADMIN todas, el coordinador solo las suyas', async () => {
  const { casos } = preparar();
  await casos.crear(admin, { ...formulario, titulo: 'Del admin' });
  await casos.crear(coordinador('c-1'), { ...formulario, titulo: 'Del coord' });

  const deAdmin = Object.fromEntries((await casos.listar(admin)).map((t) => [t.titulo, t.puedoEditar]));
  assert.deepEqual(deAdmin, { 'Del admin': true, 'Del coord': true });

  const deCoord = Object.fromEntries((await casos.listar(coordinador('c-1'))).map((t) => [t.titulo, t.puedoEditar]));
  assert.deepEqual(deCoord, { 'Del admin': false, 'Del coord': true });

  // Si le quitan el permiso académico ya no le salen los botones ni en las suyas.
  const sinPermiso = await casos.listar(coordinador('c-1', []));
  assert.ok(sinPermiso.every((t) => t.puedoEditar === false));
});

test('editar: quien la creó o un ADMIN; la duración se cuenta desde que se creó', async () => {
  const { casos, eventos, adelantar } = preparar();
  const tarjeta = await casos.crear(coordinador('c-1'), formulario);
  adelantar(10);

  await assert.rejects(casos.actualizar(coordinador('c-2'), tarjeta.id, formulario), conCodigo('FORBIDDEN', /created this card/));
  await assert.rejects(casos.actualizar(estudiante, tarjeta.id, formulario), conCodigo('FORBIDDEN'));

  const editada = await casos.actualizar(coordinador('c-1'), tarjeta.id, { ...formulario, titulo: 'Nuevo título', color: 'ROSA', duracionHoras: 48 });
  assert.equal(editada.titulo, 'Nuevo título');
  assert.equal(editada.color, 'ROSA');
  assert.equal(editada.expiraEn.getTime() - tarjeta.creadaEn.getTime(), 48 * HORA);
  assert.equal(editada.autorId, 'c-1');

  const porAdmin = await casos.actualizar(admin, tarjeta.id, { ...formulario, duracionHoras: 72 });
  assert.equal(porAdmin.expiraEn.getTime() - tarjeta.creadaEn.getTime(), 72 * HORA);
  assert.deepEqual(eventos.map((e) => e.tipo), ['TARJETA_NOTICIA_CREADA', 'TARJETA_NOTICIA_ACTUALIZADA', 'TARJETA_NOTICIA_ACTUALIZADA']);
});

test('al editar no se puede poner una duración que ya pasó', async () => {
  const { casos, adelantar } = preparar();
  const tarjeta = await casos.crear(admin, { ...formulario, duracionHoras: 72 });
  adelantar(30);

  await assert.rejects(casos.actualizar(admin, tarjeta.id, formulario), conCodigo('BAD_USER_INPUT', /already passed/));
  // Sigue con su duración de antes.
  assert.equal((await casos.listar(admin))[0].duracionHoras, 72);
});

test('borrar: quien la creó o un ADMIN; luego ya no sale', async () => {
  const { casos, eventos } = preparar();
  const una = await casos.crear(coordinador('c-1'), formulario);
  const otra = await casos.crear(coordinador('c-1'), formulario);

  await assert.rejects(casos.borrar(coordinador('c-2'), una.id), conCodigo('FORBIDDEN'));
  await assert.rejects(casos.borrar(coordinador('c-1', ['DEPORTES']), una.id), conCodigo('FORBIDDEN', /academics/));

  assert.equal((await casos.borrar(coordinador('c-1'), una.id)).id, una.id);
  assert.equal((await casos.borrar(admin, otra.id)).id, otra.id);
  assert.equal((await casos.listar(admin)).length, 0);
  assert.deepEqual(eventos.slice(-2).map((e) => e.tipo), ['TARJETA_NOTICIA_BORRADA', 'TARJETA_NOTICIA_BORRADA']);
});

test('editar o borrar una que no existe o ya venció da NOT_FOUND', async () => {
  const { casos, adelantar } = preparar();
  const tarjeta = await casos.crear(admin, formulario);

  await assert.rejects(casos.actualizar(admin, 'no-existe', formulario), conCodigo('NOT_FOUND'));
  adelantar(24);
  await assert.rejects(casos.actualizar(admin, tarjeta.id, formulario), conCodigo('NOT_FOUND', /expired/));
  await assert.rejects(casos.borrar(admin, tarjeta.id), conCodigo('NOT_FOUND'));
});

test('a auditoría solo va el id, el título y quién lo hizo (sin la descripción)', async () => {
  const { casos, eventos } = preparar();
  const tarjeta = await casos.crear(admin, formulario);

  const { datos } = eventos[0];
  assert.equal(datos.usuario_id, 'admin-1');
  assert.equal(datos.operacion, 'crearTarjetaNoticia');
  assert.equal(datos.id, tarjeta.id);
  assert.equal(datos.titulo, formulario.titulo);
  assert.equal(JSON.stringify(datos).includes(formulario.descripcion), false);
});
