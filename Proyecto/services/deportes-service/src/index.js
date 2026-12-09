import 'dotenv/config';

import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import { parse } from 'graphql';

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import mongoose from 'mongoose';

import { runtimeConfig } from './infrastructure/runtime-config.js';
import {
  createEquipoRepository,
  createEventoRepository,
  createInscripcionRepository,
  createRegistroEventoRepository
} from './infrastructure/mongoose-repositories.js';
import { createCompetitionRepository } from './infrastructure/competition-repository.js';
import { createRabbitPublisher } from './infrastructure/rabbitmq-event-publisher.js';
import { createSportsUseCases } from './application/sports-use-cases.js';
import { createEventosUseCases } from './application/eventos-use-cases.js';
import { createAccesoUseCases } from './application/acceso-use-cases.js';
import { createInscripcionesUseCases } from './application/inscripciones-use-cases.js';
import { createTeamActivityUseCases } from './application/team-activity-use-cases.js';
import { createTeamActivityRepository } from './infrastructure/team-activity-repository.js';
import { createCompetitionUseCases } from './application/competition-use-cases.js';
import { createNewsRepository } from './infrastructure/news-repository.js';
import { createNewsUseCases } from './application/news-use-cases.js';
import { createTarjetasNoticiasRepository } from './infrastructure/tarjetas-noticias-repository.js';
import { createTarjetasNoticiasUseCases } from './application/tarjetas-noticias-use-cases.js';
import { createEncuentrosRepository } from './infrastructure/encuentros-repository.js';
import { createEncuentrosUseCases } from './application/encuentros-use-cases.js';
import { createShopRepository } from './infrastructure/shop-repository.js';
import { createShopUseCases } from './application/shop-use-cases.js';
import { createActivitiesRepository } from './infrastructure/activities-repository.js';
import { createActivitiesUseCases } from './application/activities-use-cases.js';
import { actorFromGatewayRequest } from './infrastructure/gateway-identity.js';
import { createSeguridadClient } from './infrastructure/seguridad-client.js';
import { createAcademicoClient } from './infrastructure/academico-client.js';
import { estadoDelCupo, lugaresDelEquipo } from './domain/cupo.js';

import {
  assertCanReadSports,
  assertCanManageSports,
  assertCanManageTeams,
  assertCanEnroll,
  assertCanReadEvents
} from './domain/authorization.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const typeDefs = parse(
  fs.readFileSync(
    path.join(__dirname, 'schema.graphql'),
    'utf8'
  )
);

// --------------------------------------------------
// MongoDB
// --------------------------------------------------

async function conectarBaseDatos() {
  try {
    await mongoose.connect(runtimeConfig.mongoUri);

    console.log(
      '🔥 Conexión exitosa a MongoDB (deportes-service).'
    );
  } catch (error) {
    console.error(
      '❌ Error de conexión a MongoDB:',
      error.message
    );

    process.exit(1);
  }
}

// --------------------------------------------------
// Inicialización de dependencias
// --------------------------------------------------

