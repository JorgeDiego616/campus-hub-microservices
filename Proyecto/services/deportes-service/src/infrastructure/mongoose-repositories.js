import mongoose from 'mongoose';
import {
  EquipoModel,
  EventoModel,
  InscripcionModel,
  RegistroEventoModel
} from './mongoose-models.js';
import { CUPO_POR_DEFECTO } from '../domain/cupo.js';
import { RecursoNoEncontrado, ErrorDeDominio, ConflictoDeNegocio } from '../domain/errors.js'; // antes: new Error -> salía como 500

function toDto(doc) {
  if (!doc) return null;

  return {
    id: String(doc._id),
    nombre: doc.nombre,
    deporte: doc.deporte,
    categoria: doc.categoria,
    // Los equipos viejos no traen estos campos: regreso "" y no null, porque
    // en la app no aceptan null y tronaría al leerlos.
    entrenador: doc.entrenador ?? '',
    entrenadorId: doc.entrenadorId || null,
    fotoUrl: doc.fotoUrl ?? '',
    cupo: doc.cupo,
    inscritos: doc.inscritos,
    practicas: (doc.practicas ?? []).map((practica) => ({
      id: String(practica._id),
      fecha: practica.fecha,
      horaInicio: practica.horaInicio,
      horaFin: practica.horaFin,
      ubicacionId: String(practica.ubicacionId)
    }))
  };
}

export function createEquipoRepository() {
  return {
    async create(equipo) {
      const doc = await EquipoModel.create({
        nombre: equipo.nombre,
        deporte: equipo.deporte,
        categoria: equipo.categoria,
        entrenador: equipo.entrenador,
        fotoUrl: equipo.fotoUrl,
        practicas: equipo.practicas ?? []
      });

      return toDto(doc);
    },

    async findById(id) {
      // Con un id mal formado (ej. "xx") Mongoose tronaba con
      // "Cast to ObjectId failed" y salía como error interno. Para la app
      // es lo mismo que no existir: regreso null (y requireById da NOT_FOUND).
      if (!mongoose.isValidObjectId(id)) return null;

      const doc = await EquipoModel.findById(id);
      return toDto(doc);
    },

    async requireById(id) {
      const equipo = await this.findById(id);

      if (!equipo) {
        throw new RecursoNoEncontrado('The team does not exist.');
      }

      return equipo;
    },

    async findAll() {
      const docs = await EquipoModel.find({});
      return docs.map(toDto);
    },

    // ¿Ya hay otro equipo igual? strength: 1 hace que Mongo compare sin
    // fijarse en mayúsculas ni acentos ("Futbol" = "fútbol").
    async existeRepetido({ id, nombre, deporte, categoria }) {
      const filtro = { nombre, deporte, categoria };
      // Al editar, me salto el propio equipo. Con un id mal formado no filtro
      // nada (Mongoose tronaría); ese caso ya salió antes como NOT_FOUND.
      if (id && mongoose.isValidObjectId(id)) filtro._id = { $ne: id };

      const doc = await EquipoModel.findOne(filtro)
        .collation({ locale: 'es', strength: 1 });

      return doc !== null;
    },

    // Con $set solo cambio estos campos; las prácticas se quedan como están.
    // Regresa null si el equipo no existe.
    async update(equipo) {
      if (!mongoose.isValidObjectId(equipo.id)) return null;

      const doc = await EquipoModel.findByIdAndUpdate(
        equipo.id,
        {
          $set: {
            nombre: equipo.nombre,
            deporte: equipo.deporte,
            categoria: equipo.categoria,
            entrenador: equipo.entrenador,
            fotoUrl: equipo.fotoUrl
          }
        },
        // 'after' = regresarme el equipo ya editado, no como estaba antes.
        { returnDocument: 'after', runValidators: true }
      );

      return toDto(doc);
    },

    // Va aparte de update para que editar el equipo no cambie al entrenador.
    async updateEntrenador(id, { entrenadorId, entrenador }) {
      if (!mongoose.isValidObjectId(id)) return null;

      const doc = await EquipoModel.findByIdAndUpdate(
        id,
        { $set: { entrenadorId, entrenador } },
        { returnDocument: 'after' }
      );

      return toDto(doc);
    },

    // Cambia el cupo solo si caben los que ya están inscritos. Lo reviso dentro de
    // la misma operación: si leyera primero y guardara después, alguien se podría
    // inscribir justo en medio. Regresa null si no caben o si el equipo no existe.
    async updateCupo(id, cupo) {
      if (!mongoose.isValidObjectId(id)) return null;

      const doc = await EquipoModel.findOneAndUpdate(
        // Los equipos viejos no tienen "inscritos" guardado: cuentan como 0.
        { _id: id, $or: [{ inscritos: { $lte: cupo } }, { inscritos: { $exists: false } }] },
        { $set: { cupo } },
        { returnDocument: 'after', runValidators: true }
      );

      return toDto(doc);
    },

    // Revisa que haya lugar y lo ocupa en una sola operación, igual que en los
    // eventos: así dos estudiantes no pueden quedarse con el último lugar.
    // Regresa null si está lleno o si el equipo no existe.
    async reservarLugar(id) {
      if (!mongoose.isValidObjectId(id)) return null;

      const doc = await EquipoModel.findOneAndUpdate(
        {
          _id: id,
          // $ifNull es para los equipos viejos, que no tienen estos campos
          // guardados (los default de Mongoose no cuentan dentro de Mongo).
          $expr: {
            $lt: [{ $ifNull: ['$inscritos', 0] }, { $ifNull: ['$cupo', CUPO_POR_DEFECTO] }]
          }
        },
        { $inc: { inscritos: 1 } },
        { returnDocument: 'after' }
      );

      return toDto(doc);
    },

    // Deshace reservarLugar si al final la inscripción no se guardó.
    async liberarLugar(id) {
      if (!mongoose.isValidObjectId(id)) return;

      await EquipoModel.updateOne(
        { _id: id, inscritos: { $gt: 0 } },
        { $inc: { inscritos: -1 } }
      );
    },

    // Regresa el equipo borrado, o null si no existía.
    async deleteById(id) {
      if (!mongoose.isValidObjectId(id)) return null;

      const doc = await EquipoModel.findByIdAndDelete(id);
      return toDto(doc);
    },

    async addPractica(equipoId, practica) {
      const doc = await EquipoModel.findById(equipoId);

      if (!doc) {
        throw new RecursoNoEncontrado('The team does not exist.');
      }

      // ubicacionId es un ObjectId que apunta a un Espacio de mapa-service.
      // Si mandaban algo como "cancha-1", Mongoose tronaba al guardar
      // (CastError) y salía como error interno. Lo reviso antes con un
      // mensaje claro. Va aquí y no en el dominio porque "ser ObjectId" es
      // cosa de MongoDB, no una regla del negocio.
      if (!mongoose.isValidObjectId(practica.ubicacionId)) {
        throw new ErrorDeDominio('The practice location is not valid.');
      }

      doc.practicas.push(practica);

      const actualizado = await doc.save();

      return toDto(actualizado);
    },

    async reportePracticasPorDeporte() {
      const resultado = await EquipoModel.aggregate([
        {
          $unwind: '$practicas'
        },

        {
          $match: {
            'practicas.ubicacionId': {
              $exists: true
            }
          }
        },

        {
          $group: {
            _id: '$deporte',
            totalPracticas: {
              $sum: 1
            },
            equiposAsociados: {
              $addToSet: '$nombre'
            }
          }
        },

        {
          $sort: {
            totalPracticas: -1
          }
        }
      ]);

      return resultado.map((item) => ({
        deporte: item._id,
        totalPracticas: item.totalPracticas,
        equiposAsociados: item.equiposAsociados
      }));
    }
  };
}

