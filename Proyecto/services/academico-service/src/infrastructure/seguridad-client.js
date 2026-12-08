// Qué hace este archivo: le pregunta a seguridad-service si un usuario es estudiante.
//
// Por qué lo creé: los usuarios viven en la base de seguridad. Sin preguntar, se le
// podría asignar carrera a un profesor o a un id inventado.

import { ServicioNoDisponible } from '../domain/errors.js';

// Si no contesta en este tiempo, mejor aviso que dejar la app esperando.
const TIEMPO_MAXIMO_MS = 5000;

// peticion se puede cambiar en las pruebas para no usar la red de verdad.
export function createSeguridadClient({ url, peticion = fetch }) {
  return {
    // Regresa { id, matricula, nombre } o null si no es un estudiante activo.
    // authorization es el token de quien hace la operación: así seguridad revisa
    // sus permisos y no hay que inventar otra contraseña entre servicios.
    async buscarEstudiante(id, authorization) {
      try {
        const respuesta = await peticion(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(authorization ? { authorization } : {})
          },
          body: JSON.stringify({
            query: 'query Estudiante($id: ID!) { estudiante(id: $id) { id matricula nombre } }',
            variables: { id }
          }),
          signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
        });

        const { data, errors } = await respuesta.json();
        if (errors?.length) throw new Error(errors[0].message);
        if (!data) throw new Error('respuesta sin datos');

        return data.estudiante;
      } catch (error) {
        console.warn('⚠️ Seguridad no respondió a Académico:', error.message);
        throw new ServicioNoDisponible("We couldn't check the student. Try again later.");
      }
    }
  };
}
