import mongoose from 'mongoose';
import { CUPO_POR_DEFECTO } from '../domain/cupo.js';
import { COLORES_TARJETA, DURACIONES_HORAS } from '../domain/tarjeta-noticia.js';

// 1. Definir el subesquema de Practica primero
const PracticaSchema = new mongoose.Schema({
  fecha: {
    type: String, // formato YYYY-MM-DD
    required: [true, 'La práctica necesita una fecha.']
  },
  horaInicio: {
    type: String, // formato HH:mm
    required: [true, 'Debes definir la hora de inicio.']
  },
  horaFin: {
    type: String,
    required: [true, 'Debes definir la hora de fin.']
  },
  ubicacionId: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'La práctica necesita una ubicación.'],
    ref: 'Espacio'
  }
});

// 2. Esquema del Equipo con el arreglo de prácticas incrustado
const EquipoSchema = new mongoose.Schema({
  nombre: { type: String, required: true },
  deporte: { type: String, required: true },
  categoria: {
    type: String,
    required: true,
    enum: ['VARONIL', 'FEMENIL', 'MIXTO'] // Validación de catálogo
  },
  // Opcionales: los equipos que ya estaban guardados no los tienen.
  entrenador: { type: String, default: '' },
  fotoUrl: { type: String, default: '' },
  // Id del usuario ENTRENADOR que tiene a cargo el equipo ("" = nadie). Como el
  // id vive en el equipo, un entrenador puede tener varios equipos.
  entrenadorId: { type: String, default: '' },
  // Cuántos alumnos caben y cuántos van. El default también aplica al leer
  // equipos viejos que no tienen estos campos guardados.
  cupo: { type: Number, default: CUPO_POR_DEFECTO, min: 1 },
  inscritos: { type: Number, default: 0, min: 0 },
  practicas: [PracticaSchema] // Incrustación NoSQL directa
});

// Forjado del Modelo de Datos
export const EquipoModel = mongoose.model('Equipo', EquipoSchema);

// Va en su propia colección y no dentro del equipo (como las prácticas) porque
// tiene datos personales: así no se leen cada vez que alguien abre los equipos.
const InscripcionSchema = new mongoose.Schema({
  posicion: { type: String, default: '', maxlength: 80 },
  equipoId: { type: String, required: true },
  usuarioId: { type: String, required: true }, // id del usuario (seguridad)
  nombre: { type: String, required: true },
  apellido: { type: String, required: true },
  matricula: { type: String, required: true },
  carrera: { type: String, required: true },
  semestre: { type: Number, required: true }
  // Le pongo el nombre de la colección porque Mongoose la llamaría "inscripcions".
}, { timestamps: true, collection: 'inscripciones' });

// Un estudiante solo se inscribe una vez por equipo, pero puede estar en varios.
// Si toca el botón dos veces rápido, Mongo rechaza la segunda (error 11000).
InscripcionSchema.index({ equipoId: 1, usuarioId: 1 }, { unique: true });
// Para buscar rápido los equipos de un estudiante (el de arriba empieza por equipo).
InscripcionSchema.index({ usuarioId: 1 });

export const InscripcionModel = mongoose.model('Inscripcion', InscripcionSchema);

// ==================================================
// Eventos y códigos QR (lo que la app tenía en mock)
// ==================================================

// El organizador y el portador van incrustados (igual que las prácticas en
// el equipo): siempre se leen junto con su evento/registro.
const PersonaSchema = new mongoose.Schema({
  nombre: { type: String, required: true },
  matricula: { type: String, default: '' },
  facultad: { type: String, default: '' },
  email: { type: String, default: null }
}, { _id: false });

const GeofenceSchema = new mongoose.Schema({
  lat: Number,
  lng: Number,
  radioM: Number
}, { _id: false });

const EventoSchema = new mongoose.Schema({
  // El id lo genera la app (un UUID en EventFormData), por eso no uso el
  // _id de Mongo como id del evento: así el id es el mismo en los dos lados.
  eventoId: { type: String, required: true, unique: true },
  titulo: { type: String, required: true },
  categoria: {
    type: String,
    required: true,
    enum: ['DEPORTIVO', 'ACADEMICO', 'CULTURAL_ARTISTICA'] // mismo catálogo que domain/evento.js
  },
  sede: { type: String, required: true },
  fecha: { type: String, required: true }, // AAAA-MM-DD (hora de CDMX)
  horaInicio: { type: String, required: true }, // HH:mm
  horaFin: { type: String, required: true },
  organizador: { type: PersonaSchema, required: true },
  capacidad: { type: Number, required: true, min: 1 },
  estado: { type: String, enum: ['ACTIVO', 'CANCELADO'], default: 'ACTIVO' },
  canceladoEn: { type: Date, default: null },
  // Contador de lugares ocupados. Lo subo con $inc en la misma operación que
  // revisa la capacidad, así dos registros al mismo tiempo no pueden pasarse
  // del cupo (ver reservarLugar en mongoose-repositories.js).
  inscritos: { type: Number, default: 0, min: 0 },
  qrToken: { type: String, required: true, unique: true },
  puertaEntrada: { type: String, required: true },
  validoDesde: { type: Date, required: true },
  validoHasta: { type: Date, required: true },
  creadoPor: { type: String, required: true } // id del usuario (seguridad)
}, { timestamps: true });

