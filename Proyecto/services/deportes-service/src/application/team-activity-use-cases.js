import { assertCanEnroll, assertCanSeeEnrolled, requireActor } from '../domain/authorization.js';
import { ErrorDeDominio, RecursoNoEncontrado } from '../domain/errors.js';
import { datosAuditoria } from './sports-use-cases.js';

export function createTeamActivityUseCases({ equipoRepository, inscripcionRepository, activityRepository, eventPublisher }) {
  async function team(id) {
    const result = await equipoRepository.findById(id);
    if (!result) throw new RecursoNoEncontrado('El equipo no existe.');
    return result;
  }
  async function owned(actor, id) {
    requireActor(actor);
    const result = await team(id);
    assertCanSeeEnrolled(actor, result);
    return result;
  }
  return {
    async ficha(actor, { equipoId, inscripcionId, posicion }) {
      await owned(actor, equipoId);
      if (typeof posicion !== 'string' || !posicion.trim() || posicion.trim().length > 80) throw new ErrorDeDominio('Indica una posición de 1 a 80 caracteres.');
      const result = await inscripcionRepository.updatePosition(equipoId, inscripcionId, posicion.trim());
      if (!result) throw new RecursoNoEncontrado('El integrante no pertenece al equipo.');
      await eventPublisher.publish('FICHA_DEPORTIVA_ACTUALIZADA', { ...datosAuditoria(actor), operacion: 'actualizarFichaJugador', equipoId, inscripcionId });
      return result;
    },
    async misEquipos(actor) {
      requireActor(actor);
      if (actor.rol === 'ENTRENADOR') return (await equipoRepository.findAll()).filter((item) => item.entrenadorId === actor.id);
      assertCanEnroll(actor);
      const ids = new Set(await inscripcionRepository.findEquiposDeUsuario(actor.id));
      return (await equipoRepository.findAll()).filter((item) => ids.has(item.id));
    },
    async favoritos(actor) { assertCanEnroll(actor); return activityRepository.favorites(actor.id); },
    async favorito(actor, equipoId, activo) {
      assertCanEnroll(actor); await team(equipoId);
      await activityRepository.setFavorite(actor.id, equipoId, activo);
      return activityRepository.favorites(actor.id);
    },
    async asistencias(actor, equipoId) {
      await owned(actor, equipoId);
      return activityRepository.attendance(equipoId);
    },
    async asistencia(actor, { equipoId, practicaId, inscripcionId, estado }) {
      const equipo = await owned(actor, equipoId);
      const practica = equipo.practicas.find((item) => item.id === practicaId);
      if (!practica) throw new RecursoNoEncontrado('La práctica no pertenece al equipo.');
      const alumno = (await inscripcionRepository.findByEquipo(equipoId)).find((item) => item.id === inscripcionId);
      if (!alumno) throw new RecursoNoEncontrado('El integrante no pertenece al equipo.');
      if (!['PRESENTE', 'AUSENTE', 'RETARDO', 'JUSTIFICADA'].includes(estado)) throw new ErrorDeDominio('Estado de asistencia inválido.');
      const result = await activityRepository.saveAttendance({ equipoId, practicaId, inscripcionId, fecha: practica.fecha, estado });
      await eventPublisher.publish('ASISTENCIA_DEPORTIVA_REGISTRADA', { ...datosAuditoria(actor), operacion: 'registrarAsistenciaPractica', equipoId, practicaId, inscripcionId });
      return result;
    }
  };
}