// ==================================================
// Inscripciones a equipos
// ==================================================

function inscripcionToDto(doc) {
  if (!doc) return null;

  return {
    id: String(doc._id),
    equipoId: doc.equipoId,
    usuarioId: doc.usuarioId,
    posicion: doc.posicion ?? '',
    nombre: doc.nombre,
    apellido: doc.apellido,
    matricula: doc.matricula,
    carrera: doc.carrera,
    semestre: doc.semestre,
    inscritoEn: doc.createdAt
  };
}

export function createInscripcionRepository() {
  return {
    async updatePosition(equipoId, id, posicion) {
      if (!mongoose.isValidObjectId(id)) return null;
      return inscripcionToDto(await InscripcionModel.findOneAndUpdate({ _id: id, equipoId }, { $set: { posicion } }, { new: true, runValidators: true }));
    },
    async findByEquipoYUsuario(equipoId, usuarioId) {
      return inscripcionToDto(await InscripcionModel.findOne({ equipoId, usuarioId }));
    },

    // Regresa null si ya estaba inscrito (lo rechazó el índice único).
    async create(inscripcion) {
      try {
        return inscripcionToDto(await InscripcionModel.create(inscripcion));
      } catch (error) {
        if (esDuplicado(error, 'usuarioId')) return null;
        throw error;
      }
    },

    // Por apellido, como en una lista de asistencia. Con collation los acentos no
    // se van al final ("Ávila" queda antes que "Baez").
    async findByEquipo(equipoId) {
      const docs = await InscripcionModel.find({ equipoId })
        .sort({ apellido: 1, nombre: 1 })
        .collation({ locale: 'es' });

      return docs.map(inscripcionToDto);
    },

    async findEquiposDeUsuario(usuarioId) {
      return InscripcionModel.distinct('equipoId', { usuarioId });
    },

    // Regresa la inscripción borrada, o null si no estaba inscrito.
    async deleteByEquipoYUsuario(equipoId, usuarioId) {
      return inscripcionToDto(await InscripcionModel.findOneAndDelete({ equipoId, usuarioId }));
    },

    // Regresa cuántas se borraron.
    async deleteByEquipo(equipoId) {
      const { deletedCount } = await InscripcionModel.deleteMany({ equipoId });
      return deletedCount;
    }
  };
}