const RegistroEventoSchema = new mongoose.Schema({
  registroId: { type: String, required: true, unique: true },
  eventoId: { type: String, required: true },
  // Email/matrícula en minúsculas, o "usuario:<id>" en pases dinámicos.
  clavePortador: { type: String, required: true },
  portador: { type: PersonaSchema, required: true },
  usuarioId: { type: String, default: null },
  modo: {
    type: String,
    required: true,
    enum: ['EVENTO_ESTATICO', 'PASE_DINAMICO']
  },
  qrToken: { type: String, required: true, unique: true },
  // Solo en pases dinámicos: cuándo deja de servir el token actual.
  qrExpiraEn: { type: Date, default: null },
  estado: {
    type: String,
    enum: ['ACTIVO', 'USADO', 'CANCELADO'],
    default: 'ACTIVO'
  },
  usadoEn: { type: Date, default: null },
  usadoEnPuerta: { type: String, default: null },
  validoDesde: { type: Date, required: true },
  validoHasta: { type: Date, required: true },
  seguridad: {
    qrTtlSeconds: { type: Number, default: null },
    geofence: { type: GeofenceSchema, default: null }
  },
  registradoPor: { type: String, required: true }
}, { timestamps: true });

// Una persona solo se registra una vez por evento. Con el índice único, si
// llegan dos peticiones iguales al mismo tiempo, Mongo rechaza la segunda
// (error 11000) aunque las dos hayan pasado la revisión de "ya existe".
RegistroEventoSchema.index({ eventoId: 1, clavePortador: 1 }, { unique: true });
RegistroEventoSchema.index({ usuarioId: 1, createdAt: -1 });

export const EventoModel = mongoose.model('Evento', EventoSchema);
export const RegistroEventoModel = mongoose.model('RegistroEvento', RegistroEventoSchema);

const TorneoSchema = new mongoose.Schema({
  torneoId: { type: String, required: true, unique: true },
  nombre: { type: String, required: true, maxlength: 160 },
  deporte: { type: String, required: true, maxlength: 80 },
  categoria: { type: String, required: true, maxlength: 80 },
  descripcion: { type: String, default: '', maxlength: 1000 },
  estado: { type: String, enum: ['BORRADOR', 'ACTIVO', 'FINALIZADO', 'CANCELADO'], default: 'BORRADOR' },
  iniciaEn: { type: Date, required: true },
  terminaEn: { type: Date, required: true },
  sede: { type: String, default: '', maxlength: 160 },
  creadoPor: { type: String, required: true }
}, { timestamps: true });

const ParticipanteTorneoSchema = new mongoose.Schema({
  torneoId: { type: String, required: true }, equipoId: { type: String, required: true },
  registradoPor: { type: String, required: true }
}, { timestamps: true });
ParticipanteTorneoSchema.index({ torneoId: 1, equipoId: 1 }, { unique: true });

const PartidoSchema = new mongoose.Schema({
  partidoId: { type: String, required: true, unique: true }, torneoId: { type: String, required: true },
  equipoLocalId: { type: String, required: true }, equipoVisitanteId: { type: String, required: true },
  iniciaEn: { type: Date, required: true }, sede: { type: String, required: true, maxlength: 160 },
  estado: { type: String, enum: ['PROGRAMADO', 'EN_CURSO', 'FINALIZADO', 'CANCELADO'], default: 'PROGRAMADO' },
  marcadorLocal: { type: Number, default: null, min: 0 }, marcadorVisitante: { type: Number, default: null, min: 0 },
  resultadoRegistradoPor: { type: String, default: null }
}, { timestamps: true });
PartidoSchema.index({ torneoId: 1, iniciaEn: 1 });
PartidoSchema.index({ equipoLocalId: 1, iniciaEn: 1 });
PartidoSchema.index({ equipoVisitanteId: 1, iniciaEn: 1 });

export const TorneoModel = mongoose.model('Torneo', TorneoSchema);
export const ParticipanteTorneoModel = mongoose.model('ParticipanteTorneo', ParticipanteTorneoSchema);
export const PartidoModel = mongoose.model('Partido', PartidoSchema);

const NoticiaSchema = new mongoose.Schema({
  noticiaId: { type: String, required: true, unique: true }, titulo: { type: String, required: true, maxlength: 180 },
  resumen: { type: String, required: true, maxlength: 400 }, contenido: { type: String, required: true, maxlength: 20000 },
  categoria: { type: String, required: true, maxlength: 80 }, imagen: { type: String, default: '', maxlength: 300 },
  estado: { type: String, enum: ['BORRADOR', 'PUBLICADA', 'ARCHIVADA'], default: 'BORRADOR' }, destacada: { type: Boolean, default: false },
  autorId: { type: String, required: true }, fechaNoticia: { type: String, required: true }, fechaPublicacion: { type: Date, default: null }
}, { timestamps: true });
NoticiaSchema.index({ estado: 1, categoria: 1, fechaPublicacion: -1 });
export const NoticiaModel = mongoose.model('Noticia', NoticiaSchema);

