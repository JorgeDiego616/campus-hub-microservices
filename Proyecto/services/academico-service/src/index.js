import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import { parse } from 'graphql';
import { AcademicUseCases } from './application/academic-use-cases.js';
import { PeriodosUseCases } from './application/periodos-use-cases.js';
import { PlanesUseCases } from './application/planes-use-cases.js';
import { connectMongo } from './infrastructure/mongo-connection.js';
import { createMongooseRepositories } from './infrastructure/mongoose-repositories.js';
import { RabbitMqEventPublisher } from './infrastructure/rabbitmq-event-publisher.js';
import { createCache } from './infrastructure/redis-cache.js';
import { createSeguridadClient } from './infrastructure/seguridad-client.js';
import { actorFromGatewayRequest } from './infrastructure/gateway-identity.js';
import { runtimeConfig } from './infrastructure/runtime-config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const typeDefs = parse(fs.readFileSync(path.join(__dirname, 'schema.graphql'), 'utf8'));

// Le agrega al actor sus permisos, que las reglas necesitan si es un coordinador. La uso
// solo donde hacen falta, para no preguntarle a seguridad cada vez que alguien ve algo.
const conPermisos = (resolver) => async (padre, args, contexto) => {
  const actor = await contexto.conPermisos(contexto.actor, contexto.authorization);
  return resolver(padre, args, { ...contexto, actor });
};

const resolvers = {
  Query: {
    carreras: (_, __, { useCases }) => useCases.listarCarreras(),
    catalogoCarreras: (_, __, { useCases }) => useCases.catalogoCarreras(),
    carrerasDeAlumnos: conPermisos((_, __, { actor, useCases }) => useCases.carrerasDeAlumnos(actor)),
    materias: (_, __, { useCases }) => useCases.listarMaterias(),
    periodos: (_, __, { useCases }) => useCases.listarPeriodos(),
    planesAcademicos: (_, { periodoId }, { actor, planes }) => planes.planes(actor, periodoId),
    planAcademico: (_, { id }, { actor, planes }) => planes.plan(actor, id),
    horarioDeCarrera: (_, args, { actor, planes }) => planes.horarioDeCarrera(actor, args),
    limiteMaterias: (_, __, { actor, planes }) => planes.limite(actor),
    perfilAcademico: (_, { usuarioId }, { actor, useCases }) => useCases.perfilAcademico(actor, usuarioId),
    asignaciones: (_, { periodoId }, { actor, useCases }) => useCases.asignaciones(actor, periodoId),
    inscripciones: (_, { alumnoId }, { actor, useCases }) => useCases.inscripciones(actor, alumnoId),
    calificaciones: (_, { inscripcionId }, { actor, useCases }) => useCases.calificaciones(actor, inscripcionId),
    faltas: (_, { inscripcionId }, { actor, useCases }) => useCases.faltas(actor, inscripcionId),
    examenes: (_, { asignacionMateriaId }, { actor, useCases }) => useCases.examenes(actor, asignacionMateriaId),
    horarios: (_, { periodoId }, { actor, useCases }) => useCases.horarios(actor, periodoId),
    miHorario: (_, { periodoId }, { actor, useCases }) => useCases.miHorario(actor, periodoId),
    horarioAlumno: (_, { alumnoId, periodoId }, { actor, useCases }) => useCases.horarioAlumno(actor, alumnoId, periodoId),
    inscripcionesDeAsignacion: (_, { asignacionMateriaId }, { actor, useCases }) => useCases.inscripcionesDeAsignacion(actor, asignacionMateriaId),
    sesionesDeAsignacion: (_, { asignacionMateriaId }, { actor, useCases }) => useCases.sesionesDeAsignacion(actor, asignacionMateriaId),
    asistenciasDeInscripcion: (_, { inscripcionId }, { actor, useCases }) => useCases.asistenciasDeInscripcion(actor, inscripcionId),
    expedienteBeca: (_, { alumnoId }, { actor, useCases }) => useCases.expedienteBeca(actor, alumnoId),
    beneficiariosBeca: conPermisos((_, __, { actor, useCases }) => useCases.beneficiariosBeca(actor))
  },
  Mutation: {
    actualizarCarrera: conPermisos((_, { id, input }, { actor, useCases }) => useCases.actualizarCatalogo(actor, 'carreras', id, input)),
    actualizarMateria: conPermisos((_, { id, input }, { actor, useCases }) => useCases.actualizarCatalogo(actor, 'materias', id, input)),
    crearCarrera: conPermisos((_, { input }, { actor, useCases }) => useCases.crearCarrera(actor, input)),
    crearMateria: conPermisos((_, { input }, { actor, useCases }) => useCases.crearMateria(actor, input)),
    crearPlanAcademico: conPermisos((_, { input }, { actor, planes }) => planes.crearPlan(actor, input)),
    actualizarPlanAcademico: conPermisos((_, { id, input }, { actor, planes }) => planes.actualizarPlan(actor, id, input)),
    eliminarPlanAcademico: conPermisos((_, { id }, { actor, planes }) => planes.eliminarPlan(actor, id)),
    agregarMateriaAPlan: conPermisos((_, { planId, input }, { actor, planes, authorization }) => planes.agregarMateria(actor, planId, input, authorization)),
    actualizarMateriaDePlan: conPermisos((_, { id, input }, { actor, planes, authorization }) => planes.actualizarMateria(actor, id, input, authorization)),
    quitarMateriaDePlan: conPermisos((_, { id }, { actor, planes }) => planes.quitarMateria(actor, id)),
    actualizarLimiteMaterias: conPermisos((_, { limite }, { actor, planes }) => planes.actualizarLimite(actor, limite)),
    crearPeriodo: conPermisos((_, { input }, { actor, useCases }) => useCases.crearPeriodo(actor, input)),
    actualizarPeriodo: conPermisos((_, { id, input }, { actor, periodos }) => periodos.actualizar(actor, id, input)),
    eliminarPeriodo: conPermisos((_, { id }, { actor, periodos }) => periodos.eliminar(actor, id)),
    asignarCarrera: conPermisos((_, args, { actor, useCases, authorization }) => useCases.asignarCarrera(actor, args, authorization)),
    guardarPerfilAcademico: (_, { input }, { actor, useCases }) => useCases.crearPerfil(actor, input),
    crearAsignacionMateria: (_, { input }, { actor, useCases }) => useCases.crearAsignacion(actor, input),
    cambiarProfesorAsignacion: (_, { id, profesorId }, { actor, useCases, authorization }) => useCases.cambiarProfesorAsignacion(actor, id, profesorId, authorization),
    inscribirAlumno: (_, { input }, { actor, useCases }) => useCases.inscribir(actor, input),
    registrarCalificacion: (_, { input }, { actor, useCases }) => useCases.registrarCalificacion(actor, input),
    registrarFalta: (_, { input }, { actor, useCases }) => useCases.registrarFalta(actor, input),
    registrarExamen: (_, { input }, { actor, useCases }) => useCases.registrarExamen(actor, input),
    registrarHorasBecarias: (_, { input }, { actor, useCases }) => useCases.registrarHorasBecarias(actor, input),
    asignarBeneficiarioBeca: conPermisos((_, { input }, { actor, useCases }) => useCases.asignarBeneficiarioBeca(actor, input)),
    registrarHorasComplementarias: (_, { input }, { actor, useCases }) => useCases.registrarHorasComplementarias(actor, input),
    crearSesionHorario: (_, { input }, { actor, useCases }) => useCases.crearSesionHorario(actor, input),
    actualizarSesionHorario: (_, { id, input }, { actor, useCases }) => useCases.actualizarSesionHorario(actor, id, input),
    eliminarSesionHorario: (_, { id }, { actor, useCases }) => useCases.eliminarSesionHorario(actor, id),
    registrarAsistenciaClase: (_, { input }, { actor, useCases }) => useCases.registrarAsistenciaClase(actor, input)
  },
  Periodo: { fechaInicio: (periodo) => new Date(periodo.fechaInicio).toISOString(), fechaFin: (periodo) => new Date(periodo.fechaFin).toISOString() },
  Calificacion: { fechaRegistro: (calificacion) => new Date(calificacion.fechaRegistro).toISOString() },
  Falta: { fecha: (falta) => new Date(falta.fecha).toISOString() },
  Examen: { fecha: (examen) => new Date(examen.fecha).toISOString() }
};

