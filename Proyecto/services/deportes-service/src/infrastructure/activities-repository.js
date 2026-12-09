import { ActividadModel } from './mongoose-models.js';
const dto = (doc) => doc ? ({ ...doc.toObject(), id: doc.actividadId }) : null;
export function createActivitiesRepository() { return {
  async listPublic(category) { return (await ActividadModel.find({ estado: 'PUBLICADA', ...(category ? { categoria: category } : {}) }).sort({ fechaInicio: 1 })).map(dto); },
  async listAll() { return (await ActividadModel.find({}).sort({ updatedAt: -1 })).map(dto); },
  async find(id) { return dto(await ActividadModel.findOne({ actividadId: id })); },
  async create(data) { return dto(await ActividadModel.create(data)); },
  async update(id, data) { return dto(await ActividadModel.findOneAndUpdate({ actividadId: id }, { $set: data }, { new: true, runValidators: true })); }
}; }
