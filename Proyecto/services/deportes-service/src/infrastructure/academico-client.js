// Qué hace este archivo: le pide a academico-service los nombres de las carreras que
// existen.
//
// Por qué lo creé: el estudiante elige su carrera por nombre al inscribirse, y las
// carreras viven en la base de académico. Así no hay que copiar la lista en deportes
// y, si agregan una carrera, se puede usar sin cambiar nada aquí.

import { createConsultaGraphQL } from './consulta-graphql.js';

export function createAcademicoClient({ url, peticion }) {
  const consultar = createConsultaGraphQL({ url, servicio: 'Académico', peticion });

  return {
    // No mando token porque la consulta de carreras es pública.
    async listarCarreras() {
      const { carreras } = await consultar({
        query: '{ carreras { nombre } }',
        mensajeDeError: "We couldn't check the career. Try again later."
      });

      return carreras.map((carrera) => carrera.nombre);
    }
  };
}
