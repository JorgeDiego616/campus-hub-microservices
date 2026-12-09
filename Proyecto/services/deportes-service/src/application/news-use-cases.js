import { GraphQLError } from 'graphql';
import { ConflictoDeNegocio, ErrorDeDominio, RecursoNoEncontrado } from '../domain/errors.js';
import { requireActor } from '../domain/authorization.js';
import { datosAuditoria } from './sports-use-cases.js';
const admin = (actor) => { requireActor(actor); if (actor.rol !== 'ADMIN') throw new GraphQLError('Solo ADMIN puede administrar noticias.', { extensions: { code: 'FORBIDDEN', http: { status: 403 } } }); };
const text = (value, field, max) => { if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new ErrorDeDominio(`${field} es obligatorio y no puede exceder ${max} caracteres.`); return value.trim(); };
const validate = (input) => ({ titulo: text(input.titulo, 'El título', 180), resumen: text(input.resumen, 'El resumen', 400), contenido: text(input.contenido, 'El contenido', 20000), categoria: text(input.categoria, 'La categoría', 80), imagen: input.imagen?.trim() ?? '', fechaNoticia: text(input.fechaNoticia, 'La fecha', 10), destacada: Boolean(input.destacada) });
export function createNewsUseCases({ repository, eventPublisher }) { return {
  async publicNews(category) { return repository.listPublic(category); },
  async publicDetail(id) { const item = await repository.find(id); return item?.estado === 'PUBLICADA' ? item : null; },
  async all(actor) { admin(actor); return repository.listAll(); },
  async create(actor, input) { admin(actor); const data = validate(input); if (await repository.find(input.id)) throw new ConflictoDeNegocio('Ya existe una noticia con ese id.'); const item = await repository.create({ noticiaId: text(input.id, 'El id', 100), ...data, estado: 'BORRADOR', autorId: actor.id }); await eventPublisher.publish('NOTICIA_CREADA', { ...datosAuditoria(actor), noticiaId: item.id }); return item; },
  async update(actor, input) { admin(actor); const current = await repository.find(input.id); if (!current) throw new RecursoNoEncontrado('La noticia no existe.'); return repository.update(input.id, validate(input)); },
  async state(actor, id, estado) { admin(actor); if (!['BORRADOR', 'PUBLICADA', 'ARCHIVADA'].includes(estado)) throw new ErrorDeDominio('Estado inválido.'); const item = await repository.find(id); if (!item) throw new RecursoNoEncontrado('La noticia no existe.'); return repository.update(id, { estado, fechaPublicacion: estado === 'PUBLICADA' ? new Date() : item.fechaPublicacion }); },
  async archive(actor, id) { admin(actor); const item = await repository.remove(id); if (!item) throw new RecursoNoEncontrado('La noticia no existe.'); return item; }
}; }
