// Qué hace este archivo: crea, muestra y edita los planes académicos, y cambia el límite de
// materias por carrera.
//
// Por qué lo creé: academic-use-cases.js ya estaba muy largo. Las reglas (cruces, límite...)
// no están aquí sino en domain/plan-academico.js; aquí se juntan con la base de datos.

import { assertCanManagePlans, requireActor } from '../domain/authorization.js';
import { ConflictoDeNegocio, RecursoNoEncontrado } from '../domain/errors.js';
import { asegurarQueAlcanza, LIMITE_INICIAL, PlanAcademico, validarLimite } from '../domain/plan-academico.js';

export class PlanesUseCases {
  // ahora se puede cambiar en las pruebas.
  constructor({ repositories, eventPublisher, ahora = () => new Date() }) {
    this.repositories = repositories;
    this.eventPublisher = eventPublisher;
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

  // Le pone a cada plan su periodo y sus carreras con todo y nombre. Las busco juntas
  // para no hacer una consulta por plan.
  async completar(planes) {
    const [periodos, carreras] = await Promise.all([
      this.repositories.periodos.findByIds([...new Set(planes.map((plan) => plan.periodoId))]),
      this.repositories.carreras.findByIds([...new Set(planes.flatMap((plan) => plan.carreraIds))])
    ]);
    const periodoPorId = new Map(periodos.map((periodo) => [periodo.id, periodo]));
    const carreraPorId = new Map(carreras.map((carrera) => [carrera.id, carrera]));

    return planes.map((plan) => ({
      ...plan,
      periodo: periodoPorId.get(plan.periodoId),
      carreras: plan.carreraIds.map((id) => carreraPorId.get(id)).filter(Boolean)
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

  // ---------------- Límite ----------------

  async actualizarLimite(actor, limite) {
    assertCanManagePlans(actor);
    validarLimite(limite);

    return this.enFila(async () => {
      // Los periodos que ya terminaron no cuentan: ahí ya no se agregan materias.
      const periodos = (await this.repositories.periodos.findAll())
        .filter((periodo) => new Date(periodo.fechaFin) >= this.ahora());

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
