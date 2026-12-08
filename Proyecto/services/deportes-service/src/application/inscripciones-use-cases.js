// Qué hace este archivo: inscribe a un estudiante en un equipo, cuidando que sus
// datos sean reales, que no se inscriba dos veces y que no se pase el cupo.
//
// Por qué lo creé: para no revolver las inscripciones con los equipos y prácticas
// de sports-use-cases.js, igual que los eventos tienen su propio archivo.

import { equipoLleno } from '../domain/cupo.js';
import { RecursoNoEncontrado } from '../domain/errors.js';
import { datosAuditoria } from './sports-use-cases.js';
import {
  inscripcionDesdeFormulario,
  validarMatriculaPropia,
  yaInscrito
} from '../domain/inscripcion.js';

// buscarMatricula(usuarioId, authorization) -> matrícula o null (seguridad-client.js)
export function createInscripcionesUseCases({ repositories, eventPublisher, buscarMatricula }) {
  const { equipoRepository, inscripcionRepository } = repositories;

  async function requerirEquipo(id) {
    const equipo = await equipoRepository.findById(id);
    if (!equipo) throw new RecursoNoEncontrado('The team does not exist.');
    return equipo;
  }

  // El estudiante sale de la sesión (actor), no del formulario: así nadie puede
  // inscribir a otra persona.
  async function inscribirse(actor, { equipoId, ...formulario }, authorization) {
    const datos = inscripcionDesdeFormulario(formulario);
    const equipo = await requerirEquipo(equipoId);

    // Lo reviso antes que el cupo para que a alguien ya inscrito no le salga
    // "equipo lleno".
    if (await inscripcionRepository.findByEquipoYUsuario(equipo.id, actor.id)) {
      throw yaInscrito();
    }

    // Va antes de apartar el lugar: si la matrícula es falsa o seguridad no
    // contesta, no hay nada que deshacer.
    validarMatriculaPropia(datos.matricula, await buscarMatricula(actor.id, authorization));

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

    // En la auditoría no guardo el nombre ni la matrícula: con usuario_id ya se
    // sabe quién fue y así no copio datos personales en otra base.
    await eventPublisher.publish('INSCRIPCION_EQUIPO_CREADA', {
      ...datosAuditoria(actor),
      operacion: 'inscribirseEnEquipo',
      id: inscripcion.id,
      equipoId: equipo.id,
      equipo: equipo.nombre
    });

    return inscripcion;
  }

  return { inscribirse };
}
