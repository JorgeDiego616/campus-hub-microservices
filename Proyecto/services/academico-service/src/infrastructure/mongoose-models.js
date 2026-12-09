import mongoose from 'mongoose';

const { Schema } = mongoose;
const requiredReference = { type: Schema.Types.ObjectId, required: true };

// enCatalogo = se puede elegir en la app. Las carreras viejas no lo tienen guardado y
// cuentan como false: ya no se ofrecen, pero sus horarios siguen funcionando.
const CarreraSchema = new Schema({ nombre: { type: String, required: true, trim: true, unique: true }, enCatalogo: { type: Boolean, default: false } }, { timestamps: true });
// clave es el nombre en minúsculas y sin acentos, y no se puede repetir. No puse el unique
// en nombre porque ya había materias viejas repetidas; esas no tienen clave (por eso sparse).
const MateriaSchema = new Schema({ nombre: { type: String, required: true, trim: true }, clave: { type: String, unique: true, sparse: true }, creditos: { type: Number, required: true, min: 0 } }, { timestamps: true });
const PeriodoSchema = new Schema({ nombre: { type: String, required: true, trim: true, unique: true }, fechaInicio: { type: Date, required: true }, fechaFin: { type: Date, required: true } }, { timestamps: true });
PeriodoSchema.path('fechaFin').validate(function validateEndDate(value) { return value >= this.fechaInicio; }, 'La fecha final debe ser posterior a la inicial.');
const PerfilAcademicoSchema = new Schema({ usuarioId: { ...requiredReference, unique: true }, carreraId: { ...requiredReference, ref: 'Carrera' }, semestre: { type: Number, required: true, min: 1, validate: Number.isInteger }, creditosAcumulados: { type: Number, default: 0, min: 0 }, calificacionGeneral: { type: Number, default: null, min: 0, max: 10 } }, { timestamps: true });
// planId, carreraIds y profesorNombre solo los llevan las materias que se agregan desde un
// plan académico. Guardo el nombre del profesor porque un alumno no puede pedírselo a seguridad.
const AsignacionMateriaSchema = new Schema({ materiaId: { ...requiredReference, ref: 'Materia' }, profesorId: requiredReference, periodoId: { ...requiredReference, ref: 'Periodo' }, grupo: { type: String, required: true, trim: true }, planId: { type: Schema.Types.ObjectId, ref: 'PlanAcademico', default: null }, profesorNombre: { type: String, default: null }, carreraIds: [{ type: Schema.Types.ObjectId, ref: 'Carrera' }] }, { timestamps: true });
const PlanAcademicoSchema = new Schema({
  nombre: { type: String, required: true, trim: true },
  periodoId: { ...requiredReference, ref: 'Periodo' },
  carreraIds: [{ type: Schema.Types.ObjectId, ref: 'Carrera' }]
}, { timestamps: true });
// El nombre no se repite en el mismo periodo. strength: 1 compara sin fijarse en
// mayúsculas ni acentos.
PlanAcademicoSchema.index({ periodoId: 1, nombre: 1 }, { unique: true, collation: { locale: 'es', strength: 1 } });
// Ajustes que se cambian desde la app. Por ahora solo hay uno: el límite de materias.
const AjusteSchema = new Schema({ _id: String, valor: { type: Number, required: true } }, { timestamps: true });
const InscripcionSchema = new Schema({ alumnoId: requiredReference, asignacionMateriaId: { ...requiredReference, ref: 'AsignacionMateria' }, estado: { type: String, required: true, default: 'ACTIVA', trim: true } }, { timestamps: true });
InscripcionSchema.index({ alumnoId: 1, asignacionMateriaId: 1 }, { unique: true });
const CalificacionSchema = new Schema({ inscripcionId: { ...requiredReference, ref: 'Inscripcion' }, valor: { type: Number, required: true, min: 0, max: 10 }, fechaRegistro: { type: Date, required: true, default: Date.now } }, { timestamps: true });
const FaltaSchema = new Schema({ inscripcionId: { ...requiredReference, ref: 'Inscripcion' }, fecha: { type: Date, required: true }, tipo: { type: String, required: true, trim: true }, observacion: { type: String, default: null, trim: true } }, { timestamps: true });
const SesionClaseSchema = new Schema({ asignacionMateriaId: { ...requiredReference, ref: 'AsignacionMateria' }, fecha: { type: String, required: true } }, { timestamps: true });
SesionClaseSchema.index({ asignacionMateriaId: 1, fecha: 1 }, { unique: true });
const AsistenciaClaseSchema = new Schema({ sesionId: { ...requiredReference, ref: 'SesionClase' }, inscripcionId: { ...requiredReference, ref: 'Inscripcion' }, estado: { type: String, required: true, enum: ['PRESENTE', 'AUSENTE', 'RETARDO', 'JUSTIFICADA'] } }, { timestamps: true });
AsistenciaClaseSchema.index({ sesionId: 1, inscripcionId: 1 }, { unique: true });
const ExamenSchema = new Schema({ asignacionMateriaId: { ...requiredReference, ref: 'AsignacionMateria' }, periodoId: { ...requiredReference, ref: 'Periodo' }, fecha: { type: Date, required: true }, ubicacionId: { type: Schema.Types.ObjectId, required: true } }, { timestamps: true });
const horasSchema = { alumnoId: requiredReference, periodoId: { ...requiredReference, ref: 'Periodo' }, horas: { type: Number, required: true, min: 0 }, concepto: { type: String, required: true, trim: true } };
const HorasBecariasSchema = new Schema(horasSchema, { timestamps: true });
HorasBecariasSchema.index({ alumnoId: 1, periodoId: 1, concepto: 1 }, { unique: true });
const BeneficiarioBecaSchema = new Schema({
  alumnoId: { ...requiredReference, unique: true }, periodoId: { ...requiredReference, ref: 'Periodo' },
  metaHoras: { type: Number, required: true, min: 0 }, estado: { type: String, enum: ['ACTIVO', 'SUSPENDIDO', 'FINALIZADO'], default: 'ACTIVO' },
  asignadoPor: { type: Schema.Types.ObjectId, required: true }
}, { timestamps: true });
const HorasComplementariasSchema = new Schema(horasSchema, { timestamps: true });

