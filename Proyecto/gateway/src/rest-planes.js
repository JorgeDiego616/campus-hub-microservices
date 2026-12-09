// Qué hace este archivo: define las rutas que usa la app Android para los planes académicos:
// planes, materias, periodos, profesores, el límite y el horario.
//
// Por qué lo creé: son otras pantallas de la app. Los nombres y los días van en inglés porque
// es lo que espera Android; aquí se traducen a lo que usa academico-service.
//
//   GET    /subjects              -               -> [SubjectResponse]
//   POST   /subjects              SubjectRequest  -> SubjectResponse
//   GET    /periods               -               -> [PeriodResponse]
//   POST   /periods               PeriodRequest   -> PeriodResponse
//   PUT    /periods/{id}          PeriodRequest   -> PeriodResponse
//   DELETE /periods/{id}          -               -> { period_id, deleted }
//   GET    /professors            -               -> [{ professor_id, name }]
//   GET    /subject-limit         -               -> { limit }
//   PUT    /subject-limit         { limit }       -> { limit }
//   GET    /plans?period_id=      -               -> [PlanResponse]
//   POST   /plans                 PlanRequest     -> PlanResponse
//   GET    /plans/{id}            -               -> PlanResponse
//   PUT    /plans/{id}            PlanRequest     -> PlanResponse   (sin period_id)
//   DELETE /plans/{id}            -               -> { plan_id, deleted }
//   POST   /plans/{id}/subjects   PlanSubjectRequest -> PlanResponse
//   PUT    /plan-subjects/{id}    PlanSubjectRequest -> PlanResponse   (sin subject_id)
//   DELETE /plan-subjects/{id}    -               -> PlanResponse
//   GET    /schedule?career_id=&period_id=   -    -> ScheduleResponse
//
// Nota para mí: igual que en rest-equipos.js, aquí no reviso el rol. Los horarios, el plan y
// las listas los ve cualquiera con sesión; todo lo demás es de ADMIN y COORDINADOR.

import { ErrorHttp } from './servidor-http.js';
import { carreraParaApp } from './rest-inscripciones.js';
import { exigirObjeto, exigirTexto, textoOpcional } from './rest-equipos.js';

