// Qué hace este archivo: decide si un pase puede entrar a un evento.
//
// Por qué lo creé: ya se generaban los QR, pero nadie los revisaba en la entrada. Aquí solo
// están las reglas, sin Mongo, para poder probarlas fácil.

import { ESTADOS_TICKET, fechaHoraLocalCampus, inicioDelEvento, MODOS_QR } from './evento.js';

// Se puede entrar desde una hora antes de que empiece.
const ANTICIPACION_MS = 60 * 60 * 1000;

function horaDelCampus(instante) {
  const { fecha, hora } = fechaHoraLocalCampus(new Date(instante));
  return `${fecha} at ${hora}`;
}

// Regresa null si puede pasar. Si no, el código es para la auditoría y el mensaje para
// quien está escaneando.
export function motivoDeRechazo(evento, registro, momento) {
  if (!registro) {
    return { codigo: 'NO_EXISTE', mensaje: 'This QR code is not valid.' };
  }
  if (registro.eventoId !== evento.id) {
    return { codigo: 'OTRO_EVENTO', mensaje: 'This QR code is for another event.' };
  }
  if (registro.estado === ESTADOS_TICKET.USADO) {
    return { codigo: 'YA_USADO', mensaje: `This QR code was already used on ${horaDelCampus(registro.usadoEn)}.` };
  }
  if (registro.estado !== ESTADOS_TICKET.ACTIVO) {
    return { codigo: 'CANCELADO', mensaje: 'This QR code was cancelled.' };
  }

  const apertura = new Date(new Date(inicioDelEvento(evento)).getTime() - ANTICIPACION_MS);
  if (momento < apertura) {
    return { codigo: 'MUY_TEMPRANO', mensaje: `Entry opens on ${horaDelCampus(apertura)}.` };
  }

  // La vigencia del pase la manda la app, así que también reviso la del evento: un pase no
  // puede durar más que él.
  if (momento >= new Date(registro.validoHasta) || momento >= new Date(evento.validoHasta)) {
    return { codigo: 'VENCIDO', mensaje: 'This QR code has expired.' };
  }
  if (registro.modo === MODOS_QR.PASE_DINAMICO && !(momento < new Date(registro.qrExpiraEn ?? 0))) {
    return { codigo: 'CODIGO_VIEJO', mensaje: 'This QR code has expired. Ask the attendee to refresh it.' };
  }
  return null;
}
