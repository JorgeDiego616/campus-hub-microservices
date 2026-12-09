// Qué hace este archivo: tiene las reglas de las tarjetas de noticias de la pestaña NEWS
// (título, descripción, color, duración, imagen, cuándo expiran y cuántas puede haber).
//
// Por qué lo creé: las tarjetas son algo aparte de las noticias que ya usa el web
// (news-use-cases.js). Esas tienen borrador, contenido largo y categoría; estas son avisos
// cortos que se apilan en Android y se borran solos. Las separé para no tocar lo del web.

import { ErrorDeDominio } from './errors.js';

// Los 6 colores que se pueden elegir. En GraphQL van en español como los demás enums;
// el Gateway los pasa a inglés para la app.
export const COLORES_TARJETA = Object.freeze(['ROJO', 'AZUL', 'VERDE', 'ROSA', 'MORADO', 'CAFE']);

// Solo 3 opciones: 24 h, 48 h o 72 h (de un día hasta 3 días máximo).
export const DURACIONES_HORAS = Object.freeze([24, 48, 72]);

// Más de 10 tarjetas vigentes ya serían demasiadas en la pantalla.
export const MAXIMO_TARJETAS = 10;

const HORA_EN_MS = 60 * 60 * 1000;

// Reviso que sea texto, le quito los espacios de las orillas y veo que quede entre min y max.
// Así "    " no cuenta como título.
function textoEntre(valor, campo, min, max) {
  if (typeof valor !== 'string' || valor.trim().length < min || valor.trim().length > max) {
    throw new ErrorDeDominio(`The ${campo} must be between ${min} and ${max} characters.`);
  }
  return valor.trim();
}

// La imagen es opcional, igual que la foto de los equipos: es una URL que se pega, no un
// archivo. Si viene, tiene que ser http o https y sin espacios para que la app la pueda abrir.
function imagenOpcional(valor) {
  if (valor === undefined || valor === null || valor.trim() === '') return '';

  const url = valor.trim();
  if (url.length > 500 || !/^https?:\/\/\S+$/i.test(url)) {
    throw new ErrorDeDominio('The image must be a link that starts with http:// or https://.');
  }
  return url;
}

// Valida el formulario completo. Lo uso igual al crear y al editar, porque al editar la
// app manda todos los campos otra vez (ya vienen llenos con lo que tenía la tarjeta).
export function validarTarjeta(input) {
  const titulo = textoEntre(input?.titulo, 'title', 3, 60);
  const descripcion = textoEntre(input?.descripcion, 'description', 10, 300);

  if (!COLORES_TARJETA.includes(input.color)) {
    throw new ErrorDeDominio('Choose one of the available colors.');
  }
  if (!DURACIONES_HORAS.includes(input.duracionHoras)) {
    throw new ErrorDeDominio('The duration must be 24, 48 or 72 hours.');
  }

  return {
    titulo,
    descripcion,
    color: input.color,
    duracionHoras: input.duracionHoras,
    imagenUrl: imagenOpcional(input.imagenUrl)
  };
}

// El tiempo siempre se cuenta desde que se creó la tarjeta, también al editarla. Así nadie
// puede dejarla viva para siempre nomás editándola.
export function calcularExpiracion(creadaEn, duracionHoras) {
  return new Date(new Date(creadaEn).getTime() + duracionHoras * HORA_EN_MS);
}

// Si al editar se baja la duración (ej. tenía 72 h, ya pasaron 30 y la cambian a 24),
// la tarjeta ya habría expirado. Prefiero avisar que dejar que desaparezca sin más.
export function validarQueSigaVigente(expiraEn, ahora) {
  if (expiraEn.getTime() <= ahora.getTime()) {
    throw new ErrorDeDominio('That duration has already passed for this card. Choose a longer one.');
  }
}
