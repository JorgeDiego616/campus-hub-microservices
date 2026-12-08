// Qué hace este archivo: le pide a academico-service los nombres de las carreras que se
// pueden elegir.
//
// Por qué lo creé: el estudiante elige su carrera al inscribirse, pero el catálogo es de
// académico para que lo use todo el sistema y no solo los equipos.

import { createConsultaGraphQL } from './consulta-graphql.js';

export function createAcademicoClient({ url, peticion }) {
  const consultar = createConsultaGraphQL({ url, servicio: 'Académico', peticion });

  return {
    // No mando token porque la consulta de carreras es pública.
    async listarCarreras() {
      const { catalogoCarreras } = await consultar({
        query: '{ catalogoCarreras { nombre } }',
        mensajeDeError: "We couldn't check the career. Try again later."
      });

      return catalogoCarreras.map((carrera) => carrera.nombre);
    }
  };
}
