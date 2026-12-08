// Qué hace este archivo: le pregunta a seguridad-service quiénes son los
// entrenadores, para saber si el usuario elegido de verdad es uno.
//
// Por qué lo creé: los usuarios y sus roles viven en la base de seguridad y
// deportes no los tiene. Sin preguntar, se podría asignar como entrenador a un
// estudiante o a un id inventado. No me conecto a su MongoDB porque cada servicio
// es dueño de su base; se lo pido por GraphQL como lo haría cualquier otro.

import { ServicioNoDisponible } from '../domain/errors.js';

// Si seguridad no contesta en este tiempo, mejor aviso que dejar la app esperando.
const TIEMPO_MAXIMO_MS = 5000;

// peticion se puede cambiar en las pruebas para no usar internet de verdad.
export function createSeguridadClient({ url, peticion = fetch }) {
  return {
    // Regresa { id, nombre } o null si no es un entrenador activo.
    // authorization es el mismo token de quien hace la asignación: así
    // seguridad revisa sus permisos y no hay que inventar otra contraseña.
    async buscarEntrenador(id, authorization) {
      let resultado;

      try {
        const respuesta = await peticion(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization },
          body: JSON.stringify({ query: '{ entrenadores { id nombre } }' }),
          signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
        });
        resultado = await respuesta.json();
      } catch (error) {
        console.warn('⚠️ Seguridad no respondió a Deportes:', error.message);
      }

      const entrenadores = resultado?.data?.entrenadores;

      // Si no pude preguntar, no asigno a nadie (no doy por bueno el id).
      if (!Array.isArray(entrenadores)) {
        throw new ServicioNoDisponible('No se pudo revisar al entrenador. Intenta más tarde.');
      }

      return entrenadores.find((entrenador) => entrenador.id === id) ?? null;
    }
  };
}
