// Qué hace este archivo: tiene las reglas de los partidos sencillos de la app (les llamo
// "encuentros"): que sean dos equipos distintos del mismo deporte y categoría, la fecha de
// inicio, el score y en qué estado está cada uno según la hora.
//
// Por qué lo creé: el sistema de partidos del web (competition-use-cases.js) depende de
// torneos, no se puede borrar y siempre enseña el score. En vez de cambiarlo y arriesgar el
// web, hice este aparte. Le puse "encuentro" para que no se confunda con Partido.

import { ConflictoDeNegocio, ErrorDeDominio } from './errors.js';

// El estado no se guarda: se calcula cada vez con la hora y si ya lo finalizaron.
export const EstadosEncuentro = Object.freeze({
  PROGRAMADO: 'PROGRAMADO',
  EN_VIVO: 'EN_VIVO',
  FINALIZADO: 'FINALIZADO'
});

export function estadoDelEncuentro(encuentro, ahora) {
  if (encuentro.finalizadoEn) return EstadosEncuentro.FINALIZADO;
  return ahora.getTime() >= new Date(encuentro.iniciaEn).getTime()
    ? EstadosEncuentro.EN_VIVO
    : EstadosEncuentro.PROGRAMADO;
}

// Lo que ve la app. El score solo sale cuando ya terminó: antes y durante el partido va en
// null, así ni revisando la respuesta del servidor se puede ver.
export function encuentroParaMostrar(encuentro, ahora) {
  const estado = estadoDelEncuentro(encuentro, ahora);
  const terminado = estado === EstadosEncuentro.FINALIZADO;
  return {
    ...encuentro,
    estado,
    marcadorLocal: terminado ? encuentro.marcadorLocal : null,
    marcadorVisitante: terminado ? encuentro.marcadorVisitante : null
  };
}

function idDeEquipo(valor, campo) {
  if (typeof valor !== 'string' || !valor.trim()) {
    throw new ErrorDeDominio(`The ${campo} team is required.`);
  }
  return valor.trim();
}

// Pido fecha y hora completas (como "2026-12-12T18:00:00.000Z"). Con solo "2026-12-12" new Date
// sí funciona, pero lo tomaría como medianoche y seguro no es lo que querían.
export function fechaDeInicio(valor) {
  const fecha = new Date(valor);
  if (typeof valor !== 'string' || !valor.includes('T') || Number.isNaN(fecha.getTime())) {
    throw new ErrorDeDominio('The start date must include date and time (ISO 8601).');
  }
  return fecha;
}

export function validarFormulario({ equipoLocalId, equipoVisitanteId, iniciaEn } = {}) {
  const local = idDeEquipo(equipoLocalId, 'home');
  const visitante = idDeEquipo(equipoVisitanteId, 'away');
  if (local === visitante) {
    throw new ErrorDeDominio('A match needs two different teams.');
  }
  return { equipoLocalId: local, equipoVisitanteId: visitante, iniciaEn: fechaDeInicio(iniciaEn) };
}

// El deporte de los equipos es texto libre, así que "Fútbol", "futbol" y " FUTBOL " tienen
// que contar como el mismo. Le quito acentos, mayúsculas y espacios de las orillas.
function normalizarDeporte(deporte) {
  return String(deporte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

export function validarMismosEquipos(local, visitante) {
  if (normalizarDeporte(local.deporte) !== normalizarDeporte(visitante.deporte)) {
    throw new ErrorDeDominio('Both teams must play the same sport.');
  }
  if (local.categoria !== visitante.categoria) {
    throw new ErrorDeDominio('Both teams must be in the same category.');
  }
}

// Un partido nuevo (o al que le cambian la hora) tiene que ser a futuro.
export function validarQueSeaFuturo(iniciaEn, ahora) {
  if (iniciaEn.getTime() <= ahora.getTime()) {
    throw new ErrorDeDominio('The start date must be in the future.');
  }
}

export function validarMarcador(marcadorLocal, marcadorVisitante) {
  for (const valor of [marcadorLocal, marcadorVisitante]) {
    if (!Number.isInteger(valor) || valor < 0 || valor > 999) {
      throw new ErrorDeDominio('The score must be a whole number between 0 and 999.');
    }
  }
  return { marcadorLocal, marcadorVisitante };
}

// Ya finalizado, equipos y fecha no se tocan; solo se puede corregir el score.
export function validarQueNoHayaTerminado(encuentro) {
  if (encuentro.finalizadoEn) {
    throw new ConflictoDeNegocio('This match has already finished. You can only correct its score.');
  }
}

// Solo se finaliza cuando ya está en vivo (ya pasó su hora de inicio).
export function validarQueYaEmpezo(encuentro, ahora) {
  if (estadoDelEncuentro(encuentro, ahora) === EstadosEncuentro.PROGRAMADO) {
    throw new ConflictoDeNegocio('The match has not started yet.');
  }
}

export function validarQueYaTermino(encuentro) {
  if (!encuentro.finalizadoEn) {
    throw new ConflictoDeNegocio('The match has not finished yet.');
  }
}
