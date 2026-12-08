// Qué hace este archivo: crea, muestra, edita y borra los planes académicos y sus materias,
// arma el horario de cada carrera y cambia el límite de materias.
//
// Por qué lo creé: academic-use-cases.js ya estaba muy largo. Las reglas (cruces, límite...)
// no están aquí sino en domain/plan-academico.js; aquí se juntan con la base de datos.

import { assertCanManagePlans, requireActor } from '../domain/authorization.js';
import { ConflictoDeNegocio, RecursoNoEncontrado } from '../domain/errors.js';
import { elegirPeriodo, ordenarPorDia, yaTermino } from '../domain/horario-carrera.js';
import {
  asegurarLimite,
  asegurarQueAlcanza,
  asegurarSinCruces,
  LIMITE_INICIAL,
  MateriaDePlan,
  PlanAcademico,
  validarLimite
} from '../domain/plan-academico.js';

// El grupo es obligatorio en las asignaciones, pero en los planes no se usa.
const GRUPO = 'A';

export class PlanesUseCases {
  // buscarProfesor(id, authorization) -> { id, nombre } o null (seguridad-client.js)
  // invalidarHorarios(asignacion) borra de Redis el horario de los alumnos inscritos.
  // ahora se puede cambiar en las pruebas.
  constructor({ repositories, eventPublisher, buscarProfesor, invalidarHorarios = async () => {}, ahora = () => new Date() }) {
    this.repositories = repositories;
    this.eventPublisher = eventPublisher;
    this.buscarProfesor = buscarProfesor;
    this.invalidarHorarios = invalidarHorarios;
    this.ahora = ahora;
    this.fila = Promise.resolve();
  }

  // Los cambios pasan de uno en uno. Si dos personas guardan al mismo tiempo, la segunda
  // ya ve lo que guardó la primera y no se brinca las reglas. Alcanza porque solo hay un
  // academico-service prendido; con varios habría que usar un candado en Redis.
  enFila(tarea) {
    const turno = this.fila.then(tarea);
    this.fila = turno.catch(() => {}); // si uno falla, los demás siguen
    return turno;
  }

  auditar(evento, actor, operacion, metadata) {
    return this.eventPublisher.publish(evento, {
      usuario_id: actor.id,
      ip_origen: actor.ip_origen || 'UNKNOWN',
      jti: actor.jti,
      severidad: 'INFO',
      operacion,
      metadata: { rol: actor.rol, ...metadata }
    });
  }

  // ---------------- Ver ----------------

  // Le pone a cada plan su periodo, sus carreras y sus materias con todo y horarios. Busco
  // todo junto para no hacer varias consultas por plan.
  async completar(planes) {
    const asignaciones = await this.repositories.asignaciones.findByPlanes(planes.map((plan) => plan.id));
    const [periodos, carreras, materias, sesiones] = await Promise.all([
      this.repositories.periodos.findByIds([...new Set(planes.map((plan) => plan.periodoId))]),
      this.repositories.carreras.findByIds([...new Set(planes.flatMap((plan) => plan.carreraIds))]),
      this.repositories.materias.findByIds([...new Set(asignaciones.map((asignacion) => asignacion.materiaId))]),
      this.repositories.horarios.findByAsignaciones(asignaciones.map((asignacion) => asignacion.id))
    ]);
    const porId = (lista) => new Map(lista.map((item) => [item.id, item]));
    const periodoPorId = porId(periodos);
    const carreraPorId = porId(carreras);
    const materiaPorId = porId(materias);
    const conNombre = (carreraIds) => carreraIds.map((id) => carreraPorId.get(id)).filter(Boolean);

    return planes.map((plan) => ({
      ...plan,
      periodo: periodoPorId.get(plan.periodoId),
      carreras: conNombre(plan.carreraIds),
      materias: asignaciones
        .filter((asignacion) => asignacion.planId === plan.id)
        .map((asignacion) => ({
          id: asignacion.id,
          materia: materiaPorId.get(asignacion.materiaId),
          profesorId: asignacion.profesorId,
          profesor: asignacion.profesorNombre,
          carreras: conNombre(asignacion.carreraIds),
          // Ya vienen ordenados por día y hora.
          bloques: sesiones.filter((sesion) => sesion.asignacionMateriaId === asignacion.id)
        }))
        .sort((a, b) => a.materia.nombre.localeCompare(b.materia.nombre, 'es'))
    }));
  }