async function main() {
  await connectMongo(runtimeConfig.mongoUri);
  const eventPublisher = new RabbitMqEventPublisher(runtimeConfig.rabbitMqUrl);
  try { await eventPublisher.connect(); } catch (error) { console.warn(`RabbitMQ no disponible; los eventos de auditoría no se publicarán: ${error.message}`); }
  const cache = createCache(runtimeConfig.redisUrl);
  const { buscarEstudiante, buscarProfesor, conPermisos } = createSeguridadClient({ url: runtimeConfig.seguridadUrl });
  const repositories = createMongooseRepositories();
  const useCases = new AcademicUseCases({ buscarEstudiante, buscarProfesor, repositories, eventPublisher, cache, horarioTtlSeconds: runtimeConfig.horarioTtlSeconds });
  const planes = new PlanesUseCases({ repositories, eventPublisher, buscarProfesor, invalidarHorarios: (asignacion) => useCases.invalidarHorariosDeAsignacion(asignacion) });
  const periodos = new PeriodosUseCases({ repositories, enFila: planes.enFila.bind(planes), auditar: planes.auditar.bind(planes) });
  await useCases.sembrarCarreras();
  const server = new ApolloServer({ schema: buildSubgraphSchema([{ typeDefs, resolvers }]) });
  const { url } = await startStandaloneServer(server, { listen: { port: runtimeConfig.port }, context: async ({ req }) => ({ actor: actorFromGatewayRequest(req, runtimeConfig.jwtSecret), authorization: req.headers.authorization, conPermisos, useCases, planes, periodos }) });
  console.log(`Subgrafo Académico levantado en ${url}`);
}

main().catch((error) => { console.error('Error fatal al iniciar academico-service:', error); process.exit(1); });
