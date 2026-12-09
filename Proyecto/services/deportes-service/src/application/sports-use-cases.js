import { assertCanEditCapacity, assertCanRegisterPractice } from '../domain/authorization.js';
import { cupoMenorQueInscritos, validarCupo } from '../domain/cupo.js';
import { Equipo } from '../domain/entities.js';
import { ConflictoDeNegocio, ErrorDeDominio, RecursoNoEncontrado } from '../domain/errors.js';

// Datos de "quién y desde dónde" que el worker de auditoría guarda en
// columnas propias (usuario_id, ip_origen, severidad). Antes los eventos de
// deportes no los traían y en ScyllaDB quedaban en null, entonces no se
// sabía quién había registrado un equipo o una práctica.
// Mismos nombres de campo que usa académico en CONSULTA_DATOS_SENSIBLES.
export function datosAuditoria(actor) {
  return {
    usuario_id: actor?.id ?? null,
    ip_origen: actor?.ip_origen || 'UNKNOWN',
    jti: actor?.jti ?? null,
    severidad: 'INFO',
    metadata: { rol: actor?.rol ?? null }
  };
}

// Crear y editar reciben los mismos datos del formulario, así que los limpio y
// valido en un solo lugar (antes esto estaba dentro de registrarEquipo).
function equipoDesdeFormulario(id, { nombre, deporte, categoria, entrenador, fotoUrl }) {
  const equipo = new Equipo(
    id,
    nombre?.trim(),
    deporte?.trim(),
    // En la BD todas están en mayúsculas ("MIXTO"); así "mixto" también vale.
    typeof categoria === 'string' ? categoria.trim().toUpperCase() : categoria,
    [],
    entrenador?.trim() ?? '',
    fotoUrl?.trim() ?? ''
  );

  equipo.validarDatos();
  return equipo;
}

// Los datos del equipo que guardo en la auditoría. Antes los escribía en cada
// evento; con tantos campos ya se repetía mucho.
function resumenEquipo({ nombre, deporte, categoria, entrenador, entrenadorId, fotoUrl }) {
  return { nombre, deporte, categoria, entrenador, entrenadorId, fotoUrl };
}