  async planes(actor, periodoId) {
    requireActor(actor);
    return this.completar(await this.repositories.planes.findAll(periodoId));
  }

  // Regresa null si no existe.
  async plan(actor, id) {
    requireActor(actor);
    const plan = await this.repositories.planes.findById(id);
    return plan ? (await this.completar([plan]))[0] : null;
  }

  // El horario completo de una carrera, juntando todos los planes del periodo. Sin carreraId
  // es la del alumno que pregunta; sin periodoId, el periodo actual.
  async horarioDeCarrera(actor, { carreraId, periodoId }) {
    requireActor(actor);

    let idDeCarrera = carreraId;
    if (!idDeCarrera) {
      const perfil = await this.repositories.perfiles.findByUser(actor.id);
      if (!perfil) throw new RecursoNoEncontrado("You don't have a career assigned yet.");
      idDeCarrera = String(perfil.carreraId);
    }
    const carrera = await this.repositories.carreras.findById(idDeCarrera);
    if (!carrera) throw new RecursoNoEncontrado('That career does not exist.');

    const periodo = periodoId
      ? await this.repositories.periodos.findById(periodoId)
      : elegirPeriodo(await this.repositories.periodos.findAll(), this.ahora());
    if (!periodo) throw new RecursoNoEncontrado('That period does not exist.');

    const asignaciones = (await this.repositories.asignaciones.findDePlanes(periodo.id))
      .filter((asignacion) => asignacion.carreraIds.includes(carrera.id));
    const [materias, sesiones] = await Promise.all([
      this.repositories.materias.findByIds(asignaciones.map(({ materiaId }) => materiaId)),
      this.repositories.horarios.findByAsignaciones(asignaciones.map(({ id }) => id))
    ]);
    const asignacionPorId = new Map(asignaciones.map((asignacion) => [asignacion.id, asignacion]));
    const nombreDe = new Map(materias.map(({ id, nombre }) => [id, nombre]));

    const clases = sesiones.map((sesion) => {
      const asignacion = asignacionPorId.get(sesion.asignacionMateriaId);
      return {
        materiaDePlanId: asignacion.id,
        materia: nombreDe.get(asignacion.materiaId),
        profesor: asignacion.profesorNombre,
        diaSemana: sesion.diaSemana,
        horaInicio: sesion.horaInicio,
        horaFin: sesion.horaFin,
        aula: sesion.aula
      };
    });

    return { carrera, periodo, dias: ordenarPorDia(clases) };
  }

  async limite(actor) {
    requireActor(actor);
    return this.leerLimite();
  }

  // Mientras nadie lo cambie, vale 6.
  async leerLimite() {
    return (await this.repositories.ajustes.leerLimite()) ?? LIMITE_INICIAL;
  }

  // ---------------- Crear y editar ----------------

  // Solo carreras del catálogo. permitidas son las que el plan ya tenía: si después
  // sacaron una del catálogo, el plan se tiene que poder seguir editando.
  async exigirCarreras(carreraIds, permitidas = []) {
    const catalogo = await this.repositories.carreras.findCatalogo();
    const validas = new Set([...catalogo.map(({ id }) => id), ...permitidas]);

    if (!carreraIds.every((id) => validas.has(id))) {
      throw new RecursoNoEncontrado('One of the careers does not exist.');
    }
  }

