// QuÃ© hace este archivo: prueba los permisos de los coordinadores sin prender las bases.
//
// Por quÃ© lo creÃ©: si esto falla, alguien podrÃ­a manejar deportes o acadÃ©mico sin permiso.
import test from 'node:test';
import assert from 'node:assert/strict';

import { CoordinadoresUseCases } from '../src/application/coordinadores-use-cases.js';
import { loQueManeja, permisosDe } from '../src/domain/permisos.js';
import { GRAPHQL_ACCESS, GRAPHQL_OPERATIONS, PERMISSION_ACCESS } from '../src/infrastructure/neo4j-routes.js';
import { UsuarioModel } from '../src/infrastructure/mongoose-models.js';
import { upsertUserGraph } from '../src/infrastructure/neo4j-users.js';

test('un coordinador tiene solo los permisos que le dieron', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['ACADEMICO'] }), ['ACADEMICO']);
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['ACADEMICO', 'DEPORTES'] }), ['DEPORTES', 'ACADEMICO']);
});

test('un coordinador que no tiene el campo empieza sin permisos', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR' }), []);
  assert.deepEqual([...new UsuarioModel({ rol: 'COORDINADOR' }).permisos], []);
});

test('los permisos no cuentan si no es coordinador', () => {
  for (const rol of ['ADMIN', 'PROFESOR', 'ENTRENADOR', 'ESTUDIANTE']) {
    assert.deepEqual(permisosDe({ rol, permisos: ['DEPORTES', 'ACADEMICO'] }), []);
  }
});

test('el ADMIN maneja todo, el coordinador lo que le dieron y los demÃ¡s nada', () => {
  assert.deepEqual(loQueManeja({ rol: 'ADMIN' }), ['DEPORTES', 'ACADEMICO']);
  assert.deepEqual(loQueManeja({ rol: 'COORDINADOR', permisos: ['DEPORTES'] }), ['DEPORTES']);
  assert.deepEqual(loQueManeja({ rol: 'PROFESOR', permisos: ['DEPORTES'] }), []);
});

test('mis permisos salen de MongoDB y no del token', async () => {
  const repositorio = { buscar: async (id) => (id === 'c1' ? { rol: 'COORDINADOR', permisos: ['ACADEMICO'] } : null) };
  const casos = new CoordinadoresUseCases({ repositorio });

  assert.deepEqual(await casos.misPermisos({ id: 'c1', rol: 'ADMIN' }), ['ACADEMICO']);
  assert.deepEqual(await casos.misPermisos({ id: 'borrado', rol: 'ADMIN' }), []);
  await assert.rejects(casos.misPermisos(null), (error) => error.extensions?.code === 'UNAUTHENTICATED');
});

test('un permiso inventado no cuenta ni se puede guardar', () => {
  assert.deepEqual(permisosDe({ rol: 'COORDINADOR', permisos: ['TODO'] }), []);

  const error = new UsuarioModel({ rol: 'COORDINADOR', permisos: ['TODO'] }).validateSync();
  assert.ok(error.errors['permisos.0']);
});

test('en Neo4j primero se quitan los permisos viejos y luego se ponen los nuevos', async () => {
  const consultas = [];
  const tx = { run: async (cypher, params) => consultas.push({ cypher, params }) };
  const driver = { session: () => ({ executeWrite: (accion) => accion(tx), close: async () => {} }) };

  await upsertUserGraph(driver, { _id: 'u1', rol: 'COORDINADOR', permisos: ['DEPORTES'] });

  const [quitar, poner] = consultas.filter(({ cypher }) => cypher.includes('HAS_PERMISSION'));
  assert.match(quitar.cypher, /DELETE/);
  assert.match(poner.cypher, /MERGE/);
  assert.deepEqual(poner.params, { id: 'u1', permisos: ['DEPORTES'] });
});

// ---------------- El ADMIN da y quita permisos ----------------

const admin = { id: 'a1', rol: 'ADMIN' };