// La posición es el número que usa academico-service: MONDAY = 1 ... SUNDAY = 7. En Kotlin
// son los mismos nombres de java.time.DayOfWeek.
const DIAS = [null, 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

const CAMPOS_MATERIA = 'id nombre creditos';
const CAMPOS_PERIODO = 'id nombre fechaInicio fechaFin';
const CAMPOS_PLAN = `
  id nombre
  periodo { ${CAMPOS_PERIODO} }
  carreras { id nombre }
  materias {
    id profesorId profesor
    materia { ${CAMPOS_MATERIA} }
    carreras { id nombre }
    bloques { diaSemana horaInicio horaFin aula }
  }`;

export const OPERACIONES_PLANES = Object.freeze({
  materias: `query Materias { materias { ${CAMPOS_MATERIA} } }`,
  crearMateria: `
    mutation CrearMateria($input: MateriaInput!) { crearMateria(input: $input) { ${CAMPOS_MATERIA} } }`,
  periodos: `query Periodos { periodos { ${CAMPOS_PERIODO} } }`,
  crearPeriodo: `
    mutation CrearPeriodo($input: PeriodoInput!) { crearPeriodo(input: $input) { ${CAMPOS_PERIODO} } }`,
  actualizarPeriodo: `
    mutation ActualizarPeriodo($id: ID!, $input: PeriodoInput!) {
      actualizarPeriodo(id: $id, input: $input) { ${CAMPOS_PERIODO} }
    }`,
  eliminarPeriodo: 'mutation EliminarPeriodo($id: ID!) { eliminarPeriodo(id: $id) }',
  // Esta la contesta seguridad-service, que es donde viven los usuarios.
  profesores: 'query Profesores { profesores { id nombre } }',
  limiteMaterias: 'query LimiteMaterias { limiteMaterias }',
  actualizarLimite: `
    mutation ActualizarLimite($limite: Int!) { actualizarLimiteMaterias(limite: $limite) }`,
  planes: `query Planes($periodoId: ID) { planesAcademicos(periodoId: $periodoId) { ${CAMPOS_PLAN} } }`,
  plan: `query Plan($id: ID!) { planAcademico(id: $id) { ${CAMPOS_PLAN} } }`,
  crearPlan: `
    mutation CrearPlan($input: PlanAcademicoInput!) { crearPlanAcademico(input: $input) { ${CAMPOS_PLAN} } }`,
  actualizarPlan: `
    mutation ActualizarPlan($id: ID!, $input: ActualizarPlanAcademicoInput!) {
      actualizarPlanAcademico(id: $id, input: $input) { ${CAMPOS_PLAN} }
    }`,
  eliminarPlan: 'mutation EliminarPlan($id: ID!) { eliminarPlanAcademico(id: $id) }',
  agregarMateria: `
    mutation AgregarMateria($planId: ID!, $input: MateriaDePlanInput!) {
      agregarMateriaAPlan(planId: $planId, input: $input) { ${CAMPOS_PLAN} }
    }`,
  actualizarMateria: `
    mutation ActualizarMateria($id: ID!, $input: ActualizarMateriaDePlanInput!) {
      actualizarMateriaDePlan(id: $id, input: $input) { ${CAMPOS_PLAN} }
    }`,
  quitarMateria: `
    mutation QuitarMateria($id: ID!) { quitarMateriaDePlan(id: $id) { ${CAMPOS_PLAN} } }`,
  horario: `
    query Horario($carreraId: ID, $periodoId: ID) {
      horarioDeCarrera(carreraId: $carreraId, periodoId: $periodoId) {
        carrera { id nombre }
        periodo { ${CAMPOS_PERIODO} }
        dias {
          diaSemana
          clases { materiaDePlanId materia profesor horaInicio horaFin aula }
        }
      }
    }`
});

// ---------------- De la app a GraphQL ----------------
// Aquí solo veo que los datos vengan y sean del tipo correcto; las reglas (cruces, límite...)
// las revisa academico-service.

function malo(mensaje) {
  return new ErrorHttp(400, 'BAD_REQUEST', mensaje);
}

function exigirEntero(cuerpo, campo) {
  if (!Number.isInteger(cuerpo[campo])) throw malo(`The "${campo}" field is required and must be a whole number.`);
  return cuerpo[campo];
}

function exigirLista(cuerpo, campo) {
  if (!Array.isArray(cuerpo[campo])) throw malo(`The "${campo}" field is required and must be a list.`);
  return cuerpo[campo];
}

function exigirCarreras(cuerpo) {
  const ids = exigirLista(cuerpo, 'career_ids');
  if (!ids.every((id) => typeof id === 'string')) throw malo('The "career_ids" field must be a list of texts.');
  return ids;
}

// "2027-08-15". Al convertirla y regresarla debe quedar igual: así rechazo fechas que no
// existen, porque JavaScript convierte el 31 de febrero en 3 de marzo.
function exigirFecha(cuerpo, campo) {
  const texto = exigirTexto(cuerpo, campo);
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(texto) ? new Date(`${texto}T00:00:00Z`) : new Date(NaN);

  if (Number.isNaN(fecha.valueOf()) || soloFecha(fecha.toISOString()) !== texto) {
    throw malo(`The "${campo}" field must be a date like 2027-08-15.`);
  }
  return texto;
}

function materiaDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  if (typeof cuerpo.credits !== 'number') throw malo('The "credits" field is required and must be a number.');
  return { nombre: exigirTexto(cuerpo, 'name'), creditos: cuerpo.credits };
}

function periodoDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return {
    nombre: exigirTexto(cuerpo, 'name'),
    fechaInicio: exigirFecha(cuerpo, 'start_date'),
    fechaFin: exigirFecha(cuerpo, 'end_date')
  };
}

function limiteDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return exigirEntero(cuerpo, 'limit');
}

// Al editar, el periodo no se manda: ya no se puede cambiar.
function cambiosDePlanDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return { nombre: exigirTexto(cuerpo, 'name'), carreraIds: exigirCarreras(cuerpo) };
}

function planDesdeApp(cuerpo) {
  return { ...cambiosDePlanDesdeApp(cuerpo), periodoId: exigirTexto(cuerpo, 'period_id') };
}

// { day, start_time, end_time, classroom? }. "monday" también vale.
function claseDesdeApp(clase) {
  exigirObjeto(clase);
  const dia = DIAS.indexOf(exigirTexto(clase, 'day').trim().toUpperCase());
  if (dia < 1) throw malo(`Day must be one of: ${DIAS.slice(1).join(', ')}.`);

  return {
    diaSemana: dia,
    horaInicio: exigirTexto(clase, 'start_time'),
    horaFin: exigirTexto(clase, 'end_time'),
    aula: textoOpcional(clase, 'classroom')
  };
}