  async crearPlan(actor, input) {
    assertCanManagePlans(actor);
    const plan = new PlanAcademico(input);

    return this.enFila(async () => {
      if (!await this.repositories.periodos.findById(plan.periodoId)) {
        throw new RecursoNoEncontrado('That period does not exist.');
      }
      await this.exigirCarreras(plan.carreraIds);

      const creado = await this.repositories.planes.create({ ...plan });
      if (!creado) throw new ConflictoDeNegocio('There is already a plan with that name in this period.');

      await this.auditar('PLAN_CREADO', actor, 'crearPlanAcademico', { plan_id: creado.id, nombre: creado.nombre });
      return (await this.completar([creado]))[0];
    });
  }

  // Se cambian el nombre y las carreras. El periodo no, porque sus materias y horarios ya
  // están revisados contra los de ese periodo.
  async actualizarPlan(actor, id, { nombre, carreraIds }) {
    assertCanManagePlans(actor);

    return this.enFila(async () => {
      const anterior = await this.repositories.planes.findById(id);
      if (!anterior) throw new RecursoNoEncontrado('That plan does not exist.');

      const plan = new PlanAcademico({ nombre, carreraIds, periodoId: anterior.periodoId });
      await this.exigirCarreras(plan.carreraIds, anterior.carreraIds);

      // No se quita una carrera que todavía lleva materias: se quedarían sin dueño.
      const materias = await this.repositories.asignaciones.findByPlan(id);
      const enUso = new Set(materias.flatMap((materia) => materia.carreraIds));
      const quitadas = anterior.carreraIds.filter((carreraId) => !plan.carreraIds.includes(carreraId));

      if (quitadas.some((carreraId) => enUso.has(carreraId))) {
        throw new ConflictoDeNegocio('You cannot remove a career that still has subjects in this plan.');
      }

      const guardado = await this.repositories.planes.update(id, { nombre: plan.nombre, carreraIds: plan.carreraIds });
      if (!guardado) throw new ConflictoDeNegocio('There is already a plan with that name in this period.');

      await this.auditar('PLAN_ACTUALIZADO', actor, 'actualizarPlanAcademico', {
        plan_id: id,
        antes: { nombre: anterior.nombre, carreras: anterior.carreraIds },
        despues: { nombre: guardado.nombre, carreras: guardado.carreraIds }
      });
      return (await this.completar([guardado]))[0];
    });
  }

  // Borra el plan con sus materias y horarios. Las materias del catálogo se quedan.
  async eliminarPlan(actor, id) {
    assertCanManagePlans(actor);

    return this.enFila(async () => {
      const plan = await this.repositories.planes.findById(id);
      if (!plan) throw new RecursoNoEncontrado('That plan does not exist.');

      const asignaciones = await this.repositories.asignaciones.findByPlan(id);
      await this.asegurarSinAlumnos(asignaciones, 'You cannot delete a plan');

      // El plan va al final: si algo falla antes, sigue en la lista y se puede reintentar.
      for (const asignacion of asignaciones) await this.borrarMateria(asignacion.id);
      await this.repositories.planes.delete(id);

      await this.auditar('PLAN_ELIMINADO', actor, 'eliminarPlanAcademico', {
        plan_id: id, nombre: plan.nombre, materias_borradas: asignaciones.length
      });
      return id;
    });
  }

  // ---------------- Materias del plan ----------------

  // Cada materia del plan se guarda como una asignación con sus sesiones de horario, igual
  // que las que ya existían. Así las inscripciones y calificaciones siguen funcionando.

  async exigirProfesor(id, authorization) {
    const profesor = await this.buscarProfesor(id, authorization);
    if (!profesor) throw new RecursoNoEncontrado('That professor does not exist.');
    return profesor;
  }

  async exigirMateriaDePlan(id) {
    const asignacion = await this.repositories.asignaciones.findById(id);
    if (!asignacion?.planId) throw new RecursoNoEncontrado('That subject is not in an academic plan.');
    return asignacion;
  }

