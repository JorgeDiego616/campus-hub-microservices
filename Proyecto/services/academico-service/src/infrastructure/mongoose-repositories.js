import {
  AjusteModel, AsignacionMateriaModel, CalificacionModel, CarreraModel, ExamenModel, FaltaModel,
  HorarioModel, HorasBecariasModel, HorasComplementariasModel, BeneficiarioBecaModel, InscripcionModel, MateriaModel,
  PerfilAcademicoModel, PeriodoModel, PlanAcademicoModel, SesionClaseModel, AsistenciaClaseModel
} from './mongoose-models.js';
import mongoose from 'mongoose';
import { RecursoNoEncontrado } from '../domain/errors.js'; // antes: new Error -> salía como 500

// Si el id viene mal formado (ej. "xx"), Mongoose truena con "Cast to ObjectId"
// y sale como error interno. Lo trato igual que "no existe" (NOT_FOUND).
const idValido = (id) => mongoose.isValidObjectId(id);

function dto(document) {
  if (!document) return null;
  const value = document.toObject ? document.toObject() : document;
  const { _id, __v, ...rest } = value;
  return { id: String(_id), ...Object.fromEntries(Object.entries(rest).map(([key, item]) => [key, item?._id ? String(item) : item])) };
}

function collectionRepository(Model) {
  return {
    async create(data) { return dto(await Model.create(data)); },
    async findAll() { return (await Model.find({}).sort({ createdAt: -1 })).map(dto); },
    async findById(id) { return idValido(id) ? dto(await Model.findById(id)) : null; },
    async findByIds(ids) { return (await Model.find({ _id: { $in: ids } })).map(dto); },
    async requireById(id) { const document = (idValido(id) ? await Model.findById(id) : null); if (!document) throw new RecursoNoEncontrado('El recurso solicitado no existe.'); return dto(document); }
  };
}

// Código de MongoDB cuando un índice único rechaza el documento.
const CLAVE_DUPLICADA = 11000;

async function actualizarCatalogo(Model, id, data, conClave = false) {
  const duplicate = await Model.findOne({ nombre: data.nombre, _id: { $ne: id } }).collation({ locale: 'es', strength: 1 });
  if (duplicate) return null;
  try {
    const fields = { ...data };
    if (conClave) fields.clave = data.nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const result = await Model.findByIdAndUpdate(id, { $set: fields }, { new: true, runValidators: true });
    if (!result) throw new RecursoNoEncontrado('El registro ya no existe.');
    return dto(result);
  } catch (error) {
    if (error?.code === CLAVE_DUPLICADA) return null;
    throw error;
  }
}

const carreraRepository = {
  actualizarSinRepetir: (id, data) => actualizarCatalogo(CarreraModel, id, data),
  ...collectionRepository(CarreraModel),

  async findCatalogo() {
    return (await CarreraModel.find({ enCatalogo: true }).sort({ nombre: 1 }).collation({ locale: 'es' })).map(dto);
  },

  // Regresa null si la carrera ya estaba en el catálogo. strength: 1 compara sin
  // fijarse en mayúsculas ni acentos ("architecture" = "Architecture").
  async guardarEnCatalogo(nombre) {
    const existente = await CarreraModel.findOne({ nombre }).collation({ locale: 'es', strength: 1 });
    if (existente?.enCatalogo) return null;

    // Si es una de las viejas, la vuelvo a ofrecer en vez de duplicarla: así
    // conserva su id y sus horarios.
    if (existente) {
      existente.enCatalogo = true;
      return dto(await existente.save());
    }

    try {
      return dto(await CarreraModel.create({ nombre, enCatalogo: true }));
    } catch (error) {
      // Dos personas crearon la misma al mismo tiempo: gana la primera.
      if (error?.code === CLAVE_DUPLICADA) return null;
      throw error;
    }
  }
};

const materiaRepository = {
  actualizarSinRepetir: (id, data) => actualizarCatalogo(MateriaModel, id, data, true),
  ...collectionRepository(MateriaModel),

  // Regresa null si ya existe una que se llame igual. La busco por nombre porque las
  // viejas no tienen clave; la clave es para cuando dos personas la crean a la vez.
  async crearSinRepetir(materia) {
    const existente = await MateriaModel.findOne({ nombre: materia.nombre }).collation({ locale: 'es', strength: 1 });
    if (existente) return null;

    try {
      const clave = materia.nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      return dto(await MateriaModel.create({ ...materia, clave }));
    } catch (error) {
      if (error?.code === CLAVE_DUPLICADA) return null;
      throw error;
    }
  }
};

