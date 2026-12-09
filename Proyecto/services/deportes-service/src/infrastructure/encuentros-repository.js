// Qué hace este archivo: guarda y lee los partidos sencillos de la app (encuentros) en Mongo.
//
// Por qué lo creé: para que los casos de uso no sepan de Mongo y en las pruebas pueda
// pasarles uno en memoria, como en los demás repositorios.

import mongoose from 'mongoose';
import { EncuentroModel } from './mongoose-models.js';

function toDto(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    equipoLocalId: doc.equipoLocalId,
    equipoVisitanteId: doc.equipoVisitanteId,
    deporte: doc.deporte,
    categoria: doc.categoria,
    iniciaEn: doc.iniciaEn,
    creadoPor: doc.creadoPor,
    finalizadoEn: doc.finalizadoEn ?? null,
    finalizadoPor: doc.finalizadoPor ?? null,
    marcadorLocal: doc.marcadorLocal ?? null,
    marcadorVisitante: doc.marcadorVisitante ?? null
  };
}

// Con un id mal formado Mongo lanza CastError (saldría como 500). Lo trato como "no existe".
const idValido = (id) => mongoose.isValidObjectId(id);

export function createEncuentrosRepository() {
  return {
    // Por fecha de inicio, el más próximo primero.
    async listar() {
      return (await EncuentroModel.find({}).sort({ iniciaEn: 1 })).map(toDto);
    },
    async buscar(id) {
      return idValido(id) ? toDto(await EncuentroModel.findById(id)) : null;
    },
    async crear(datos) {
      return toDto(await EncuentroModel.create(datos));
    },
    // Equipos y fecha: solo si todavía no terminó.
    async actualizarSinTerminar(id, cambios) {
      if (!idValido(id)) return null;
      return toDto(await EncuentroModel.findOneAndUpdate(
        { _id: id, finalizadoEn: null }, { $set: cambios }, { new: true, runValidators: true }
      ));
    },
    // Con finalizadoEn: null en el filtro, si dos lo finalizan al mismo tiempo solo gana uno
    // y el otro recibe null (ya estaba finalizado).
    async finalizar(id, datos) {
      if (!idValido(id)) return null;
      return toDto(await EncuentroModel.findOneAndUpdate(
        { _id: id, finalizadoEn: null }, { $set: datos }, { new: true, runValidators: true }
      ));
    },
    async corregirMarcador(id, marcador) {
      if (!idValido(id)) return null;
      return toDto(await EncuentroModel.findOneAndUpdate(
        { _id: id, finalizadoEn: { $ne: null } }, { $set: marcador }, { new: true, runValidators: true }
      ));
    },
    async borrar(id) {
      return idValido(id) ? toDto(await EncuentroModel.findByIdAndDelete(id)) : null;
    }
  };
}