// ==================================================
// Eventos y registros (QR)
// ==================================================

// Código de MongoDB cuando un índice único rechaza el documento.
const CLAVE_DUPLICADA = 11000;

function esDuplicado(error, campo) {
  return error?.code === CLAVE_DUPLICADA && Boolean(error.keyPattern?.[campo]);
}

// El id del evento lo pone la app, no es un ObjectId. Solo reviso que sea
// texto para que nadie mande { $ne: null } como id (inyección NoSQL).
function idValido(id) {
  return typeof id === 'string' && id.trim().length > 0;
}

function eventoToDto(doc) {
  if (!doc) return null;

  return {
    id: doc.eventoId,
    titulo: doc.titulo,
    categoria: doc.categoria,
    sede: doc.sede,
    fecha: doc.fecha,
    horaInicio: doc.horaInicio,
    horaFin: doc.horaFin,
    organizador: {
      nombre: doc.organizador?.nombre ?? '',
      matricula: doc.organizador?.matricula ?? '',
      facultad: doc.organizador?.facultad ?? ''
    },
    capacidad: doc.capacidad,
    inscritos: doc.inscritos ?? 0,
    estado: doc.estado ?? 'ACTIVO',
    canceladoEn: doc.canceladoEn ?? null,
    qrToken: doc.qrToken,
    puertaEntrada: doc.puertaEntrada,
    validoDesde: doc.validoDesde,
    validoHasta: doc.validoHasta,
    creadoPor: doc.creadoPor,
    creadoEn: doc.createdAt
  };
}

function registroToDto(doc) {
  if (!doc) return null;

  return {
    id: doc.registroId,
    eventoId: doc.eventoId,
    clavePortador: doc.clavePortador,
    portador: {
      nombre: doc.portador?.nombre ?? '',
      matricula: doc.portador?.matricula ?? '',
      facultad: doc.portador?.facultad ?? '',
      email: doc.portador?.email ?? null
    },
    usuarioId: doc.usuarioId ?? null,
    modo: doc.modo,
    qrToken: doc.qrToken,
    qrExpiraEn: doc.qrExpiraEn ?? null,
    estado: doc.estado,
    usadoEn: doc.usadoEn ?? null,
    usadoEnPuerta: doc.usadoEnPuerta ?? null,
    validoDesde: doc.validoDesde,
    validoHasta: doc.validoHasta,
    seguridad: {
      qrTtlSeconds: doc.seguridad?.qrTtlSeconds ?? null,
      geofence: doc.seguridad?.geofence ?? null
    },
    registradoPor: doc.registradoPor,
    registradoEn: doc.createdAt
  };
}

