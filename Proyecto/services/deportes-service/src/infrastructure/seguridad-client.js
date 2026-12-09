// Qué hace este archivo: le pregunta a seguridad-service por los usuarios: quiénes
// son entrenadores, cuál es la matrícula de un estudiante y qué permisos tiene un
// coordinador.
//
// Por qué lo creé: los usuarios y sus roles viven en la base de seguridad y
// deportes no los tiene. Sin preguntar, se podría asignar como entrenador a un
// estudiante o a un id inventado. No me conecto a su MongoDB porque cada servicio
// es dueño de su base; se lo pido por GraphQL como lo haría cualquier otro.

import { Roles } from '../domain/authorization.js';
import { createConsultaGraphQL } from './consulta-graphql.js';

// authorization es el mismo token del usuario que hace la operación: así seguridad
// revisa sus permisos y no hay que inventar otra contraseña entre servicios.
export function createSeguridadClient({ url, peticion }) {
  const consultar = createConsultaGraphQL({ url, servicio: 'Seguridad', peticion });

  return {
    // Regresa { id, nombre } o null si no es un entrenador activo.
    async buscarEntrenador(id, authorization) {
      const { entrenadores } = await consultar({
        query: '{ entrenadores { id nombre } }',
        authorization,
        mensajeDeError: "We couldn't check the coach. Try again later."
      });

      return entrenadores.find((entrenador) => entrenador.id === id) ?? null;
    },

    // Regresa al mismo actor con sus permisos. Solo pregunto si es COORDINADOR, porque a
    // los demás les basta su rol. No vienen en el token para que, si el ADMIN se los
    // quita, aplique al momento.
    async conPermisos(actor, authorization) {
      if (actor?.rol !== Roles.COORDINADOR) return actor;

      const { misPermisos } = await consultar({
        query: '{ misPermisos }',
        authorization,
        mensajeDeError: "We couldn't check your permissions. Try again later."
      });

      return { ...actor, permisos: misPermisos };
    },

    // Cada quien puede ver su propio usuario, así que el estudiante no necesita
    // permisos extra. Regresa null si el usuario ya no existe.
    async buscarMatricula(usuarioId, authorization) {
      const { verUsuario } = await consultar({
        query: 'query Matricula($id: ID!) { verUsuario(id: $id) { matricula } }',
        variables: { id: usuarioId },
        authorization,
        mensajeDeError: "We couldn't check your student ID. Try again later."
      });

      return verUsuario?.matricula ?? null;
    },

    // Para cuando un ADMIN o COORDINADOR inscribe a otro alumno. No uso verUsuario
    // porque ese solo deja ver el propio usuario (o todo si es ADMIN). estudiante(id)
    // ya lo pueden ver ADMIN y COORDINADOR con permiso de deportes, y además solo
    // regresa estudiantes activos, así que si regresa null no es un alumno válido.
    async buscarMatriculaDeEstudiante(alumnoId, authorization) {
      const { estudiante } = await consultar({
        query: 'query MatriculaDeEstudiante($id: ID!) { estudiante(id: $id) { matricula } }',
        variables: { id: alumnoId },
        authorization,
        mensajeDeError: "We couldn't check the student. Try again later."
      });

      return estudiante?.matricula ?? null;
    }
  };
}
