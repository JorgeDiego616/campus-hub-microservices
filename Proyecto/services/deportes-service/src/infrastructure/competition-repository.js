import { TorneoModel, ParticipanteTorneoModel, PartidoModel } from './mongoose-models.js';

const plain = (doc) => doc ? { ...doc.toObject(), id: String(doc._id) } : null;
export function createCompetitionRepository() {
  return {
    async listTournaments() { return (await TorneoModel.find({}).sort({ iniciaEn: 1 })).map(plain); },
    async findTournament(id) { return plain(await TorneoModel.findOne({ torneoId: id })); },
    async createTournament(data) { return plain(await TorneoModel.create(data)); },
    async updateTournament(id, data) { return plain(await TorneoModel.findOneAndUpdate({ torneoId: id }, { $set: data }, { new: true, runValidators: true })); },
    async listParticipants(torneoId) { return (await ParticipanteTorneoModel.find({ torneoId }).sort({ createdAt: 1 })).map(plain); },
    async findParticipant(torneoId, equipoId) { return plain(await ParticipanteTorneoModel.findOne({ torneoId, equipoId })); },
    async addParticipant(data) { try { return plain(await ParticipanteTorneoModel.create(data)); } catch (e) { if (e.code === 11000) return null; throw e; } },
    async removeParticipant(torneoId, equipoId) { return plain(await ParticipanteTorneoModel.findOneAndDelete({ torneoId, equipoId })); },
    async listMatches(torneoId) { return (await PartidoModel.find({ torneoId }).sort({ iniciaEn: 1 })).map(plain); },
    async findMatch(id) { return plain(await PartidoModel.findOne({ partidoId: id })); },
    async createMatch(data) { return plain(await PartidoModel.create(data)); },
    async updateMatch(id, data) { return plain(await PartidoModel.findOneAndUpdate({ partidoId: id }, { $set: data }, { new: true, runValidators: true })); },
    async findConflictingMatch(teamIds, from, to, exceptId = null) {
      const filter = { $or: [{ equipoLocalId: { $in: teamIds } }, { equipoVisitanteId: { $in: teamIds } }], iniciaEn: { $gte: from, $lt: to }, estado: { $ne: 'CANCELADO' } };
      if (exceptId) filter.partidoId = { $ne: exceptId };
      return plain(await PartidoModel.findOne(filter));
    }
  };
}