export function createEventoRepository() {
  return {
    async create(evento) {
      try {
        const doc = await EventoModel.create({
          eventoId: evento.id,
          titulo: evento.titulo,
          categoria: evento.categoria,
          sede: evento.sede,
          fecha: evento.fecha,
          horaInicio: evento.horaInicio,
          horaFin: evento.horaFin,
          organizador: evento.organizador,
          capacidad: evento.capacidad,
          estado: 'ACTIVO',
          inscritos: 0,
          qrToken: evento.qrToken,
          puertaEntrada: evento.puertaEntrada,
          validoDesde: evento.validoDesde,
          validoHasta: evento.validoHasta,
          creadoPor: evento.creadoPor
        });

        return eventoToDto(doc);
      } catch (error) {
        // Dos personas mandaron el mismo id al mismo tiempo: gana la primera.
        if (esDuplicado(error, 'eventoId')) {
          throw new ConflictoDeNegocio('Ya existe un evento con ese id.');
        }
        throw error;
      }
    },

    async findById(id) {
      if (!idValido(id)) return null;
      return eventoToDto(await EventoModel.findOne({ eventoId: id }));
    },

    async requireById(id) {
      const evento = await this.findById(id);
      if (!evento) {
        throw new RecursoNoEncontrado('El evento no existe.');
      }
      return evento;
    },

    async findAll() {
      const docs = await EventoModel.find({}).sort({ fecha: 1, horaInicio: 1 });
      return docs.map(eventoToDto);
    },

    // La edición general conserva el id, el organizador, el QR y los lugares
    // ya ocupados. No permite reducir la capacidad bajo las inscripciones.
    async actualizarDatos(id, cambios) {
      const filtro = { eventoId: id };
      if (cambios.capacidad !== undefined) filtro.inscritos = { $lte: cambios.capacidad };
      const doc = await EventoModel.findOneAndUpdate(
        filtro,
        { $set: cambios },
        { returnDocument: 'after', runValidators: true }
      );
      return eventoToDto(doc);
    },

    async cancelar(id, cuando) {
      return eventoToDto(await EventoModel.findOneAndUpdate(
        { eventoId: id, estado: 'ACTIVO' },
        { $set: { estado: 'CANCELADO', canceladoEn: cuando } },
        { returnDocument: 'after' }
      ));
    },

    // Revisa que haya lugar y lo ocupa en UNA sola operación atómica.
    // Si lo hiciera en dos pasos (leer inscritos y luego guardar +1), dos
    // registros al mismo tiempo podrían ver "queda 1 lugar" y entrar los dos.
    // Regresa null si el evento está lleno.
    async reservarLugar(id) {
      const doc = await EventoModel.findOneAndUpdate(
        { eventoId: id, $expr: { $lt: ['$inscritos', '$capacidad'] } },
        { $inc: { inscritos: 1 } },
        { returnDocument: 'after' }
      );
      return eventoToDto(doc);
    },

    // Deshace reservarLugar si al final el registro no se guardó.
    async liberarLugar(id) {
      await EventoModel.updateOne(
        { eventoId: id, inscritos: { $gt: 0 } },
        { $inc: { inscritos: -1 } }
      );
    }
  };
}

export function createRegistroEventoRepository() {
  return {
    async findByEventoYClave(eventoId, clavePortador) {
      if (!idValido(eventoId) || typeof clavePortador !== 'string') return null;
      return registroToDto(await RegistroEventoModel.findOne({ eventoId, clavePortador }));
    },

    async findByToken(qrToken) {
      return registroToDto(await RegistroEventoModel.findOne({ qrToken: String(qrToken) }));
    },

    // Revisa y marca en una sola operación: si dos personas lo escanean a la vez, solo a una
    // le funciona. Regresa null a la otra.
    async marcarUsado(registroId, qrToken, usadoEn, usadoEnPuerta) {
      const doc = await RegistroEventoModel.findOneAndUpdate(
        { registroId, qrToken, estado: 'ACTIVO' },
        { $set: { estado: 'USADO', usadoEn, usadoEnPuerta } },
        { returnDocument: 'after' }
      );
      return registroToDto(doc);
    },

    async findByEvento(eventoId) {
      if (!idValido(eventoId)) return [];
      const docs = await RegistroEventoModel.find({ eventoId }).sort({ createdAt: 1 });
      return docs.map(registroToDto);
    },

    async findByUsuario(usuarioId) {
      const docs = await RegistroEventoModel.find({ usuarioId }).sort({ createdAt: -1 });
      return docs.map(registroToDto);
    },

    async cancelarPropio(registroId, usuarioId) {
      return registroToDto(await RegistroEventoModel.findOneAndUpdate(
        { registroId, usuarioId, estado: 'ACTIVO' },
        { $set: { estado: 'CANCELADO' } },
        { returnDocument: 'after' }
      ));
    },

    // Regresa null si la persona ya estaba registrada en ese evento (el
    // índice único lo rechazó). El caso de uso decide qué hacer con eso.
    async create(registro) {
      try {
        const doc = await RegistroEventoModel.create({
          registroId: registro.id,
          eventoId: registro.eventoId,
          clavePortador: registro.clavePortador,
          portador: registro.portador,
          usuarioId: registro.usuarioId ?? null,
          modo: registro.modo,
          qrToken: registro.qrToken,
          qrExpiraEn: registro.qrExpiraEn ?? null,
          validoDesde: registro.validoDesde,
          validoHasta: registro.validoHasta,
          seguridad: registro.seguridad,
          registradoPor: registro.registradoPor
        });

        return registroToDto(doc);
      } catch (error) {
        if (esDuplicado(error, 'clavePortador')) return null;
        throw error;
      }
    },

    // Pase dinámico: cada vez que la app pide el QR, el token anterior deja
    // de servir. Así una captura de pantalla vieja no sirve para entrar.
    async rotarToken(registroId, qrToken, qrExpiraEn) {
      const doc = await RegistroEventoModel.findOneAndUpdate(
        { registroId },
        { $set: { qrToken, qrExpiraEn } },
        { returnDocument: 'after' }
      );
      return registroToDto(doc);
    }
  };
}
