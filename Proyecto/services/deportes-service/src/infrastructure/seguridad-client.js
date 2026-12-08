// Qué hace este archivo: le pregunta a seguridad-service por los usuarios: quiénes
// son entrenadores y cuál es la matrícula de un estudiante.
//
// Por qué lo creé: los usuarios y sus roles viven en la base de seguridad y
// deportes no los tiene. Sin preguntar, se podría asignar como entrenador a un
// estudiante o a un id inventado. No me conecto a su MongoDB porque cada servicio
// es dueño de su base; se lo pido por GraphQL como lo haría cualquier otro.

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
    }
  };
}
