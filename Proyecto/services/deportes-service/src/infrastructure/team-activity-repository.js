import mongoose from 'mongoose';

const FavoriteSchema = new mongoose.Schema({ usuarioId: { type: String, required: true }, equipoId: { type: String, required: true } });
FavoriteSchema.index({ usuarioId: 1, equipoId: 1 }, { unique: true });
const AttendanceSchema = new mongoose.Schema({ equipoId: { type: String, required: true }, practicaId: { type: String, required: true }, inscripcionId: { type: String, required: true }, fecha: { type: String, required: true }, estado: { type: String, required: true, enum: ['PRESENTE', 'AUSENTE', 'RETARDO', 'JUSTIFICADA'] } }, { timestamps: true });
AttendanceSchema.index({ practicaId: 1, inscripcionId: 1 }, { unique: true });
const Favorite = mongoose.model('FavoritoDeportivo', FavoriteSchema);
const Attendance = mongoose.model('AsistenciaPractica', AttendanceSchema);
const dto = (doc) => ({ ...doc.toObject(), id: String(doc._id) });

async function upsert(Model, filter, fields) {
  try { return await Model.findOneAndUpdate(filter, { $set: fields }, { upsert: true, new: true, runValidators: true }); }
  catch (error) {
    if (error.code !== 11000) throw error;
    return Model.findOneAndUpdate(filter, { $set: fields }, { new: true, runValidators: true });
  }
}
export function createTeamActivityRepository() {
  return {
    async favorites(usuarioId) { return (await Favorite.find({ usuarioId })).map(dto); },
    async setFavorite(usuarioId, equipoId, active) {
      if (active) await upsert(Favorite, { usuarioId, equipoId }, { usuarioId, equipoId });
      else await Favorite.deleteOne({ usuarioId, equipoId });
    },
    async attendance(equipoId) { return (await Attendance.find({ equipoId }).sort({ fecha: -1 })).map(dto); },
    async saveAttendance(input) { return dto(await upsert(Attendance, { practicaId: input.practicaId, inscripcionId: input.inscripcionId }, input)); }
  };
}
