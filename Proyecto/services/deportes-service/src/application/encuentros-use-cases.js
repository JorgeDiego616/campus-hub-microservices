// Qué hace este archivo: los casos de uso de los partidos sencillos de la app (encuentros):
// verlos (todos los roles), y crearlos, editarlos, finalizarlos, corregir su score y borrarlos
// (ADMIN y COORDINADOR con permiso de deportes, cualquiera de ellos aunque no lo haya creado).
//
// Por qué lo creé: las reglas de cada partido están en domain/encuentro.js; aquí junto eso con
// los permisos, los equipos, el repositorio y la auditoría.

import { RecursoNoEncontrado } from '../domain/errors.js';
import { assertCanManageTeams, requireActor } from '../domain/authorization.js';
import {
  encuentroParaMostrar,
  validarFormulario,
  validarMarcador,
  validarMismosEquipos,
  validarQueNoHayaTerminado,
  validarQueSeaFuturo,
  validarQueYaEmpezo,
  validarQueYaTermino
} from '../domain/encuentro.js';
import { datosAuditoria } from './sports-use-cases.js';

const NO_EXISTE = 'The match does not exist.';

// ahora() lo recibo de afuera para poder probar "en vivo" sin esperar a que llegue la hora.
export function createEncuentrosUseCases({ repository, equipoRepository, eventPublisher, ahora = () => new Date() }) {
  async function buscarOFallar(id) {
    const encuentro = await repository.buscar(id);
    if (!encuentro) throw new RecursoNoEncontrado(NO_EXISTE);
    return encuentro;
  }

  async function equipoOFallar(id) {
    const equipo = await equipoRepository.findById(id);
    if (!equipo) throw new RecursoNoEncontrado('The team does not exist.');
    return equipo;
  }

  // Reviso el formulario y los dos equipos. Regresa lo que se guarda.
  async function datosDelFormulario(input) {
    const datos = validarFormulario(input);
    const [local, visitante] = await Promise.all([
      equipoOFallar(datos.equipoLocalId),
      equipoOFallar(datos.equipoVisitanteId)
    ]);
    validarMismosEquipos(local, visitante);
    return { ...datos, deporte: local.deporte, categoria: local.categoria };
  }

  // A auditoría solo van los ids; el score lo mando solo cuando cambia.
  const auditar = (tipo, actor, operacion, encuentro, extra = {}) => eventPublisher.publish(tipo, {
    ...datosAuditoria(actor),
    operacion,
    id: encuentro.id,
    equipoLocalId: encuentro.equipoLocalId,
    equipoVisitanteId: encuentro.equipoVisitanteId,
    ...extra
  });

  const mostrar = (encuentro) => encuentroParaMostrar(encuentro, ahora());

  return {
    async listar(actor) {
      requireActor(actor);
      return (await repository.listar()).map(mostrar);
    },

    async crear(actor, input) {
      assertCanManageTeams(actor);
      const datos = await datosDelFormulario(input);
      validarQueSeaFuturo(datos.iniciaEn, ahora());

      const encuentro = await repository.crear({ ...datos, creadoPor: actor.id });
      await auditar('ENCUENTRO_CREADO', actor, 'crearEncuentro', encuentro);
      return mostrar(encuentro);
    },

    async actualizar(actor, id, input) {
      assertCanManageTeams(actor);
      const actual = await buscarOFallar(id);
      validarQueNoHayaTerminado(actual);

      const datos = await datosDelFormulario(input);
      // Si no le cambiaron la hora, la dejo aunque ya esté en vivo (ej. solo corrigen un equipo).
      if (datos.iniciaEn.getTime() !== new Date(actual.iniciaEn).getTime()) {
        validarQueSeaFuturo(datos.iniciaEn, ahora());
      }

      const encuentro = await repository.actualizarSinTerminar(id, datos);
      // Lo pudieron finalizar o borrar justo en este momento.
      if (!encuentro) {
        validarQueNoHayaTerminado(await buscarOFallar(id));
        throw new RecursoNoEncontrado(NO_EXISTE);
      }

      await auditar('ENCUENTRO_ACTUALIZADO', actor, 'actualizarEncuentro', encuentro);
      return mostrar(encuentro);
    },

    // El botón "Finish match": guarda el score y la fecha y hora de ese momento.
    async finalizar(actor, id, marcadorLocal, marcadorVisitante) {
      assertCanManageTeams(actor);
      const actual = await buscarOFallar(id);
      validarQueNoHayaTerminado(actual);
      validarQueYaEmpezo(actual, ahora());
      const marcador = validarMarcador(marcadorLocal, marcadorVisitante);

      const encuentro = await repository.finalizar(id, { ...marcador, finalizadoEn: ahora(), finalizadoPor: actor.id });
      // Otra persona lo finalizó primero.
      if (!encuentro) {
        validarQueNoHayaTerminado(await buscarOFallar(id));
        throw new RecursoNoEncontrado(NO_EXISTE);
      }

      await auditar('ENCUENTRO_FINALIZADO', actor, 'finalizarEncuentro', encuentro, marcador);
      return mostrar(encuentro);
    },

    // Por si se equivocaron al capturar el score. La fecha en que terminó no cambia.
    async corregirMarcador(actor, id, marcadorLocal, marcadorVisitante) {
      assertCanManageTeams(actor);
      validarQueYaTermino(await buscarOFallar(id));
      const marcador = validarMarcador(marcadorLocal, marcadorVisitante);

      const encuentro = await repository.corregirMarcador(id, marcador);
      if (!encuentro) throw new RecursoNoEncontrado(NO_EXISTE);

      await auditar('ENCUENTRO_MARCADOR_CORREGIDO', actor, 'corregirMarcadorEncuentro', encuentro, marcador);
      return mostrar(encuentro);
    },

    // Se puede borrar en cualquier estado.
    async borrar(actor, id) {
      assertCanManageTeams(actor);
      const encuentro = await repository.borrar(id);
      if (!encuentro) throw new RecursoNoEncontrado(NO_EXISTE);

      await auditar('ENCUENTRO_BORRADO', actor, 'borrarEncuentro', encuentro);
      return mostrar(encuentro);
    }
  };
}