// Un MongoDB y un Neo4j de mentiras, con una coordinadora que ya maneja deportes.
function preparar({ neo4jCaido = false } = {}) {
  const guardado = { _id: 'c1', nombre: 'Ana', apellido: 'Ruiz', rol: 'COORDINADOR', permisos: ['DEPORTES'] };
  const neo4j = [];
  const eventos = [];

  const repositorio = {
    listar: async () => [guardado],
    cambiarPermisos: async (id, permisos) => {
      if (id !== 'c1') return null;
      const antes = { ...guardado };
      guardado.permisos = permisos;
      return antes;
    }
  };
  const copiarANeo4j = async (usuario) => {
    if (neo4jCaido) throw new Error('caÃ­do');
    neo4j.push(usuario.permisos);
  };

  const casos = new CoordinadoresUseCases({ repositorio, copiarANeo4j });
  const cambiar = (permisos, { actor = admin, id = 'c1' } = {}) =>
    casos.cambiarPermisos(actor, id, permisos, (evento) => eventos.push(evento));
  return { casos, cambiar, guardado, neo4j, eventos };
}

const conCodigo = (codigo) => (error) => error.extensions?.code === codigo;

test('el ADMIN ve a los coordinadores con sus permisos', async () => {
  assert.deepEqual(await preparar().casos.listar(admin), [{ id: 'c1', nombre: 'Ana Ruiz', permisos: ['DEPORTES'] }]);
});

test('solo el ADMIN ve a los coordinadores y les cambia permisos', async () => {
  for (const rol of ['COORDINADOR', 'PROFESOR', 'ENTRENADOR', 'ESTUDIANTE']) {
    const { casos, cambiar, guardado } = preparar();
    // El id es el de la coordinadora: ni a ella misma se los puede dar.
    const actor = { id: 'c1', rol };
    await assert.rejects(casos.listar(actor), conCodigo('FORBIDDEN'));
    await assert.rejects(cambiar(['ACADEMICO'], { actor }), conCodigo('FORBIDDEN'));
    assert.deepEqual(guardado.permisos, ['DEPORTES']);
  }
  await assert.rejects(preparar().cambiar([], { actor: null }), conCodigo('UNAUTHENTICATED'));
});

test('los permisos nuevos reemplazan a los anteriores, sin repetirse', async () => {
  const { cambiar, guardado, neo4j, eventos } = preparar();

  const coordinadora = await cambiar(['ACADEMICO', 'ACADEMICO']);

  assert.deepEqual(coordinadora, { id: 'c1', nombre: 'Ana Ruiz', permisos: ['ACADEMICO'] });
  assert.deepEqual(guardado.permisos, ['ACADEMICO']);
  assert.deepEqual(neo4j, [['ACADEMICO']]);
  assert.deepEqual(eventos, [{ usuarioAfectado: 'c1', anteriores: ['DEPORTES'], nuevos: ['ACADEMICO'] }]);
});

test('con una lista vacÃ­a se queda sin permisos', async () => {
  const { cambiar, guardado } = preparar();
  assert.deepEqual((await cambiar([])).permisos, []);
  assert.deepEqual(guardado.permisos, []);
});

test('si queda igual no se audita', async () => {
  const { cambiar, eventos } = preparar();
  await cambiar(['DEPORTES']);
  assert.equal(eventos.length, 0);
});

test('si no existe o no es coordinador: NOT_FOUND', async () => {
  const { cambiar, neo4j, eventos } = preparar();
  await assert.rejects(cambiar(['DEPORTES'], { id: 'otro' }), conCodigo('NOT_FOUND'));
  assert.equal(neo4j.length + eventos.length, 0);
});

test('si Neo4j falla, MongoDB se queda como estaba', async () => {
  const { cambiar, guardado, eventos } = preparar({ neo4jCaido: true });
  await assert.rejects(cambiar(['ACADEMICO']), conCodigo('SERVICE_UNAVAILABLE'));
  assert.deepEqual(guardado.permisos, ['DEPORTES']);
  assert.equal(eventos.length, 0);
});

test('dos cambios a la vez dejan lo mismo en MongoDB y en Neo4j', async () => {
  const { cambiar, guardado, neo4j } = preparar();
  await Promise.all([cambiar(['ACADEMICO']), cambiar([]), cambiar(['DEPORTES', 'ACADEMICO'])]);
  assert.deepEqual(neo4j.at(-1), guardado.permisos);
});

// ---------------- QuÃ© da cada permiso ----------------

