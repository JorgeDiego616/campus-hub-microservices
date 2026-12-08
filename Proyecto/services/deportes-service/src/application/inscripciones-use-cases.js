// Qué hace este archivo: inscribe a un estudiante en un equipo, cuidando que no se
// inscriba dos veces y que el equipo no se pase de su cupo.
//
// Por qué lo creé: para no revolver las inscripciones con los equipos y prácticas
// de sports-use-cases.js, igual que los eventos tienen su propio archivo.

import { equipoLleno } from '../domain/cupo.js';
import { RecursoNoEncontrado } from '../domain/errors.js';
import { inscripcionDesdeFormulario, yaInscrito } from '../domain/inscripcion.js';

export function createInscripcionesUseCases({ repositories }) {
  const { equipoRepository, inscripcionRepository } = repositories;

  async function requerirEquipo(id) {
    const equipo = await equipoRepository.findById(id);
    if (!equipo) throw new RecursoNoEncontrado('The team does not exist.');
    return equipo;
  }

  // El estudiante sale de la sesión (actor), no del formulario: así nadie puede
  // inscribir a otra persona.
  async function inscribirse(actor, { equipoId, ...formulario }) {
    const datos = inscripcionDesdeFormulario(formulario);
    const equipo = await requerirEquipo(equipoId);

    // Lo reviso antes que el cupo para que a alguien ya inscrito no le salga
    // "equipo lleno".
    if (await inscripcionRepository.findByEquipoYUsuario(equipo.id, actor.id)) {
      throw yaInscrito();
    }

    // Primero aparto el lugar y luego guardo. Al revés, podría quedar guardado
    // alguien que ya no cabía.
    if (!await equipoRepository.reservarLugar(equipo.id)) {
      await requerirEquipo(equipo.id); // por si lo acaban de borrar
      throw equipoLleno();
    }

    let inscripcion;
    try {
      inscripcion = await inscripcionRepository.create({
        equipoId: equipo.id,
        usuarioId: actor.id,
        ...datos
      });
    } catch (error) {
      // Si no se pudo guardar, regreso el lugar o se quedaría ocupado por nadie.
      await equipoRepository.liberarLugar(equipo.id);
      throw error;
    }

    // Tocó el botón dos veces y la otra petición ganó: regreso el lugar extra.
    if (!inscripcion) {
      await equipoRepository.liberarLugar(equipo.id);
      throw yaInscrito();
    }

    return inscripcion;
  }

  return { inscribirse };
}
