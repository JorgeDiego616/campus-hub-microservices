import mongoose from 'mongoose';
import { Permisos } from '../domain/permisos.js';

const RolSchema = new mongoose.Schema({
  nombre: {
    type: String,
    required: [true, 'El nombre del rol es obligatorio.'],
    unique: true,
    uppercase: true,
    trim: true
  }
});

const UsuarioSchema = new mongoose.Schema({
  matricula: {
    type: String,
    required: [true, 'La matrícula es obligatoria.'],
    unique: true
  },
  nombre: { type: String, required: true },
  // No es required porque los usuarios que ya existían no lo tienen y fallarían
  // al guardarse. Que venga en un registro nuevo lo revisa la entidad Usuario.
  apellido: { type: String, default: '' },
  email: {
    type: String,
    required: [true, 'El email es obligatorio.'],
    unique: true,
    // Segunda capa: aunque alguien se olvide de normalizarEmail(),
    // Mongoose lo guarda en minúsculas y sin espacios.
    lowercase: true,
    trim: true
  },
  passwordHash: {
    type: String,
    required: [true, 'La contraseña es obligatoria.']
  },
  rol: {
    type: String,
    required: true,
    uppercase: true,
    trim: true
  },
  // Solo los usa el COORDINADOR (ver domain/permisos.js).
  permisos: { type: [{ type: String, enum: Object.values(Permisos) }], default: [] },
  activo: { type: Boolean, default: true }
});

export const RolModel = mongoose.model('Rol', RolSchema);
export const UsuarioModel = mongoose.model('Usuario', UsuarioSchema);