test('el rol COORDINADOR solo da crear eventos y escanear sus QR; lo demÃ¡s necesita permiso', () => {
  const delRol = GRAPHQL_ACCESS.filter(({ role }) => role === 'COORDINADOR').map(({ path }) => path);
  assert.deepEqual(delRol, [
    'gql:crearActividad', 'gql:actualizarActividad', 'gql:cambiarEstadoActividad', 'gql:registrarHorasBecarias', 'gql:asignarBeneficiarioBeca', 'gql:crearEvento', 'gql:actualizarEvento', 'gql:cancelarEvento', 'gql:registrarAcceso',
    'gql:crearTorneo', 'gql:actualizarTorneo', 'gql:cambiarEstadoTorneo',
    'gql:registrarParticipanteTorneo', 'gql:retirarParticipanteTorneo',
    'gql:crearPartido', 'gql:actualizarPartido', 'gql:registrarResultado'
  ]);
});

test('un permiso no da lo del otro ni deja cambiar roles o permisos', () => {
  const { DEPORTES, ACADEMICO } = PERMISSION_ACCESS;
  assert.ok(!DEPORTES.some((path) => ACADEMICO.includes(path)));

  for (const path of ['gql:cambiarPermisosCoordinador', 'gql:cambiarRolUsuario', 'gql:crearRol']) {
    assert.ok(![...DEPORTES, ...ACADEMICO].includes(path));
  }
});

test('crearPedido solo estÃ¡ autorizado para ESTUDIANTE', () => {
  assert.ok(GRAPHQL_OPERATIONS.some(({ path }) => path === 'gql:crearPedido'));
  assert.ok(GRAPHQL_ACCESS.some(({ role, path }) => role === 'ESTUDIANTE' && path === 'gql:crearPedido'));
  assert.ok(!GRAPHQL_ACCESS.some(({ role, path }) => role !== 'ESTUDIANTE' && path === 'gql:crearPedido'));
});

// Inscribir y dar de baja a otro alumno es como administrar equipos: lo da el permiso
// DEPORTES (y ADMIN), nunca el rol COORDINADOR completo ni el ESTUDIANTE.
test('inscribir y dar de baja a otro alumno solo lo da el permiso DEPORTES', () => {
  for (const path of ['gql:inscribirAlumnoEnEquipo', 'gql:darDeBajaAlumnoDeEquipo']) {
    assert.ok(GRAPHQL_OPERATIONS.some((operacion) => operacion.path === path && operacion.public === false), path);
    assert.ok(PERMISSION_ACCESS.DEPORTES.includes(path), path);
    assert.ok(!PERMISSION_ACCESS.ACADEMICO.includes(path), path);
    assert.ok(!GRAPHQL_ACCESS.some((acceso) => acceso.path === path), path);
  }
});

// Las tarjetas de noticias de NEWS las maneja el ADMIN o el COORDINADOR con ACADEMICO; ningún
// rol las tiene completo (ni el COORDINADOR sin permiso, ni el ESTUDIANTE).
test('crear, editar y borrar tarjetas de noticias solo lo da el permiso ACADEMICO', () => {
  for (const path of ['gql:crearTarjetaNoticia', 'gql:actualizarTarjetaNoticia', 'gql:borrarTarjetaNoticia']) {
    assert.ok(GRAPHQL_OPERATIONS.some((operacion) => operacion.path === path && operacion.public === false), path);
    assert.ok(PERMISSION_ACCESS.ACADEMICO.includes(path), path);
    assert.ok(!PERMISSION_ACCESS.DEPORTES.includes(path), path);
    assert.ok(!GRAPHQL_ACCESS.some((acceso) => acceso.path === path), path);
  }
});

// Los partidos sencillos de la app los maneja el ADMIN o el COORDINADOR con DEPORTES; ningún
// rol los tiene completo (ni el ENTRENADOR, que en los torneos del web sí pone resultados).
test('crear, editar, finalizar y borrar partidos de la app solo lo da el permiso DEPORTES', () => {
  const paths = ['crearEncuentro', 'actualizarEncuentro', 'finalizarEncuentro', 'corregirMarcadorEncuentro', 'borrarEncuentro']
    .map((nombre) => `gql:${nombre}`);
  for (const path of paths) {
    assert.ok(GRAPHQL_OPERATIONS.some((operacion) => operacion.path === path && operacion.public === false), path);
    assert.ok(PERMISSION_ACCESS.DEPORTES.includes(path), path);
    assert.ok(!PERMISSION_ACCESS.ACADEMICO.includes(path), path);
    assert.ok(!GRAPHQL_ACCESS.some((acceso) => acceso.path === path), path);
  }
});