// buscarEntrenador(id, authorization) -> { id, nombre } o null (seguridad-client.js).
export function createSportsUseCases({ repositories, eventPublisher, buscarEntrenador }) {
  const {
    equipoRepository,
    inscripcionRepository
  } = repositories;

  // Dos equipos iguales (mismo nombre, deporte y categoría) confundirían al
  // ADMIN en la lista de la app. Al editar, equipo.id trae su propio id para
  // que no choque consigo mismo si lo guarda sin cambios.
  async function rechazarRepetido(equipo) {
    if (await equipoRepository.existeRepetido(equipo)) {
      throw new ConflictoDeNegocio(
        'A team with that name, sport and category already exists.'
      );
    }
  }

  // Ahora recibo el actor primero (igual que los casos de uso de académico)
  // para poder decir en el evento quién hizo el registro.
  async function registrarEquipo(actor, datos) {
    const equipo = equipoDesdeFormulario(null, datos);
    await rechazarRepetido(equipo);

    const creado = await equipoRepository.create(equipo);

    await eventPublisher.publish('EQUIPO_REGISTRADO', {
      ...datosAuditoria(actor),
      operacion: 'registrarEquipo',
      id: creado.id,
      ...resumenEquipo(creado)
    });

    return creado;
  }

  async function actualizarEquipo(actor, { id, ...datos }) {
    // Leo cómo estaba antes para que la auditoría diga qué se cambió y para
    // conservar el entrenador y la foto si no me los mandan.
    const anterior = await equipoRepository.findById(id);
    if (!anterior) throw new RecursoNoEncontrado('The team does not exist.');

    const equipo = equipoDesdeFormulario(id, {
      ...datos,
      // Si hay un entrenador asignado, su nombre no se cambia a mano: diría uno
      // y el permiso lo tendría otro. Para cambiarlo está asignarEntrenador.
      entrenador: anterior.entrenadorId
        ? anterior.entrenador
        : datos.entrenador ?? anterior.entrenador,
      fotoUrl: datos.fotoUrl ?? anterior.fotoUrl
    });

    await rechazarRepetido(equipo);

    const actualizado = await equipoRepository.update(equipo);
    // Puede pasar si alguien más lo borró justo mientras yo lo editaba.
    if (!actualizado) throw new RecursoNoEncontrado('The team does not exist.');

    await eventPublisher.publish('EQUIPO_ACTUALIZADO', {
      ...datosAuditoria(actor),
      operacion: 'actualizarEquipo',
      id: actualizado.id,
      antes: resumenEquipo(anterior),
      despues: resumenEquipo(actualizado)
    });

    return actualizado;
  }

  async function eliminarEquipo(actor, id) {
    // Las prácticas viven dentro del documento del equipo, así que al borrarlo
    // se borran solas; no hay que limpiar otra colección.
    const eliminado = await equipoRepository.deleteById(id);
    if (!eliminado) throw new RecursoNoEncontrado('The team does not exist.');

    // Las inscripciones sí están en otra colección. Las borro después del equipo
    // para que nadie se pueda inscribir en medio.
    const inscripcionesEliminadas = await inscripcionRepository.deleteByEquipo(eliminado.id);

    // Va como WARNING (no INFO) porque no se puede deshacer.
    await eventPublisher.publish('EQUIPO_ELIMINADO', {
      ...datosAuditoria(actor),
      severidad: 'WARNING',
      operacion: 'eliminarEquipo',
      id: eliminado.id,
      ...resumenEquipo(eliminado),
      practicasEliminadas: eliminado.practicas.length,
      inscripcionesEliminadas
    });

    return eliminado;
  }

  async function asignarEntrenador(actor, { equipoId, entrenadorId }, authorization) {
    const anterior = await equipoRepository.findById(equipoId);
    if (!anterior) throw new RecursoNoEncontrado('The team does not exist.');

    const entrenador = await buscarEntrenador(entrenadorId, authorization);
    if (!entrenador) {
      throw new ErrorDeDominio('The selected user is not an active coach.');
    }

    // Guardo también el nombre para no preguntarle a seguridad cada vez que
    // alguien abre la lista de equipos.
    const actualizado = await equipoRepository.updateEntrenador(equipoId, {
      entrenadorId: entrenador.id,
      entrenador: entrenador.nombre
    });
    if (!actualizado) throw new RecursoNoEncontrado('The team does not exist.');

    await eventPublisher.publish('ENTRENADOR_ASIGNADO', {
      ...datosAuditoria(actor),
      operacion: 'asignarEntrenador',
      id: actualizado.id,
      antes: resumenEquipo(anterior),
      despues: resumenEquipo(actualizado)
    });

    return actualizado;
  }

  async function quitarEntrenador(actor, equipoId) {
    const anterior = await equipoRepository.findById(equipoId);
    if (!anterior) throw new RecursoNoEncontrado('The team does not exist.');

    // Si no tenía a nadie asignado ya está como lo quieren: no hago nada.
    if (!anterior.entrenadorId) return anterior;

    const actualizado = await equipoRepository.updateEntrenador(equipoId, {
      entrenadorId: '',
      entrenador: ''
    });
    if (!actualizado) throw new RecursoNoEncontrado('The team does not exist.');

    await eventPublisher.publish('ENTRENADOR_QUITADO', {
      ...datosAuditoria(actor),
      operacion: 'quitarEntrenador',
      id: actualizado.id,
      antes: resumenEquipo(anterior),
      despues: resumenEquipo(actualizado)
    });

    return actualizado;
  }

  // El permiso se revisa aquí y no en index.js porque primero tengo que leer el
  // equipo para saber quién es su entrenador.
  async function actualizarCupo(actor, { equipoId, cupo }) {
    const anterior = await equipoRepository.findById(equipoId);
    if (!anterior) throw new RecursoNoEncontrado('The team does not exist.');

    assertCanEditCapacity(actor, anterior);
    validarCupo(cupo);

    const actualizado = await equipoRepository.updateCupo(equipoId, cupo);

    if (!actualizado) {
      // O ya hay más inscritos que ese cupo, o lo acaban de borrar. Vuelvo a
      // leer para dar el mensaje correcto.
      const actual = await equipoRepository.findById(equipoId);
      if (!actual) throw new RecursoNoEncontrado('The team does not exist.');
      throw cupoMenorQueInscritos(actual.inscritos);
    }

    await eventPublisher.publish('CUPO_ACTUALIZADO', {
      ...datosAuditoria(actor),
      operacion: 'actualizarCupo',
      id: actualizado.id,
      nombre: actualizado.nombre,
      antes: anterior.cupo,
      despues: actualizado.cupo
    });

    return actualizado;
  }

  async function registrarPractica(actor, {
    equipoId,
    fecha,
    horaInicio,
    horaFin,
    ubicacionId
  }) {
    const equipo = await equipoRepository.requireById(equipoId);

    assertCanRegisterPractice(actor, equipo);

    const equipoDominio = new Equipo(
      equipo.id,
      equipo.nombre,
      equipo.deporte,
      equipo.categoria,
      equipo.practicas
    );

    equipoDominio.validarHorarioPractica({
      fecha,
      horaInicio,
      horaFin,
      ubicacionId
    });

    const practica = {
      fecha,
      horaInicio,
      horaFin,
      ubicacionId
    };

    const actualizado = await equipoRepository.addPractica(
      equipoId,
      practica
    );

    const practicaGuardada =
      actualizado.practicas[actualizado.practicas.length - 1];

    await eventPublisher.publish('PRACTICA_REGISTRADA', {
      ...datosAuditoria(actor),
      operacion: 'registrarPractica',
      equipoId: actualizado.id,
      practicaId: practicaGuardada.id,
      ubicacionId: practicaGuardada.ubicacionId,
      fecha: practicaGuardada.fecha,
      horaInicio: practicaGuardada.horaInicio,
      horaFin: practicaGuardada.horaFin
    });

    return practicaGuardada;
  }

  async function reportePracticasPorDeporte() {
    return equipoRepository.reportePracticasPorDeporte();
  }

  async function verEquipo(id) {
    return equipoRepository.findById(id);
  }

  async function allEquipos() {
    return equipoRepository.findAll();
  }

  return {
    registrarEquipo,
    actualizarEquipo,
    eliminarEquipo,
    asignarEntrenador,
    quitarEntrenador,
    actualizarCupo,
    registrarPractica,
    reportePracticasPorDeporte,
    verEquipo,
    allEquipos
  };
}
