// Qué hace este archivo: los casos de uso de las tarjetas de noticias de la pestaña NEWS:
// verlas (todos los roles), y crearlas, editarlas y borrarlas (ADMIN y COORDINADOR con
// permiso académico).
//
// Por qué lo creé: las reglas de cada tarjeta están en domain/tarjeta-noticia.js; aquí junto
// eso con los permisos, el límite de 10, el repositorio y la auditoría.

import { ConflictoDeNegocio, RecursoNoEncontrado } from '../domain/errors.js';
import {
  assertCanEditNewsCard,
  assertCanManageNewsCards,
  puedeEditarTarjeta,
  requireActor
} from '../domain/authorization.js';
import {
  MAXIMO_TARJETAS,
  calcularExpiracion,
  validarQueSigaVigente,
  validarTarjeta
} from '../domain/tarjeta-noticia.js';
import { datosAuditoria } from './sports-use-cases.js';

// ahora() lo recibo de afuera para poder probar la expiración sin esperar 24 horas.
export function createTarjetasNoticiasUseCases({ repository, eventPublisher, ahora = () => new Date() }) {
  // A cada tarjeta le agrego puedoEditar para que la app sepa si muestra editar y borrar.
  const conPuedoEditar = (actor, tarjeta) => ({ ...tarjeta, puedoEditar: puedeEditarTarjeta(actor, tarjeta) });

  // Si ya expiró cuenta como que no existe, aunque Mongo todavía no la haya borrado.
  async function buscarOFallar(id) {
    const tarjeta = await repository.buscarVigente(id, ahora());
    if (!tarjeta) throw new RecursoNoEncontrado('The news card does not exist or has already expired.');
    return tarjeta;
  }

  // A auditoría solo mando el id y el título; la descripción no hace falta.
  const auditar = (tipo, actor, operacion, tarjeta) => eventPublisher.publish(tipo, {
    ...datosAuditoria(actor),
    operacion,
    id: tarjeta.id,
    titulo: tarjeta.titulo
  });

  return {
    // Todos los roles las ven, solo tienen que haber iniciado sesión.
    async listar(actor) {
      requireActor(actor);
      const tarjetas = await repository.listarVigentes(ahora());
      return tarjetas.map((tarjeta) => conPuedoEditar(actor, tarjeta));
    },

    async crear(actor, input) {
      assertCanManageNewsCards(actor);
      const datos = validarTarjeta(input);

      // Nota para mí: entre contar y guardar, si dos personas crean al mismo tiempo podría
      // quedar una de más. Para cuántas tarjetas se crean al día, me parece suficiente.
      const creadaEn = ahora();
      if (await repository.contarVigentes(creadaEn) >= MAXIMO_TARJETAS) {
        throw new ConflictoDeNegocio(`There can only be ${MAXIMO_TARJETAS} news cards at a time. Delete one or wait for one to expire.`);
      }

      const tarjeta = await repository.crear({
        ...datos,
        autorId: actor.id,
        creadaEn,
        expiraEn: calcularExpiracion(creadaEn, datos.duracionHoras)
      });

      await auditar('TARJETA_NOTICIA_CREADA', actor, 'crearTarjetaNoticia', tarjeta);
      return conPuedoEditar(actor, tarjeta);
    },

    async actualizar(actor, id, input) {
      assertCanManageNewsCards(actor);
      const actual = await buscarOFallar(id);
      assertCanEditNewsCard(actor, actual);

      const datos = validarTarjeta(input);
      // La duración nueva se cuenta desde que se creó, no desde ahorita.
      const expiraEn = calcularExpiracion(actual.creadaEn, datos.duracionHoras);
      validarQueSigaVigente(expiraEn, ahora());

      const tarjeta = await repository.actualizar(id, { ...datos, expiraEn });
      // Pudo haberla borrado alguien más justo en este momento.
      if (!tarjeta) throw new RecursoNoEncontrado('The news card does not exist or has already expired.');

      await auditar('TARJETA_NOTICIA_ACTUALIZADA', actor, 'actualizarTarjetaNoticia', tarjeta);
      return conPuedoEditar(actor, tarjeta);
    },

    async borrar(actor, id) {
      assertCanManageNewsCards(actor);
      assertCanEditNewsCard(actor, await buscarOFallar(id));

      const tarjeta = await repository.borrar(id);
      if (!tarjeta) throw new RecursoNoEncontrado('The news card does not exist or has already expired.');

      await auditar('TARJETA_NOTICIA_BORRADA', actor, 'borrarTarjetaNoticia', tarjeta);
      return { ...tarjeta, puedoEditar: false };
    }
  };
}
