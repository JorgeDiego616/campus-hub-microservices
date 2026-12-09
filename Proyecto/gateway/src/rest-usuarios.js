// Qué hace este archivo: define las rutas que usa la app Android para que el ADMIN vea a los
// usuarios y les cambie el rol.
//
// Por qué lo creé: al registrarse todos quedan como ESTUDIANTE. Los demás roles los da el
// ADMIN desde la app.
//
//   GET /users             -         -> [UserResponse]   (ADMIN)
//   PUT /users/{id}/role   { role }  -> UserResponse     (ADMIN)
//   GET /roles             -         -> ["ADMIN", ...]   (con sesión)
//
// El buscador y el filtro por rol los hace la app con la lista que ya tiene.

import { exigirObjeto, exigirTexto } from './rest-equipos.js';

// Sin email: para reconocer a la persona basta su nombre y su matrícula.
const CAMPOS = 'id matricula nombre apellido rol activo';

export const OPERACIONES_USUARIOS = Object.freeze({
  usuarios: `query Usuarios { allUsuarios { ${CAMPOS} } }`,
  cambiarRol: `
    mutation CambiarRol($id: ID!, $rol: String!) {
      cambiarRolUsuario(userId: $id, nuevoRol: $rol) { ${CAMPOS} }
    }`,
  roles: 'query Roles { roles { nombre } }'
});

function usuarioParaApp({ id, matricula, nombre, apellido, rol }) {
  return { user_id: id, student_id: matricula, name: `${nombre} ${apellido}`.trim(), role: rol };
}

// Solo los activos y por orden alfabético.
function usuariosParaApp(usuarios) {
  return usuarios
    .filter(({ activo }) => activo)
    .map(usuarioParaApp)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

function rolElegido(cuerpo) {
  exigirObjeto(cuerpo);
  return exigirTexto(cuerpo, 'role');
}

export const RUTAS_USUARIOS = [
  {
    metodo: 'GET',
    patron: /^\/users$/,
    operacion: 'usuarios',
    variables: () => ({}),
    respuesta: (data) => usuariosParaApp(data.allUsuarios)
  },
  {
    metodo: 'PUT',
    patron: /^\/users\/([^/]+)\/role$/,
    operacion: 'cambiarRol',
    variables: ([id], cuerpo) => ({ id, rol: rolElegido(cuerpo) }),
    respuesta: (data) => usuarioParaApp(data.cambiarRolUsuario)
  },
  {
    metodo: 'GET',
    patron: /^\/roles$/,
    operacion: 'roles',
    variables: () => ({}),
    respuesta: (data) => data.roles.map(({ nombre }) => nombre)
  }
];
