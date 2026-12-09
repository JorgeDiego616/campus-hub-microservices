// Qué hace este archivo: define las rutas que usa la app Android para ver, crear, editar y
// borrar las tarjetas de noticias de la pestaña NEWS.
//
// Por qué lo creé: las tarjetas solo estaban en GraphQL (deportes-service) y la app habla
// REST. Va en su propio archivo porque es otra pestaña de la app. Las noticias del web
// (crearNoticia, noticiasPublicadas...) no pasan por aquí y no las toqué.
//
//   GET    /news-cards       -                -> [NewsCardResponse]          (cualquiera con sesión)
//   POST   /news-cards       NewsCardRequest  -> NewsCardResponse            (ADMIN y COORDINADOR con ACADEMICO)
//   PUT    /news-cards/{id}  NewsCardRequest  -> NewsCardResponse            (quien la creó o un ADMIN)
//   DELETE /news-cards/{id}  -                -> { card_id, deleted: true }  (quien la creó o un ADMIN)
//
// Nota para mí: igual que en rest-equipos.js, aquí no reviso el rol. Eso lo hacen Neo4j en
// el Gateway y deportes-service.

import { ErrorHttp } from './servidor-http.js';
import { exigirObjeto, exigirTexto, textoOpcional } from './rest-equipos.js';

const CAMPOS_TARJETA = 'id titulo descripcion color duracionHoras imagenUrl autorId creadaEn expiraEn puedoEditar';

export const OPERACIONES_NOTICIAS = Object.freeze({
  tarjetasNoticias: `query TarjetasNoticias { tarjetasNoticias { ${CAMPOS_TARJETA} } }`,
  crearTarjetaNoticia: `
    mutation CrearTarjetaNoticia($input: TarjetaNoticiaInput!) {
      crearTarjetaNoticia(input: $input) { ${CAMPOS_TARJETA} }
    }`,
  actualizarTarjetaNoticia: `
    mutation ActualizarTarjetaNoticia($id: ID!, $input: TarjetaNoticiaInput!) {
      actualizarTarjetaNoticia(id: $id, input: $input) { ${CAMPOS_TARJETA} }
    }`,
  borrarTarjetaNoticia: `
    mutation BorrarTarjetaNoticia($id: ID!) {
      borrarTarjetaNoticia(id: $id) { id }
    }`
});

// En GraphQL los colores van en español; la app los manda y los recibe en inglés.
const COLOR_DESDE_APP = Object.freeze({
  RED: 'ROJO', BLUE: 'AZUL', GREEN: 'VERDE', PINK: 'ROSA', PURPLE: 'MORADO', BROWN: 'CAFE'
});
const COLOR_A_APP = Object.freeze(
  Object.fromEntries(Object.entries(COLOR_DESDE_APP).map(([app, graphql]) => [graphql, app]))
);

// ---------------- De la app a GraphQL ----------------

// "blue" también vale. Si no existe lo rechazo aquí, porque GraphQL contestaría con los
// colores en español.
function colorDesdeApp(cuerpo) {
  const color = exigirTexto(cuerpo, 'color').trim().toUpperCase();
  if (!Object.hasOwn(COLOR_DESDE_APP, color)) {
    throw new ErrorHttp(400, 'BAD_REQUEST', `Color must be one of: ${Object.keys(COLOR_DESDE_APP).join(', ')}.`);
  }
  return COLOR_DESDE_APP[color];
}

// NewsCardRequest: { title, description, color, duration_hours, image_url? }. Aquí solo veo
// que vengan y sean del tipo correcto; los largos, las 3 duraciones y la URL los revisa
// deportes-service.
export function tarjetaDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);

  const input = {
    titulo: exigirTexto(cuerpo, 'title'),
    descripcion: exigirTexto(cuerpo, 'description'),
    color: colorDesdeApp(cuerpo),
    duracionHoras: cuerpo.duration_hours,
    imagenUrl: textoOpcional(cuerpo, 'image_url')
  };

  if (!Number.isInteger(input.duracionHoras)) {
    throw new ErrorHttp(400, 'BAD_REQUEST', 'The "duration_hours" field is required and must be 24, 48 or 72.');
  }
  return input;
}

// ---------------- De GraphQL a la app ----------------

export function tarjetaParaApp(tarjeta) {
  return {
    card_id: tarjeta.id,
    title: tarjeta.titulo,
    description: tarjeta.descripcion,
    color: COLOR_A_APP[tarjeta.color],
    duration_hours: tarjeta.duracionHoras,
    image_url: tarjeta.imagenUrl,
    author_id: tarjeta.autorId,
    created_at: tarjeta.creadaEn,
    // Con esto la app sabe cuándo quitarla de la pantalla sin volver a pedir la lista.
    expires_at: tarjeta.expiraEn,
    // true si quien pregunta puede editarla y borrarla (para mostrar los botones).
    can_edit: tarjeta.puedoEditar
  };
}

// ---------------- Rutas ----------------

const TARJETAS = /^\/news-cards$/;
const UNA_TARJETA = /^\/news-cards\/([^/]+)$/;

export const RUTAS_NOTICIAS = [
  {
    metodo: 'GET',
    patron: TARJETAS,
    operacion: 'tarjetasNoticias',
    variables: () => ({}),
    respuesta: (data) => data.tarjetasNoticias.map(tarjetaParaApp)
  },
  {
    metodo: 'POST',
    patron: TARJETAS,
    operacion: 'crearTarjetaNoticia',
    variables: (_params, cuerpo) => ({ input: tarjetaDesdeApp(cuerpo) }),
    respuesta: (data) => tarjetaParaApp(data.crearTarjetaNoticia),
    status: 201
  },
  {
    // El id sale de la URL; si el JSON trae otro, se ignora.
    metodo: 'PUT',
    patron: UNA_TARJETA,
    operacion: 'actualizarTarjetaNoticia',
    variables: ([id], cuerpo) => ({ id, input: tarjetaDesdeApp(cuerpo) }),
    respuesta: (data) => tarjetaParaApp(data.actualizarTarjetaNoticia)
  },
  {
    // Igual que DELETE /teams/{id}.
    metodo: 'DELETE',
    patron: UNA_TARJETA,
    operacion: 'borrarTarjetaNoticia',
    variables: ([id]) => ({ id }),
    respuesta: (data) => ({ card_id: data.borrarTarjetaNoticia.id, deleted: true })
  }
];