async function main() {
  await conectarBaseDatos();

  const equipoRepository = createEquipoRepository();
  const inscripcionRepository = createInscripcionRepository();

  const eventPublisher = await createRabbitPublisher(
    runtimeConfig.rabbitMqUrl
  );

  const seguridadClient = createSeguridadClient({ url: runtimeConfig.seguridadUrl });
  // Para que las reglas sepan si un coordinador tiene el permiso de deportes.
  const { conPermisos } = seguridadClient;
  const academicoClient = createAcademicoClient({ url: runtimeConfig.academicoUrl });
  const teamActivity = createTeamActivityUseCases({ equipoRepository, inscripcionRepository, activityRepository: createTeamActivityRepository(), eventPublisher });
  const competition = createCompetitionUseCases({ repository: createCompetitionRepository(), equipoRepository, eventPublisher });
  const news = createNewsUseCases({ repository: createNewsRepository(), eventPublisher });
  const tarjetasNoticias = createTarjetasNoticiasUseCases({ repository: createTarjetasNoticiasRepository(), eventPublisher });
  const encuentros = createEncuentrosUseCases({ repository: createEncuentrosRepository(), equipoRepository, eventPublisher });
  const shop = createShopUseCases({ repository: createShopRepository(), eventPublisher });
  const activities = createActivitiesUseCases({ repository: createActivitiesRepository() });

  const useCases = createSportsUseCases({
    repositories: {
      equipoRepository,
      inscripcionRepository
    },
    eventPublisher,
    buscarEntrenador: seguridadClient.buscarEntrenador
  });

  const inscripcionesUseCases = createInscripcionesUseCases({
    repositories: {
      equipoRepository,
      inscripcionRepository
    },
    eventPublisher,
    buscarMatricula: seguridadClient.buscarMatricula,
    buscarMatriculaDeEstudiante: seguridadClient.buscarMatriculaDeEstudiante,
    listarCarreras: academicoClient.listarCarreras
  });

  // Eventos y QR van en sus propios casos de uso (eventos-use-cases.js)
  // para no revolverlos con equipos y prácticas. Comparten el publicador.
  const repositoriosDeEventos = {
    eventoRepository: createEventoRepository(),
    registroEventoRepository: createRegistroEventoRepository()
  };
  const eventosUseCases = createEventosUseCases({ repositories: repositoriosDeEventos, eventPublisher });
  const accesoUseCases = createAccesoUseCases({ repositories: repositoriosDeEventos, eventPublisher });

  // ------------------------------------------------
  // GraphQL
  // ------------------------------------------------

  const resolvers = {
    Query: {
      productos: () => shop.products(), producto: (_, { id }) => shop.product(id), productosAdmin: (_, __, { actor }) => shop.adminProducts(actor), pedidos: (_, __, { actor }) => shop.orders(actor), pedido: (_, { id }, { actor }) => shop.order(actor, id),
      noticiasPublicadas: (_, { categoria }) => news.publicNews(categoria),
      noticiaPublicada: (_, { id }) => news.publicDetail(id),
      noticias: (_, __, { actor }) => news.all(actor),
      // conPermisos solo le pregunta a seguridad si es COORDINADOR; lo necesito para puedoEditar.
      tarjetasNoticias: async (_, __, { actor, authorization }) => tarjetasNoticias.listar(await conPermisos(actor, authorization)),
      encuentros: (_, __, { actor }) => encuentros.listar(actor),
      actividadesPublicadas: (_, { categoria }) => activities.publicActivities(categoria),
      actividades: (_, __, { actor }) => activities.all(actor),
      torneos: (_, __, { actor }) => competition.tournaments(actor),
      torneo: (_, { id }, { actor }) => competition.tournament(actor, id),
      participantesDeTorneo: (_, { torneoId }, { actor }) => competition.participants(actor, torneoId),
      partidosDeTorneo: (_, { torneoId }, { actor }) => competition.matches(actor, torneoId),
      resultadosDeTorneo: (_, { torneoId, equipoId }, { actor }) => competition.results(actor, torneoId, equipoId),
      misEquiposDeportivos: (_, __, { actor }) => teamActivity.misEquipos(actor),
      misFavoritosDeportivos: (_, __, { actor }) => teamActivity.favoritos(actor),
      asistenciasDeEquipo: async (_, { equipoId }, { actor, authorization }) => teamActivity.asistencias(await conPermisos(actor, authorization), equipoId),
      verEquipo: async (_, { id }, { actor }) => {
        assertCanReadSports(actor);
        return useCases.verEquipo(id);
      },

      allEquipos: async (_, __, { actor }) => {
        assertCanReadSports(actor);
        return useCases.allEquipos();
      },

      // Aquí solo pido sesión; si puede ver este equipo lo revisa el caso de uso.
      inscritosDeEquipo: async (_, { equipoId }, { actor, authorization }) => {
        assertCanReadSports(actor);
        return inscripcionesUseCases.inscritosDeEquipo(await conPermisos(actor, authorization), equipoId);
      },

      reportePracticasPorDeporte: async (_, __, { actor }) => {
        assertCanReadSports(actor);
        return useCases.reportePracticasPorDeporte();
      },

      // ---------- Eventos y QR ----------
      // Las queries no pasan por el RBAC de Neo4j del Gateway (ese solo
      // revisa mutaciones), por eso aquí se pide sesión sí o sí.
      eventos: async (_, __, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.eventos(actor);
      },

      evento: async (_, { id }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.evento(actor, id);
      },

      capacidadDeEvento: async (_, { eventoId }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.capacidadDeEvento(eventoId);
      },

      // Quién puede ver la lista (dueño o ADMIN) lo revisa el caso de uso,
      // porque necesita leer primero el evento para saber quién lo creó.
      registrosDeEvento: async (_, { eventoId }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.registrosDeEvento(actor, eventoId);
      },

      misRegistrosDeEventos: async (_, __, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.misRegistros(actor);
      }
    },

    Mutation: {
      guardarProducto: (_, { input }, { actor }) => shop.saveProduct(actor, input), crearPedido: (_, { input }, { actor }) => shop.createOrder(actor, input), cambiarEstadoPedido: (_, { id, estado }, { actor }) => shop.state(actor, id, estado),
      crearNoticia: (_, { input }, { actor }) => news.create(actor, input),
      actualizarNoticia: (_, { input }, { actor }) => news.update(actor, input),
      cambiarEstadoNoticia: (_, { id, estado }, { actor }) => news.state(actor, id, estado),
      archivarNoticia: (_, { id }, { actor }) => news.archive(actor, id),
      crearTarjetaNoticia: async (_, { input }, { actor, authorization }) => tarjetasNoticias.crear(await conPermisos(actor, authorization), input),
      actualizarTarjetaNoticia: async (_, { id, input }, { actor, authorization }) => tarjetasNoticias.actualizar(await conPermisos(actor, authorization), id, input),
      borrarTarjetaNoticia: async (_, { id }, { actor, authorization }) => tarjetasNoticias.borrar(await conPermisos(actor, authorization), id),
      crearEncuentro: async (_, { input }, { actor, authorization }) => encuentros.crear(await conPermisos(actor, authorization), input),
      actualizarEncuentro: async (_, { id, input }, { actor, authorization }) => encuentros.actualizar(await conPermisos(actor, authorization), id, input),
      finalizarEncuentro: async (_, { id, marcadorLocal, marcadorVisitante }, { actor, authorization }) => encuentros.finalizar(await conPermisos(actor, authorization), id, marcadorLocal, marcadorVisitante),
      corregirMarcadorEncuentro: async (_, { id, marcadorLocal, marcadorVisitante }, { actor, authorization }) => encuentros.corregirMarcador(await conPermisos(actor, authorization), id, marcadorLocal, marcadorVisitante),
      borrarEncuentro: async (_, { id }, { actor, authorization }) => encuentros.borrar(await conPermisos(actor, authorization), id),
      crearActividad: (_, { input }, { actor }) => activities.create(actor, input),
      actualizarActividad: (_, { input }, { actor }) => activities.update(actor, input),
      cambiarEstadoActividad: (_, { id, estado }, { actor }) => activities.state(actor, id, estado),
      crearTorneo: async (_, { input }, { actor, authorization }) => competition.createTournament(await conPermisos(actor, authorization), input),
      actualizarTorneo: async (_, { input }, { actor, authorization }) => competition.updateTournament(await conPermisos(actor, authorization), input),
      cambiarEstadoTorneo: async (_, { torneoId, estado }, { actor, authorization }) => competition.setTournamentState(await conPermisos(actor, authorization), torneoId, estado),
      registrarParticipanteTorneo: async (_, { torneoId, equipoId }, { actor, authorization }) => competition.addParticipant(await conPermisos(actor, authorization), torneoId, equipoId),
      retirarParticipanteTorneo: async (_, { torneoId, equipoId }, { actor, authorization }) => competition.removeParticipant(await conPermisos(actor, authorization), torneoId, equipoId),
      crearPartido: async (_, { input }, { actor, authorization }) => competition.createMatch(await conPermisos(actor, authorization), input),
      actualizarPartido: async (_, { input }, { actor, authorization }) => competition.updateMatch(await conPermisos(actor, authorization), input),
      registrarResultado: async (_, { input }, { actor, authorization }) => competition.recordResult(await conPermisos(actor, authorization), input),
      actualizarFichaJugador: async (_, input, { actor, authorization }) => teamActivity.ficha(await conPermisos(actor, authorization), input),
      cambiarFavoritoDeportivo: (_, { equipoId, activo }, { actor }) => teamActivity.favorito(actor, equipoId, activo),
      registrarAsistenciaPractica: async (_, { input }, { actor, authorization }) => teamActivity.asistencia(await conPermisos(actor, authorization), input),
      registrarEquipo: async (_, { nombre, deporte, categoria, entrenador, fotoUrl }, { actor, authorization }) => {
        assertCanManageTeams(await conPermisos(actor, authorization));
        // Le paso el actor para que el evento de auditoría diga quién fue y su IP.
        return useCases.registrarEquipo(actor, { nombre, deporte, categoria, entrenador, fotoUrl });
      },

      actualizarEquipo: async (_, { id, nombre, deporte, categoria, entrenador, fotoUrl }, { actor, authorization }) => {
        assertCanManageTeams(await conPermisos(actor, authorization));
        return useCases.actualizarEquipo(actor, { id, nombre, deporte, categoria, entrenador, fotoUrl });
      },

      eliminarEquipo: async (_, { id }, { actor, authorization }) => {
        assertCanManageTeams(await conPermisos(actor, authorization));
        return useCases.eliminarEquipo(actor, id);
      },

      asignarEntrenador: async (_, { equipoId, entrenadorId }, { actor, authorization }) => {
        assertCanManageTeams(await conPermisos(actor, authorization));
        return useCases.asignarEntrenador(actor, { equipoId, entrenadorId }, authorization);
      },

      quitarEntrenador: async (_, { equipoId }, { actor, authorization }) => {
        assertCanManageTeams(await conPermisos(actor, authorization));
        return useCases.quitarEntrenador(actor, equipoId);
      },

      // Aquí solo pido sesión; si puede editar este equipo lo revisa el caso de uso.
      actualizarCupo: async (_, { equipoId, cupo }, { actor, authorization }) => {
        assertCanReadSports(actor);
        return useCases.actualizarCupo(await conPermisos(actor, authorization), { equipoId, cupo });
      },

      inscribirseEnEquipo: async (_, { equipoId, input }, { actor, authorization }) => {
        assertCanEnroll(actor);
        return inscripcionesUseCases.inscribirse(actor, { ...input, equipoId }, authorization);
      },

      // No pido que sea ESTUDIANTE: si a alguien le cambian el rol, debe poder
      // salirse de los equipos en los que ya estaba.
      darseDeBajaDeEquipo: async (_, { equipoId }, { actor }) => {
        assertCanReadSports(actor);
        return inscripcionesUseCases.darseDeBaja(actor, equipoId);
      },

      // Las del gestor. conPermisos le agrega al COORDINADOR sus permisos para que el
      // caso de uso revise que tenga DEPORTES (el ADMIN pasa siempre).
      inscribirAlumnoEnEquipo: async (_, { equipoId, alumnoId, input }, { actor, authorization }) => {
        assertCanReadSports(actor);
        return inscripcionesUseCases.inscribirAlumno(
          await conPermisos(actor, authorization),
          { ...input, equipoId, alumnoId },
          authorization
        );
      },

      darDeBajaAlumnoDeEquipo: async (_, { equipoId, alumnoId }, { actor, authorization }) => {
        assertCanReadSports(actor);
        return inscripcionesUseCases.darDeBajaAlumno(await conPermisos(actor, authorization), equipoId, alumnoId);
      },

      registrarPractica: async (
        _,
        { equipoId, fecha, horaInicio, horaFin, ubicacionId },
        { actor }
      ) => {
        assertCanManageSports(actor);
        return useCases.registrarPractica(actor, {
          equipoId,
          fecha,
          horaInicio,
          horaFin,
          ubicacionId
        });
      },

      // El rol lo decide primero Neo4j en el Gateway; aquí va la segunda capa
      // (sesión obligatoria) y el caso de uso revisa lo que depende del
      // evento (ej. solo un gestor puede dar de alta un evento nuevo).
      crearEvento: async (_, { input }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.crearEvento(actor, input);
      },

      actualizarEvento: async (_, { input }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.actualizarEvento(actor, input);
      },

      cancelarEvento: async (_, { eventoId }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.cancelarEvento(actor, eventoId);
      },

      registrarAsistente: async (_, { input }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.registrarAsistente(actor, input);
      },

      cancelarMiRegistroEvento: async (_, { registroId }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.cancelarMiRegistro(actor, registroId);
      },

      crearQR: async (_, { input }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.crearQR(actor, input);
      },

      // Quién puede escanear lo revisa el caso de uso, porque depende de quién creó el evento.
      registrarAcceso: async (_, { eventoId, token }, { actor }) => {
        assertCanReadEvents(actor);
        return accesoUseCases.registrarAcceso(actor, { eventoId, token });
      }
    },

    Equipo: {
      __resolveReference: async (reference) => {
        return useCases.verEquipo(reference.id);
      },

      // Estos dos no están en Mongo: se calculan cada vez que se piden, así
      // nunca se quedan atrasados.
      lugaresDisponibles: (equipo) => lugaresDelEquipo(equipo),
      estadoCupo: (equipo) => estadoDelCupo(equipo),

      // Guardo la consulta en el contexto (que dura una sola petición) para que la
      // lista de equipos le pregunte a Mongo una vez y no una por cada equipo.
      estoyInscrito: async (equipo, _, context) => {
        if (!context.actor) return false;
        context.misEquipos ??= inscripcionesUseCases.equiposDelUsuario(context.actor);
        return (await context.misEquipos).has(equipo.id);
      }
    },

    InscripcionEquipo: {
      inscritoEn: ({ inscritoEn }) => inscritoEn.toISOString(),
      equipo: ({ equipoId }) => useCases.verEquipo(equipoId)
    },
    Torneo: {
      iniciaEn: ({ iniciaEn }) => new Date(iniciaEn).toISOString(),
      terminaEn: ({ terminaEn }) => new Date(terminaEn).toISOString()
    },
    Partido: { iniciaEn: ({ iniciaEn }) => new Date(iniciaEn).toISOString() },
    // Las fechas de las tarjetas salen como texto ISO, igual que las demás.
    // Los equipos los busco aparte para que salgan con su nombre y logo de ese momento.
    Encuentro: {
      equipoLocal: ({ equipoLocalId }) => equipoRepository.findById(equipoLocalId),
      equipoVisitante: ({ equipoVisitanteId }) => equipoRepository.findById(equipoVisitanteId),
      iniciaEn: ({ iniciaEn }) => new Date(iniciaEn).toISOString(),
      finalizadoEn: ({ finalizadoEn }) => (finalizadoEn ? new Date(finalizadoEn).toISOString() : null)
    },
    TarjetaNoticia: {
      creadaEn: ({ creadaEn }) => new Date(creadaEn).toISOString(),
      expiraEn: ({ expiraEn }) => new Date(expiraEn).toISOString()
    },
    Noticia: { fechaPublicacion: ({ fechaPublicacion }) => fechaPublicacion ? new Date(fechaPublicacion).toISOString() : null },
    Pedido: { creadoEn: ({ createdAt }) => new Date(createdAt).toISOString() },
    HistorialPedido: { cambiadoEn: ({ cambiadoEn }) => new Date(cambiadoEn).toISOString() }
  };

  // ------------------------------------------------
  // Apollo Server
  // ------------------------------------------------

  const server = new ApolloServer({
    schema: buildSubgraphSchema([
      {
        typeDefs,
        resolvers
      }
    ])
  });

  const port = runtimeConfig.port;

  const { url } = await startStandaloneServer(server, {
    listen: {
      port
    },
    context: async ({ req }) => ({
      // Instrumentación temporal segura: nunca imprime tokens ni valores de identidad.
      // eslint-disable-next-line no-console
      // instrumentacion temporal omitida durante la construccion del contexto
      actor: actorFromGatewayRequest(req, runtimeConfig.jwtSecret),
      // El token tal cual, para preguntarle a seguridad en nombre del usuario.
      authorization: req.headers.authorization
    })
  });

  console.log(
    `🏅 Subgrafo de Deportes levantado exitosamente en: ${url}`
  );
}

main().catch((error) => {
  console.error(
    '❌ Error fatal al iniciar el subgrafo de Deportes:',
    error
  );

  process.exit(1);
});
