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
import { createRabbitPublisher } from './infrastructure/rabbitmq-event-publisher.js';
import { createSportsUseCases } from './application/sports-use-cases.js';
import { createEventosUseCases } from './application/eventos-use-cases.js';
import { createAccesoUseCases } from './application/acceso-use-cases.js';
import { createInscripcionesUseCases } from './application/inscripciones-use-cases.js';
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
      }
    },

    Mutation: {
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

      registrarAsistente: async (_, { input }, { actor }) => {
        assertCanReadEvents(actor);
        return eventosUseCases.registrarAsistente(actor, input);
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
    }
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