function cambiosDeMateriaDesdeApp(cuerpo) {
  exigirObjeto(cuerpo);
  return {
    profesorId: exigirTexto(cuerpo, 'professor_id'),
    carreraIds: exigirCarreras(cuerpo),
    bloques: exigirLista(cuerpo, 'classes').map(claseDesdeApp)
  };
}

function materiaDePlanDesdeApp(cuerpo) {
  return { ...cambiosDeMateriaDesdeApp(cuerpo), materiaId: exigirTexto(cuerpo, 'subject_id') };
}

// ---------------- De GraphQL a la app ----------------

// "2027-08-15T00:00:00.000Z" -> "2027-08-15". Sin la hora, para que el celular no la pase a
// la hora de México y muestre un día antes.
function soloFecha(fecha) {
  return fecha.slice(0, 10);
}

function materiaParaApp(materia) {
  return { subject_id: materia.id, name: materia.nombre, credits: materia.creditos };
}

function periodoParaApp(periodo) {
  return {
    period_id: periodo.id,
    name: periodo.nombre,
    start_date: soloFecha(periodo.fechaInicio),
    end_date: soloFecha(periodo.fechaFin)
  };
}

// plan_subject_id es la materia dentro del plan (para editarla o quitarla); subject es la
// materia del catálogo.
export function planParaApp(plan) {
  return {
    plan_id: plan.id,
    name: plan.nombre,
    period: periodoParaApp(plan.periodo),
    careers: plan.carreras.map(carreraParaApp),
    subjects: plan.materias.map((materia) => ({
      plan_subject_id: materia.id,
      subject: materiaParaApp(materia.materia),
      professor_id: materia.profesorId,
      professor: materia.profesor,
      careers: materia.carreras.map(carreraParaApp),
      classes: materia.bloques.map((bloque) => ({
        day: DIAS[bloque.diaSemana],
        start_time: bloque.horaInicio,
        end_time: bloque.horaFin,
        classroom: bloque.aula
      }))
    }))
  };
}

export function horarioParaApp({ carrera, periodo, dias }) {
  return {
    career: carreraParaApp(carrera),
    period: periodoParaApp(periodo),
    days: dias.map(({ diaSemana, clases }) => ({
      day: DIAS[diaSemana],
      classes: clases.map((clase) => ({
        plan_subject_id: clase.materiaDePlanId,
        subject: clase.materia,
        professor: clase.profesor,
        start_time: clase.horaInicio,
        end_time: clase.horaFin,
        classroom: clase.aula
      }))
    }))
  };
}

// ---------------- Rutas ----------------

const MATERIAS = /^\/subjects$/;
const PERIODOS = /^\/periods$/;
const PERIODO = /^\/periods\/([^/]+)$/;
const PROFESORES = /^\/professors$/;
const LIMITE = /^\/subject-limit$/;
const PLANES = /^\/plans$/;
const PLAN = /^\/plans\/([^/]+)$/;
const MATERIAS_DE_PLAN = /^\/plans\/([^/]+)\/subjects$/;
const MATERIA_DE_PLAN = /^\/plan-subjects\/([^/]+)$/;
const HORARIO = /^\/schedule$/;

// Si no viene en la URL, o viene vacío (?period_id=), mando null.
const deLaUrl = (consulta, nombre) => consulta.get(nombre) || null;

