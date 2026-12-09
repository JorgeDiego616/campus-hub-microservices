// Qué hace este archivo: le pregunta a seguridad-service si un usuario es estudiante o
// profesor, y qué permisos tiene un coordinador.
//
// Por qué lo creé: los usuarios viven en la base de seguridad. Sin preguntar, se le
// podría asignar carrera a un profesor, o poner a un alumno a dar una materia.

import { Roles } from '../domain/authorization.js';
import { ServicioNoDisponible } from '../domain/errors.js';

// Si no contesta en este tiempo, mejor aviso que dejar la app esperando.
const TIEMPO_MAXIMO_MS = 5000;

// peticion se puede cambiar en las pruebas para no usar la red de verdad.
export function createSeguridadClient({ url, peticion = fetch }) {
  // authorization es el token de quien hace la operación: así seguridad revisa sus
  // permisos y no hay que inventar otra contraseña entre servicios.
  async function consultar({ query, variables, authorization, mensajeDeError }) {
    try {
      const respuesta = await peticion(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(authorization ? { authorization } : {})
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
      });

      const { data, errors } = await respuesta.json();
      if (errors?.length) throw new Error(errors[0].message);
      if (!data) throw new Error('respuesta sin datos');

      return data;
    } catch (error) {
      console.warn('⚠️ Seguridad no respondió a Académico:', error.message);
      throw new ServicioNoDisponible(mensajeDeError);
    }
  }

  return {
    // Regresa { id, matricula, nombre } o null si no es un estudiante activo.
    async buscarEstudiante(id, authorization) {
      const { estudiante } = await consultar({
        query: 'query Estudiante($id: ID!) { estudiante(id: $id) { id matricula nombre } }',
        variables: { id },
        authorization,
        mensajeDeError: "We couldn't check the student. Try again later."
      });
      return estudiante;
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

    // Regresa { id, nombre } o null si no es un profesor activo.
    async buscarProfesor(id, authorization) {
      const { profesores } = await consultar({
        query: '{ profesores { id nombre } }',
        authorization,
        mensajeDeError: "We couldn't check the professor. Try again later."
      });
      return profesores.find((profesor) => profesor.id === id) ?? null;
    }
  };
}
