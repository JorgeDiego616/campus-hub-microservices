// Qué hace este archivo: revisa el QR que se escaneó en la entrada y lo marca como usado.
//
// Por qué lo creé: eventos-use-cases.js ya estaba muy largo. Las reglas de quién pasa están
// en domain/acceso.js; aquí se juntan con la base de datos.

import { motivoDeRechazo } from '../domain/acceso.js';
import { assertPuedeEscanear } from '../domain/authorization.js';
import { ConflictoDeNegocio, ErrorDeDominio, RecursoNoEncontrado } from '../domain/errors.js';
import { datosAuditoria } from './sports-use-cases.js';

// Los nuestros miden 43. Algo más largo seguro es un QR de otra cosa.
const LARGO_MAXIMO = 200;

export function createAccesoUseCases({ repositories, eventPublisher, ahora = () => new Date() }) {
  const { eventoRepository, registroEventoRepository } = repositories;

  // Nunca mando el código del QR a la auditoría: con él se puede entrar.
  function auditar(evento, actor, datos) {
    return eventPublisher.publish(evento, { ...datosAuditoria(actor), operacion: 'registrarAcceso', ...datos });
  }

  async function rechazar(actor, evento, registro, { codigo, mensaje }) {
    await auditar('QR_RECHAZADO', actor, {
      severidad: 'WARNING',
      resultado: 'rechazado',
      motivo: codigo,
      eventoId: evento.id,
      registroId: registro?.id ?? null
    });
    throw registro ? new ConflictoDeNegocio(mensaje) : new RecursoNoEncontrado(mensaje);
  }

  async function registrarAcceso(actor, { eventoId, token }) {
    const codigo = typeof token === 'string' ? token.trim() : '';
    if (!codigo) throw new ErrorDeDominio('The QR code is required.');

    const evento = await eventoRepository.findById(eventoId);
    if (!evento) throw new RecursoNoEncontrado('That event does not exist.');
    assertPuedeEscanear(actor, evento);
    if (evento.estado === 'CANCELADO') {
      await auditar('QR_RECHAZADO', actor, { severidad: 'WARNING', resultado: 'rechazado', motivo: 'EVENTO_CANCELADO', eventoId: evento.id, registroId: null });
      throw new ConflictoDeNegocio('El evento fue cancelado.');
    }

    // El del organizador se parece mucho, así que le digo cuál debe escanear.
    if (codigo === evento.qrToken) {
      await rechazar(actor, evento, { id: null }, {
        codigo: 'QR_DEL_EVENTO',
        mensaje: "This is the event's QR code. Scan the attendee's QR code."
      });
    }

    const buscar = async () => (codigo.length > LARGO_MAXIMO ? null : registroEventoRepository.findByToken(codigo));
    const registro = await buscar();
    const momento = ahora();

    const motivo = motivoDeRechazo(evento, registro, momento);
    if (motivo) await rechazar(actor, evento, registro, motivo);

    const usado = await registroEventoRepository.marcarUsado(registro.id, codigo, momento, evento.puertaEntrada);
    if (!usado) {
      // Alguien más lo escaneó, o el pase se renovó, justo después de que lo leí.
      const actual = await buscar();
      await rechazar(actor, evento, actual, motivoDeRechazo(evento, actual, ahora())
        ?? { codigo: 'CAMBIO', mensaje: 'Please scan the QR code again.' });
    }

    await auditar('QR_ACEPTADO', actor, { resultado: 'exitoso', eventoId: evento.id, registroId: usado.id });

    return {
      registroId: usado.id,
      nombreAsistente: usado.portador.nombre,
      entroEn: new Date(usado.usadoEn).toISOString(),
      puerta: usado.usadoEnPuerta
    };
  }

  return { registrarAcceso };
}