  // Revisa la materia contra todo lo que ya hay en el periodo. excluirId es la que se está
  // editando, para que no choque consigo misma.
  async revisar(nueva, periodoId, excluirId = null) {
    const asignaciones = (await this.repositories.asignaciones.findAll(periodoId)).filter(({ id }) => id !== excluirId);
    const [sesiones, materias] = await Promise.all([
      this.repositories.horarios.findByAsignaciones(asignaciones.map(({ id }) => id)),
      this.repositories.materias.findByIds([...new Set(asignaciones.map(({ materiaId }) => materiaId))])
    ]);
    const nombreDe = new Map(materias.map(({ id, nombre }) => [id, nombre]));

    const ocupadas = asignaciones.flatMap((asignacion) => {
      const bloques = sesiones.filter((sesion) => sesion.asignacionMateriaId === asignacion.id);
      const datos = {
        nombre: nombreDe.get(asignacion.materiaId) ?? 'Another subject',
        materiaId: asignacion.materiaId,
        profesorId: asignacion.profesorId
      };

      // Las que no son de un plan tienen las carreras en cada sesión.
      return asignacion.planId
        ? [{ ...datos, carreraIds: asignacion.carreraIds, bloques }]
        : bloques.map((bloque) => ({ ...datos, carreraIds: (bloque.carreraIds ?? []).map(String), bloques: [bloque] }));
    });

    asegurarSinCruces(nueva, ocupadas);
    asegurarLimite(nueva, asignaciones.filter(({ planId }) => planId), await this.leerLimite());
  }

  guardarBloques(asignacionMateriaId, { bloques, carreraIds }) {
    return this.repositories.horarios.createMany(bloques.map((bloque) => ({ ...bloque, asignacionMateriaId, carreraIds })));
  }

  // Las tres regresan el plan completo para que la app refresque la pantalla.
  async planCompleto(id) {
    return (await this.completar([await this.repositories.planes.findById(id)]))[0];
  }

  async agregarMateria(actor, planId, input, authorization) {
    assertCanManagePlans(actor);
    // Antes de entrar a la fila: si seguridad tarda, los demás no tienen que esperar.
    const profesor = await this.exigirProfesor(input.profesorId, authorization);

    return this.enFila(async () => {
      const plan = await this.repositories.planes.findById(planId);
      if (!plan) throw new RecursoNoEncontrado('That plan does not exist.');

      const periodo = await this.repositories.periodos.findById(plan.periodoId);
      if (yaTermino(periodo, this.ahora())) throw new ConflictoDeNegocio('This period has already ended.');

      const nueva = new MateriaDePlan(input, plan.carreraIds);
      if (!await this.repositories.materias.findById(nueva.materiaId)) {
        throw new RecursoNoEncontrado('That subject does not exist.');
      }
      await this.revisar(nueva, plan.periodoId);

      const asignacion = await this.repositories.asignaciones.create({
        materiaId: nueva.materiaId,
        profesorId: profesor.id,
        profesorNombre: profesor.nombre,
        periodoId: plan.periodoId,
        grupo: GRUPO,
        planId,
        carreraIds: nueva.carreraIds
      });

      try {
        await this.guardarBloques(asignacion.id, nueva);
      } catch (error) {
        // Para no dejar una materia sin horario.
        await this.repositories.asignaciones.delete(asignacion.id);
        throw error;
      }

      await this.auditar('MATERIA_AGREGADA_A_PLAN', actor, 'agregarMateriaAPlan', {
        plan_id: planId, materia_de_plan_id: asignacion.id, materia_id: nueva.materiaId
      });
      return this.planCompleto(planId);
    });
  }

