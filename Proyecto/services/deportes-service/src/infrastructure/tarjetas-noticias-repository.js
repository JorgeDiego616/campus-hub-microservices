// Qué hace este archivo: guarda y lee las tarjetas de noticias en Mongo.
//
// Por qué lo creé: para que los casos de uso no sepan de Mongo y en las pruebas pueda
// pasarles uno en memoria, como en los demás repositorios.

import mongoose from 'mongoose';
import { TarjetaNoticiaModel } from './mongoose-models.js';

function toDto(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    titulo: doc.titulo,
    descripcion: doc.descripcion,
    color: doc.color,
    duracionHoras: doc.duracionHoras,
    imagenUrl: doc.imagenUrl ?? '',
    autorId: doc.autorId,
    creadaEn: doc.creadaEn,
    expiraEn: doc.expiraEn
  };
}

// Si el id no tiene forma de ObjectId, Mongo lanza CastError (saldría como 500). Mejor lo
// trato como "no existe".
const idValido = (id) => mongoose.isValidObjectId(id);

export function createTarjetasNoticiasRepository() {
  return {
    // Las más nuevas primero, para que se vayan apilando arriba conforme se crean.
    async listarVigentes(ahora) {
      const docs = await TarjetaNoticiaModel.find({ expiraEn: { $gt: ahora } }).sort({ creadaEn: -1 });
      return docs.map(toDto);
    },
    async contarVigentes(ahora) {
      return TarjetaNoticiaModel.countDocuments({ expiraEn: { $gt: ahora } });
    },
    async buscarVigente(id, ahora) {
      if (!idValido(id)) return null;
      return toDto(await TarjetaNoticiaModel.findOne({ _id: id, expiraEn: { $gt: ahora } }));
    },
    async crear(datos) {
      return toDto(await TarjetaNoticiaModel.create(datos));
    },
    async actualizar(id, cambios) {
      if (!idValido(id)) return null;
      return toDto(await TarjetaNoticiaModel.findByIdAndUpdate(id, { $set: cambios }, { new: true, runValidators: true }));
    },
    async borrar(id) {
      if (!idValido(id)) return null;
      return toDto(await TarjetaNoticiaModel.findByIdAndDelete(id));
    }
  };
}
