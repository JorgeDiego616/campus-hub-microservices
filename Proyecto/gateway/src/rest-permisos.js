// Qué hace este archivo: define las rutas que usa la app Android para los permisos de los
// coordinadores.
//
// Por qué lo creé: para que el ADMIN los dé o los quite desde la app, y para que la app
// sepa qué botones mostrar.
//
//   GET /coordinators                    -                      -> [CoordinatorResponse]  (ADMIN)
//   PUT /coordinators/{id}/permissions   { sports, academics }  -> CoordinatorResponse    (ADMIN)
//   GET /my-permissions                  -                      -> { sports, academics }  (con sesión)
//
// Uso true/false en lugar de una lista porque en la pantalla son dos interruptores.

import { exigirObjeto } from './rest-equipos.js';
import { ErrorHttp } from './servidor-http.js';

export const OPERACIONES_PERMISOS = Object.freeze({
  coordinadores: 'query Coordinadores { coordinadores { id nombre permisos } }',
  cambiarPermisos: `
    mutation CambiarPermisos($id: ID!, $permisos: [Permiso!]!) {
      cambiarPermisosCoordinador(id: $id, permisos: $permisos) { id nombre permisos }
    }`,
  misPermisos: 'query MisPermisos { misPermisos }'
});

function permisosParaApp(permisos) {
  return { sports: permisos.includes('DEPORTES'), academics: permisos.includes('ACADEMICO') };
}

function coordinadorParaApp({ id, nombre, permisos }) {
  return { coordinator_id: id, name: nombre, ...permisosParaApp(permisos) };
}

// Los dos son obligatorios: si tomara el que falta como false, le quitaría un permiso sin
// que el ADMIN lo pidiera.
function exigirSiONo(cuerpo, campo) {
  if (typeof cuerpo[campo] !== 'boolean') {
    throw new ErrorHttp(400, 'BAD_REQUEST', `The "${campo}" field is required and must be true or false.`);
  }
  return cuerpo[campo];
}

function permisosDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  const deportes = exigirSiONo(cuerpo, 'sports');
  const academico = exigirSiONo(cuerpo, 'academics');
  return [...(deportes ? ['DEPORTES'] : []), ...(academico ? ['ACADEMICO'] : [])];
}

export const RUTAS_PERMISOS = [
  {
    metodo: 'GET',
    patron: /^\/coordinators$/,
    operacion: 'coordinadores',
    variables: () => ({}),
    respuesta: (data) => data.coordinadores.map(coordinadorParaApp)
  },
  {
    metodo: 'PUT',
    patron: /^\/coordinators\/([^/]+)\/permissions$/,
    operacion: 'cambiarPermisos',
    variables: ([id], cuerpo) => ({ id, permisos: permisosDesdeApp(cuerpo) }),
    respuesta: (data) => coordinadorParaApp(data.cambiarPermisosCoordinador)
  },
  {
    metodo: 'GET',
    patron: /^\/my-permissions$/,
    operacion: 'misPermisos',
    variables: () => ({}),
    respuesta: (data) => permisosParaApp(data.misPermisos)
  }
];