// Sesión de horario: un bloque semanal de una asignación (materia + grupo + profesor + periodo)
const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const HorarioSchema = new Schema({
  asignacionMateriaId: { ...requiredReference, ref: 'AsignacionMateria' },
  diaSemana: { type: Number, required: true, min: 1, max: 7, validate: Number.isInteger },
  horaInicio: { type: String, required: true, match: [FORMATO_HORA, 'La hora de inicio debe tener el formato HH:mm.'] },
  horaFin: { type: String, required: true, match: [FORMATO_HORA, 'La hora final debe tener el formato HH:mm.'] },
  aula: { type: String, default: null, trim: true },
  carreraIds: [{ type: Schema.Types.ObjectId, ref: 'Carrera' }]
}, { timestamps: true });
HorarioSchema.index({ asignacionMateriaId: 1, diaSemana: 1, horaInicio: 1 });

export const CarreraModel = mongoose.model('Carrera', CarreraSchema);
export const MateriaModel = mongoose.model('Materia', MateriaSchema);
export const PeriodoModel = mongoose.model('Periodo', PeriodoSchema);
export const PerfilAcademicoModel = mongoose.model('PerfilAcademico', PerfilAcademicoSchema);
export const AsignacionMateriaModel = mongoose.model('AsignacionMateria', AsignacionMateriaSchema);
export const PlanAcademicoModel = mongoose.model('PlanAcademico', PlanAcademicoSchema, 'planesacademicos');
export const AjusteModel = mongoose.model('Ajuste', AjusteSchema);
export const InscripcionModel = mongoose.model('Inscripcion', InscripcionSchema);
export const CalificacionModel = mongoose.model('Calificacion', CalificacionSchema);
export const FaltaModel = mongoose.model('Falta', FaltaSchema);
export const SesionClaseModel = mongoose.model('SesionClase', SesionClaseSchema);
export const AsistenciaClaseModel = mongoose.model('AsistenciaClase', AsistenciaClaseSchema);
export const ExamenModel = mongoose.model('Examen', ExamenSchema);
export const HorasBecariasModel = mongoose.model('HorasBecarias', HorasBecariasSchema);
export const BeneficiarioBecaModel = mongoose.model('BeneficiarioBeca', BeneficiarioBecaSchema);
export const HorasComplementariasModel = mongoose.model('HorasComplementarias', HorasComplementariasSchema);
export const HorarioModel = mongoose.model('Horario', HorarioSchema);