// dto no toca las listas, y los ids que traen adentro deben salir como texto.
function conCarreras(document) {
  const value = dto(document);
  return value && { ...value, carreraIds: (value.carreraIds ?? []).map(String) };
}

// Regresa null si Mongo lo rechaza por repetido.
async function siNoSeRepite(guardar) {
  try {
    return await guardar();
  } catch (error) {
    if (error?.code === CLAVE_DUPLICADA) return null;
    throw error;
  }
}

const planRepository = {
  async findAll(periodoId) {
    if (periodoId && !idValido(periodoId)) return [];
    return (await PlanAcademicoModel.find(periodoId ? { periodoId } : {}).sort({ nombre: 1 }).collation({ locale: 'es' })).map(conCarreras);
  },
  async findById(id) { return idValido(id) ? conCarreras(await PlanAcademicoModel.findById(id)) : null; },
  async create(data) { return siNoSeRepite(async () => conCarreras(await PlanAcademicoModel.create(data))); },
  async delete(id) { await PlanAcademicoModel.findByIdAndDelete(id); },
  async update(id, data) {
    return siNoSeRepite(async () => conCarreras(
      await PlanAcademicoModel.findByIdAndUpdate(id, data, { returnDocument: 'after', runValidators: true })
    ));
  }
};

const LIMITE_MATERIAS = 'limiteMaterias';

const ajusteRepository = {
  // null si nadie lo ha cambiado.
  async leerLimite() { return (await AjusteModel.findById(LIMITE_MATERIAS))?.valor ?? null; },
  async guardarLimite(valor) { await AjusteModel.findByIdAndUpdate(LIMITE_MATERIAS, { valor }, { upsert: true, runValidators: true }); }
};