const VarianteProductoSchema = new mongoose.Schema({ nombre: { type: String, required: true }, precioCentavos: { type: Number, required: true, min: 0 }, inventario: { type: Number, required: true, min: 0 }, disponible: { type: Boolean, default: true } }, { _id: false });
const ProductoSchema = new mongoose.Schema({ productoId: { type: String, required: true, unique: true }, nombre: { type: String, required: true, maxlength: 160 }, descripcion: { type: String, default: '', maxlength: 2000 }, categoria: { type: String, required: true, maxlength: 80 }, imagen: { type: String, default: '' }, activo: { type: Boolean, default: true }, variantes: { type: [VarianteProductoSchema], required: true } }, { timestamps: true });
const PedidoSchema = new mongoose.Schema({ pedidoId: { type: String, required: true, unique: true }, alumnoId: { type: String, required: true }, estado: { type: String, enum: ['CREADO', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'CANCELADO'], default: 'CREADO' }, items: [{ productoId: String, productoNombre: String, variante: String, cantidad: Number, precioUnitarioCentavos: Number, subtotalCentavos: Number }], totalCentavos: { type: Number, required: true, min: 0 }, historial: [{ estado: String, cambiadoPor: String, cambiadoEn: Date }] }, { timestamps: true });
PedidoSchema.index({ alumnoId: 1, createdAt: -1 });
export const ProductoModel = mongoose.model('Producto', ProductoSchema);
export const PedidoModel = mongoose.model('Pedido', PedidoSchema);

const ActividadSchema = new mongoose.Schema({
  actividadId: { type: String, required: true, unique: true },
  titulo: { type: String, required: true, maxlength: 180 },
  descripcion: { type: String, required: true, maxlength: 20000 },
  categoria: { type: String, required: true, maxlength: 80 },
  fechaInicio: { type: String, required: true },
  fechaFin: { type: String, required: true },
  estado: { type: String, enum: ['BORRADOR', 'PUBLICADA', 'ARCHIVADA'], default: 'BORRADOR' },
  otorgaHorasBecarias: { type: Boolean, required: true, default: false },
  horasBecarias: { type: Number, min: 0, default: 0 },
  creadoPor: { type: String, required: true }
}, { timestamps: true });
ActividadSchema.index({ estado: 1, categoria: 1, fechaInicio: 1 });
export const ActividadModel = mongoose.model('Actividad', ActividadSchema);

// Tarjetas de noticias de la pestaña NEWS (domain/tarjeta-noticia.js). Son aparte de
// NoticiaSchema, que es lo que usa el web.
const TarjetaNoticiaSchema = new mongoose.Schema({
  titulo: { type: String, required: true, maxlength: 60 },
  descripcion: { type: String, required: true, maxlength: 300 },
  color: { type: String, required: true, enum: COLORES_TARJETA },
  duracionHoras: { type: Number, required: true, enum: DURACIONES_HORAS },
  imagenUrl: { type: String, default: '', maxlength: 500 },
  autorId: { type: String, required: true },
  creadaEn: { type: Date, required: true },
  expiraEn: { type: Date, required: true }
}, { timestamps: true });
// Índice TTL: Mongo borra solo la tarjeta cuando llega su expiraEn. Ojo: Mongo revisa esto
// más o menos cada minuto, por eso en las consultas también filtro expiraEn > ahora.
TarjetaNoticiaSchema.index({ expiraEn: 1 }, { expireAfterSeconds: 0 });
export const TarjetaNoticiaModel = mongoose.model('TarjetaNoticia', TarjetaNoticiaSchema);

// Partidos sencillos de la app (domain/encuentro.js). Son aparte de PartidoSchema, que es el
// de los torneos del web. El estado no se guarda: se calcula con iniciaEn y finalizadoEn.
const EncuentroSchema = new mongoose.Schema({
  equipoLocalId: { type: String, required: true },
  equipoVisitanteId: { type: String, required: true },
  // Los guardo para no tener que buscar los equipos al validar y por si luego borran uno.
  deporte: { type: String, required: true },
  categoria: { type: String, required: true },
  iniciaEn: { type: Date, required: true },
  creadoPor: { type: String, required: true },
  finalizadoEn: { type: Date, default: null },
  finalizadoPor: { type: String, default: null },
  marcadorLocal: { type: Number, default: null, min: 0, max: 999 },
  marcadorVisitante: { type: Number, default: null, min: 0, max: 999 }
}, { timestamps: true });
EncuentroSchema.index({ iniciaEn: 1 });
export const EncuentroModel = mongoose.model('Encuentro', EncuentroSchema);