export const RUTAS_PLANES = [
  {
    metodo: 'GET',
    patron: MATERIAS,
    operacion: 'materias',
    variables: () => ({}),
    respuesta: (data) => data.materias.map(materiaParaApp)
  },
  {
    metodo: 'POST',
    patron: MATERIAS,
    operacion: 'crearMateria',
    variables: (_params, cuerpo) => ({ input: materiaDesdeApp(cuerpo) }),
    respuesta: (data) => materiaParaApp(data.crearMateria),
    status: 201
  },
  {
    metodo: 'GET',
    patron: PERIODOS,
    operacion: 'periodos',
    variables: () => ({}),
    respuesta: (data) => data.periodos.map(periodoParaApp)
  },
  {
    metodo: 'POST',
    patron: PERIODOS,
    operacion: 'crearPeriodo',
    variables: (_params, cuerpo) => ({ input: periodoDesdeApp(cuerpo) }),
    respuesta: (data) => periodoParaApp(data.crearPeriodo),
    status: 201
  },
  {
    metodo: 'PUT',
    patron: PERIODO,
    operacion: 'actualizarPeriodo',
    variables: ([id], cuerpo) => ({ id, input: periodoDesdeApp(cuerpo) }),
    respuesta: (data) => periodoParaApp(data.actualizarPeriodo)
  },
  {
    metodo: 'DELETE',
    patron: PERIODO,
    operacion: 'eliminarPeriodo',
    variables: ([id]) => ({ id }),
    respuesta: (data) => ({ period_id: data.eliminarPeriodo, deleted: true })
  },
  {
    metodo: 'GET',
    patron: PROFESORES,
    operacion: 'profesores',
    variables: () => ({}),
    respuesta: (data) => data.profesores.map(({ id, nombre }) => ({ professor_id: id, name: nombre }))
  },
  {
    metodo: 'GET',
    patron: LIMITE,
    operacion: 'limiteMaterias',
    variables: () => ({}),
    respuesta: (data) => ({ limit: data.limiteMaterias })
  },
  {
    metodo: 'PUT',
    patron: LIMITE,
    operacion: 'actualizarLimite',
    variables: (_params, cuerpo) => ({ limite: limiteDesdeApp(cuerpo) }),
    respuesta: (data) => ({ limit: data.actualizarLimiteMaterias })
  },
  {
    metodo: 'GET',
    patron: PLANES,
    operacion: 'planes',
    variables: (_params, _cuerpo, consulta) => ({ periodoId: deLaUrl(consulta, 'period_id') }),
    respuesta: (data) => data.planesAcademicos.map(planParaApp)
  },
  {
    metodo: 'POST',
    patron: PLANES,
    operacion: 'crearPlan',
    variables: (_params, cuerpo) => ({ input: planDesdeApp(cuerpo) }),
    respuesta: (data) => planParaApp(data.crearPlanAcademico),
    status: 201
  },
  {
    metodo: 'GET',
    patron: PLAN,
    operacion: 'plan',
    variables: ([id]) => ({ id }),
    respuesta: (data) => (data.planAcademico ? planParaApp(data.planAcademico) : null),
    noExiste: 'That plan does not exist.'
  },
  {
    metodo: 'PUT',
    patron: PLAN,
    operacion: 'actualizarPlan',
    variables: ([id], cuerpo) => ({ id, input: cambiosDePlanDesdeApp(cuerpo) }),
    respuesta: (data) => planParaApp(data.actualizarPlanAcademico)
  },
  {
    metodo: 'DELETE',
    patron: PLAN,
    operacion: 'eliminarPlan',
    variables: ([id]) => ({ id }),
    respuesta: (data) => ({ plan_id: data.eliminarPlanAcademico, deleted: true })
  },
  {
    metodo: 'POST',
    patron: MATERIAS_DE_PLAN,
    operacion: 'agregarMateria',
    variables: ([planId], cuerpo) => ({ planId, input: materiaDePlanDesdeApp(cuerpo) }),
    respuesta: (data) => planParaApp(data.agregarMateriaAPlan),
    status: 201
  },
  {
    metodo: 'PUT',
    patron: MATERIA_DE_PLAN,
    operacion: 'actualizarMateria',
    variables: ([id], cuerpo) => ({ id, input: cambiosDeMateriaDesdeApp(cuerpo) }),
    respuesta: (data) => planParaApp(data.actualizarMateriaDePlan)
  },
  {
    metodo: 'DELETE',
    patron: MATERIA_DE_PLAN,
    operacion: 'quitarMateria',
    variables: ([id]) => ({ id }),
    respuesta: (data) => planParaApp(data.quitarMateriaDePlan)
  },
  {
    // Sin career_id es el de la carrera del alumno; sin period_id, el periodo actual.
    metodo: 'GET',
    patron: HORARIO,
    operacion: 'horario',
    variables: (_params, _cuerpo, consulta) => ({
      carreraId: deLaUrl(consulta, 'career_id'),
      periodoId: deLaUrl(consulta, 'period_id')
    }),
    respuesta: (data) => horarioParaApp(data.horarioDeCarrera)
  }
];