export function createMongooseRepositories() {
  const carreras = carreraRepository;
  const materias = materiaRepository;
  const periodos = {
    ...collectionRepository(PeriodoModel),
    // null si ya hay un periodo con ese nombre. Antes salía como error interno.
    async crearSinRepetir(periodo) { return siNoSeRepite(async () => dto(await PeriodoModel.create(periodo))); },
    // Sin runValidators: el que compara las fechas no funciona al editar, porque ahí no ve
    // el periodo completo. Las fechas ya las revisó la entidad Periodo.
    async actualizarSinRepetir(id, data) {
      return siNoSeRepite(async () => dto(await PeriodoModel.findByIdAndUpdate(id, data, { returnDocument: 'after' })));
    },
    async eliminar(id) { await PeriodoModel.findByIdAndDelete(id); },
    async tieneExamenesFuera(periodoId, inicio, fin) {
      return Boolean(await ExamenModel.exists({ periodoId, $or: [{ fecha: { $lt: inicio } }, { fecha: { $gt: fin } }] }));
    },
    // Lo primero que encuentre que lo esté usando, o null. El texto es para el usuario.
    async queLoUsa(periodoId) {
      const usos = [
        [PlanAcademicoModel, 'academic plans'],
        [AsignacionMateriaModel, 'assigned subjects'],
        [ExamenModel, 'exams'],
        [HorasBecariasModel, 'scholarship hours'],
        [HorasComplementariasModel, 'complementary hours']
      ];
      for (const [Model, texto] of usos) if (await Model.exists({ periodoId })) return texto;
      return null;
    }
  };
  return {
    carreras,
    materias,
    periodos,
    planes: planRepository,
    ajustes: ajusteRepository,
    perfiles: {
      async findAll() { return (await PerfilAcademicoModel.find({})).map(dto); },
      async upsertByUser(data) { return dto(await PerfilAcademicoModel.findOneAndUpdate({ usuarioId: data.usuarioId }, data, { returnDocument: 'after', upsert: true, runValidators: true })); },
      // Si el alumno ya tenía perfil solo le cambia la carrera: su semestre y sus
      // créditos se quedan. Si no tenía, empieza en el semestre 1.
      async asignarCarrera(usuarioId, carreraId) {
        return dto(await PerfilAcademicoModel.findOneAndUpdate(
          { usuarioId },
          { $set: { carreraId }, $setOnInsert: { semestre: 1, creditosAcumulados: 0 } },
          { returnDocument: 'after', upsert: true, runValidators: true }
        ));
      },
      async findByUser(usuarioId) { return dto(await PerfilAcademicoModel.findOne({ usuarioId })); }
    },
    asignaciones: {
      async findByPlan(planId) { return (await AsignacionMateriaModel.find({ planId })).map(conCarreras); },
      async findByPlanes(planIds) { return (await AsignacionMateriaModel.find({ planId: { $in: planIds } })).map(conCarreras); },
      async findById(id) { return idValido(id) ? conCarreras(await AsignacionMateriaModel.findById(id)) : null; },
      async update(id, data) { await AsignacionMateriaModel.findByIdAndUpdate(id, data, { runValidators: true }); },
      async delete(id) { await AsignacionMateriaModel.findByIdAndDelete(id); },
      // Solo las que vienen de algún plan.
      async findDePlanes(periodoId) { return (await AsignacionMateriaModel.find({ periodoId, planId: { $ne: null } })).map(conCarreras); },
      async create(data) { return dto(await AsignacionMateriaModel.create(data)); },
      async requireById(id) { const document = (idValido(id) ? await AsignacionMateriaModel.findById(id) : null); if (!document) throw new RecursoNoEncontrado('La asignación solicitada no existe.'); return dto(document); },
      async findAll(periodoId) { return (await AsignacionMateriaModel.find(periodoId ? { periodoId } : {}).sort({ grupo: 1 })).map(conCarreras); },
      async findByProfessor(profesorId, periodoId) { return (await AsignacionMateriaModel.find({ profesorId, ...(periodoId ? { periodoId } : {}) }).sort({ grupo: 1 })).map(dto); },
      async findByStudent(alumnoId, periodoId) { const enrollments = await InscripcionModel.find({ alumnoId }); const ids = enrollments.map(({ asignacionMateriaId }) => asignacionMateriaId); return (await AsignacionMateriaModel.find({ _id: { $in: ids }, ...(periodoId ? { periodoId } : {}) })).map(dto); }
    },
    inscripciones: {
      async findByAssignment(asignacionMateriaId) { return (await InscripcionModel.find({ asignacionMateriaId }).sort({ createdAt: 1 })).map(dto); },
      async exists(alumnoId, asignacionMateriaId) { return Boolean(await InscripcionModel.exists({ alumnoId, asignacionMateriaId })); },
      async create(data) { return dto(await InscripcionModel.create(data)); },
      async findByStudent(alumnoId) { return (await InscripcionModel.find({ alumnoId }).sort({ createdAt: -1 })).map(dto); },
      async findAlumnoIdsByAsignacion(asignacionMateriaId) { return (await InscripcionModel.distinct('alumnoId', { asignacionMateriaId })).map(String); },
      async findByStudentForProfessor(alumnoId, profesorId) {
        const assignments = await AsignacionMateriaModel.find({ profesorId }).select('_id');
        return (await InscripcionModel.find({ alumnoId, asignacionMateriaId: { $in: assignments.map(({ _id }) => _id) } }).sort({ createdAt: -1 })).map(dto);
      },
      async requireById(id) { const document = (idValido(id) ? await InscripcionModel.findById(id) : null); if (!document) throw new RecursoNoEncontrado('La inscripción solicitada no existe.'); return dto(document); }
    },
    calificaciones: { async create(data) { return dto(await CalificacionModel.create(data)); }, async findByInscripcion(inscripcionId) { return (await CalificacionModel.find({ inscripcionId }).sort({ fechaRegistro: -1 })).map(dto); } },
    faltas: { async create(data) { return dto(await FaltaModel.create(data)); }, async findByInscripcion(inscripcionId) { return (await FaltaModel.find({ inscripcionId }).sort({ fecha: -1 })).map(dto); } },
    sesionesClase: {
      async findByAssignment(asignacionMateriaId) { return (await SesionClaseModel.find({ asignacionMateriaId }).sort({ fecha: 1 })).map(dto); },
      async findOrCreate(asignacionMateriaId, fecha) {
        const filtro = { asignacionMateriaId, fecha };
        try { return dto(await SesionClaseModel.findOneAndUpdate(filtro, { $setOnInsert: filtro }, { upsert: true, returnDocument: 'after', runValidators: true })); }
        catch (error) { if (error?.code !== 11000) throw error; const existente = await SesionClaseModel.findOne(filtro); if (!existente) throw error; return dto(existente); }
      }
    },
    asistenciasClase: {
      async findByEnrollment(inscripcionId) { return (await AsistenciaClaseModel.find({ inscripcionId })).map(dto); },
      async upsert(sesionId, inscripcionId, estado) {
        const filtro = { sesionId, inscripcionId };
        try { return dto(await AsistenciaClaseModel.findOneAndUpdate(filtro, { $set: { estado } }, { upsert: true, returnDocument: 'after', runValidators: true })); }
        catch (error) { if (error?.code !== 11000) throw error; const actualizado = await AsistenciaClaseModel.findOneAndUpdate(filtro, { $set: { estado } }, { returnDocument: 'after', runValidators: true }); if (!actualizado) throw error; return dto(actualizado); }
      }
    },
    examenes: { async create(data) { return dto(await ExamenModel.create(data)); }, async findByAsignacion(asignacionMateriaId) { return (await ExamenModel.find({ asignacionMateriaId }).sort({ fecha: 1 })).map(dto); } },
  horasBecarias: {
    async create(data) { try { return dto(await HorasBecariasModel.create(data)); } catch (error) { if (error.code === 11000) return null; throw error; } },
    async findByAlumno(alumnoId) { return (await HorasBecariasModel.find({ alumnoId }).sort({ createdAt: -1 })).map(dto); },
    async findByAlumnoPeriodo(alumnoId, periodoId) { return (await HorasBecariasModel.find({ alumnoId, periodoId }).sort({ createdAt: -1 })).map(dto); },
    async totals() { return HorasBecariasModel.aggregate([{ $group: { _id: { alumnoId: '$alumnoId', periodoId: '$periodoId' }, horas: { $sum: '$horas' } } }]); }
  },
  beneficiarios: {
    async findByAlumno(alumnoId) { return dto(await BeneficiarioBecaModel.findOne({ alumnoId })); },
    async list() { return (await BeneficiarioBecaModel.find({}).sort({ createdAt: -1 })).map(dto); },
    async assign(data) { return dto(await BeneficiarioBecaModel.findOneAndUpdate({ alumnoId: data.alumnoId }, { $set: data }, { upsert: true, new: true, runValidators: true })); }
  },
    horasComplementarias: { async create(data) { return dto(await HorasComplementariasModel.create(data)); } },
    horarios: {
      async create(data) { return dto(await HorarioModel.create(data)); },
      async requireById(id) { const document = (idValido(id) ? await HorarioModel.findById(id) : null); if (!document) throw new RecursoNoEncontrado('La sesión de horario solicitada no existe.'); return dto(document); },
      async update(id, data) { const document = (idValido(id) ? await HorarioModel.findByIdAndUpdate(id, data, { returnDocument: 'after', runValidators: true }) : null); if (!document) throw new RecursoNoEncontrado('La sesión de horario solicitada no existe.'); return dto(document); },
      async delete(id) { const document = (idValido(id) ? await HorarioModel.findByIdAndDelete(id) : null); if (!document) throw new RecursoNoEncontrado('La sesión de horario solicitada no existe.'); return dto(document); },
      // Si uno falla no se guarda ninguno: primero se validan todos.
      async createMany(lista) { return (await HorarioModel.insertMany(lista)).map(dto); },
      async deleteMany(ids) { await HorarioModel.deleteMany({ _id: { $in: ids } }); },
      async findByAsignaciones(asignacionIds) { return (await HorarioModel.find({ asignacionMateriaId: { $in: asignacionIds } }).sort({ diaSemana: 1, horaInicio: 1 })).map(dto); },
      async findOverlapping({ asignacionIds, diaSemana, horaInicio, horaFin, aula, excludeId }) {
        const filter = { asignacionMateriaId: { $in: asignacionIds }, diaSemana, horaInicio: { $lt: horaFin }, horaFin: { $gt: horaInicio } };
        if (aula) filter.aula = aula;
        if (excludeId) filter._id = { $ne: excludeId };
        return (await HorarioModel.find(filter)).map(dto);
      }
    }
  };
}