  // Se cambian el profesor, las carreras y los horarios. La materia no, porque ya podría
  // tener calificaciones: para eso se quita y se agrega la otra.
  async actualizarMateria(actor, id, input, authorization) {
    assertCanManagePlans(actor);
    const profesor = await this.exigirProfesor(input.profesorId, authorization);

    return this.enFila(async () => {
      const asignacion = await this.exigirMateriaDePlan(id);
      const plan = await this.repositories.planes.findById(asignacion.planId);

      const nueva = new MateriaDePlan({ ...input, materiaId: asignacion.materiaId }, plan.carreraIds);
      await this.revisar(nueva, plan.periodoId, id);

      // Los horarios viejos los borro hasta el final: si algo falla antes, se quedan.
      const viejos = await this.repositories.horarios.findByAsignaciones([id]);
      const nuevos = await this.guardarBloques(id, nueva);
      try {
        await this.repositories.asignaciones.update(id, {
          profesorId: profesor.id, profesorNombre: profesor.nombre, carreraIds: nueva.carreraIds
        });
      } catch (error) {
        await this.repositories.horarios.deleteMany(nuevos.map((bloque) => bloque.id));
        throw error;
      }
      await this.repositories.horarios.deleteMany(viejos.map((bloque) => bloque.id));

      await this.invalidarHorarios(asignacion);
      await this.auditar('MATERIA_DE_PLAN_ACTUALIZADA', actor, 'actualizarMateriaDePlan', {
        plan_id: plan.id, materia_de_plan_id: id, materia_id: asignacion.materiaId
      });
      return this.planCompleto(plan.id);
    });
  }

  async quitarMateria(actor, id) {
    assertCanManagePlans(actor);

    return this.enFila(async () => {
      const asignacion = await this.exigirMateriaDePlan(id);
      await this.asegurarSinAlumnos([asignacion], 'You cannot remove a subject');
      await this.borrarMateria(id);

      await this.auditar('MATERIA_QUITADA_DE_PLAN', actor, 'quitarMateriaDePlan', {
        plan_id: asignacion.planId, materia_de_plan_id: id, materia_id: asignacion.materiaId
      });
      return this.planCompleto(asignacion.planId);
    });
  }

  async borrarMateria(id) {
    const bloques = await this.repositories.horarios.findByAsignaciones([id]);
    await this.repositories.horarios.deleteMany(bloques.map((bloque) => bloque.id));
    await this.repositories.asignaciones.delete(id);
  }

  // Si ya hay alumnos inscritos o exámenes, borrarla les haría perder sus datos.
  // inicio es el principio del mensaje, que cambia si se borra una materia o todo el plan.
  async asegurarSinAlumnos(asignaciones, inicio) {
    for (const { id } of asignaciones) {
      const [alumnos, examenes] = await Promise.all([
        this.repositories.inscripciones.findAlumnoIdsByAsignacion(id),
        this.repositories.examenes.findByAsignacion(id)
      ]);
      if (alumnos.length > 0) throw new ConflictoDeNegocio(`${inicio} that has enrolled students.`);
      if (examenes.length > 0) throw new ConflictoDeNegocio(`${inicio} that has exams.`);
    }
  }

  // ---------------- Límite ----------------

  async actualizarLimite(actor, limite) {
    assertCanManagePlans(actor);
    validarLimite(limite);

    return this.enFila(async () => {
      // Los periodos que ya terminaron no cuentan: ahí ya no se agregan materias.
      const periodos = (await this.repositories.periodos.findAll())
        .filter((periodo) => !yaTermino(periodo, this.ahora()));

      for (const periodo of periodos) {
        asegurarQueAlcanza(limite, await this.repositories.asignaciones.findDePlanes(periodo.id));
      }

      const anterior = await this.leerLimite();
      await this.repositories.ajustes.guardarLimite(limite);
      await this.auditar('LIMITE_MATERIAS_ACTUALIZADO', actor, 'actualizarLimiteMaterias', { antes: anterior, despues: limite });
      return limite;
    });
  }
}
