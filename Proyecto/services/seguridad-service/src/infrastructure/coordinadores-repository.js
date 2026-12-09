// Qué hace este archivo: lee y guarda a los coordinadores en MongoDB.
//
// Por qué lo creé: para que los casos de uso no dependan de Mongoose.
import mongoose from 'mongoose';
import { ROL_CON_PERMISOS } from '../domain/permisos.js';
import { UsuarioModel } from './mongoose-models.js';

const FILTRO = { rol: ROL_CON_PERMISOS, activo: true };

export const coordinadoresRepository = {
  listar() {
    return UsuarioModel.find(FILTRO, { nombre: 1, apellido: 1, rol: 1, permisos: 1 })
      .sort({ nombre: 1, apellido: 1 })
      .collation({ locale: 'es' })
      .lean();
  },

  // Cualquier usuario activo, no solo coordinadores.
  buscar(id) {
    if (!mongoose.isValidObjectId(id)) return null;
    return UsuarioModel.findOne({ _id: id, activo: true }, { rol: 1, permisos: 1 }).lean();
  },

  // Regresa cómo estaba antes del cambio, o null si no existe o ya no es coordinador. El
  // rol va en el filtro por si se lo cambian justo en ese momento.
  cambiarPermisos(id, permisos) {
    if (!mongoose.isValidObjectId(id)) return null;
    return UsuarioModel.findOneAndUpdate({ _id: id, ...FILTRO }, { $set: { permisos } }).lean();
  }
};
