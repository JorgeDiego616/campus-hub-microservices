// Qué hace este archivo: le hace una consulta GraphQL a otro de nuestros servicios y
// regresa los datos.
//
// Por qué lo creé: primero deportes solo le preguntaba a seguridad, pero ahora
// también le pregunta a académico. Aquí dejo lo que se repetía: la petición, el
// tiempo máximo de espera y qué hacer si el otro servicio no contesta.

import { ServicioNoDisponible } from '../domain/errors.js';

// Si no contesta en este tiempo, mejor aviso que dejar la app esperando.
const TIEMPO_MAXIMO_MS = 5000;

// servicio es solo para el mensaje de la consola. peticion se puede cambiar en las
// pruebas para no usar la red de verdad.
export function createConsultaGraphQL({ url, servicio, peticion = fetch }) {
  // mensajeDeError es el que ve el usuario si no se pudo preguntar.
  return async function consultar({ query, variables, authorization, mensajeDeError }) {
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
      console.warn(`⚠️ ${servicio} no respondió a Deportes:`, error.message);
      throw new ServicioNoDisponible(mensajeDeError);
    }
  };
}
