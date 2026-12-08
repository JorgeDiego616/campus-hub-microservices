// Qué hace este archivo: inscribe a un estudiante en un equipo, cuidando que sus
// datos sean reales, que no se inscriba dos veces y que no se pase el cupo. También
// lo da de baja y saca la lista de inscritos.
//
// Por qué lo creé: para no revolver las inscripciones con los equipos y prácticas
// de sports-use-cases.js, igual que los eventos tienen su propio archivo.

import { assertCanSeeEnrolled } from '../domain/authorization.js';
import { equipoLleno } from '../domain/cupo.js';
import { RecursoNoEncontrado } from '../domain/errors.js';
import { datosAuditoria } from './sports-use-cases.js';
import {
  carreraNoExiste,
  inscripcionDesdeFormulario,
  noInscrito,
  validarMatriculaPropia,
  yaInscrito
} from '../domain/inscripcion.js';

// buscarMatricula(usuarioId, authorization) -> matrícula o null (seguridad-client.js)
// listarCarreras() -> [nombres] (academico-client.js)
export function createInscripcionesUseCases({
  repositories,
  eventPublisher,
  buscarMatricula,
  listarCarreras
}) {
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

    // Va antes de apartar el lugar: si un dato es falso o un servicio no contesta,
    // no hay nada que deshacer. Pregunto a los dos a la vez para tardar menos.
    const [matriculaDeLaCuenta, carreras] = await Promise.all([
      buscarMatricula(actor.id, authorization),
      listarCarreras()
    ]);
    validarMatriculaPropia(datos.matricula, matriculaDeLaCuenta);
    if (!carreras.includes(datos.carrera)) throw carreraNoExiste();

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

  // Igual que al inscribirse, el estudiante sale de la sesión: cada quien solo se
  // puede dar de baja a sí mismo. Regresa el equipo con el lugar ya libre.
  async function darseDeBaja(actor, equipoId) {
    const equipo = await requerirEquipo(equipoId);

    // Primero borro y solo si de verdad borré algo regreso el lugar. Así, si toca
    // el botón dos veces, no se liberan dos lugares.
    const inscripcion = await inscripcionRepository.deleteByEquipoYUsuario(equipo.id, actor.id);
    if (!inscripcion) throw noInscrito();

    await equipoRepository.liberarLugar(equipo.id);

    await eventPublisher.publish('INSCRIPCION_EQUIPO_CANCELADA', {
      ...datosAuditoria(actor),
      operacion: 'darseDeBajaDeEquipo',
      id: inscripcion.id,
      equipoId: equipo.id,
      equipo: equipo.nombre
    });

    return requerirEquipo(equipo.id);
  }

  async function inscritosDeEquipo(actor, equipoId) {
    const equipo = await requerirEquipo(equipoId);
    assertCanSeeEnrolled(actor, equipo);

    const inscritos = await inscripcionRepository.findByEquipo(equipo.id);

    // Son datos personales de otros, así que dejo registro de quién los vio (igual
    // que con los asistentes de un evento).
    await eventPublisher.publish('CONSULTA_DATOS_SENSIBLES', {
      ...datosAuditoria(actor),
      operacion: 'inscritosDeEquipo',
      equipoId: equipo.id,
      total: inscritos.length
    });

    return inscritos;
  }

  // Los ids de los equipos del usuario, para que la app sepa si mostrar el botón de
  // inscribirse o el de darse de baja.
  async function equiposDelUsuario(actor) {
    return new Set(await inscripcionRepository.findEquiposDeUsuario(actor.id));
  }

  return { inscribirse, darseDeBaja, inscritosDeEquipo, equiposDelUsuario };
}
