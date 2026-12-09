import { NoticiaModel } from './mongoose-models.js';
const dto = (doc) => doc ? ({ ...doc.toObject(), id: doc.noticiaId }) : null;
export function createNewsRepository() { return {
  async listPublic(category) { const filter = { estado: 'PUBLICADA', ...(category ? { categoria: category } : {}) }; return (await NoticiaModel.find(filter).sort({ fechaPublicacion: -1 })).map(dto); },
  async listAll() { return (await NoticiaModel.find({}).sort({ updatedAt: -1 })).map(dto); },
  async find(id) { return dto(await NoticiaModel.findOne({ noticiaId: id })); },
  async create(data) { return dto(await NoticiaModel.create(data)); },
  async update(id, data) { return dto(await NoticiaModel.findOneAndUpdate({ noticiaId: id }, { $set: data }, { new: true, runValidators: true })); },
  async remove(id) { return dto(await NoticiaModel.findOneAndUpdate({ noticiaId: id }, { $set: { estado: 'ARCHIVADA' } }, { new: true })); }
}; }
