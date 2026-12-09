import { Permisos, ROL_CON_PERMISOS } from '../domain/permisos.js';

const ROUTES = [
  { path: 'onboarding', title: 'Onboarding', public: true },
  { path: 'login', title: 'Login', public: true },
  { path: 'register', title: 'Registro', public: true },
  { path: 'tabs', title: 'Pestañas', public: false },
  { path: 'home_home', title: 'Inicio', public: false },
  { path: 'team_section', title: 'Equipos', public: false },
  { path: 'news_section', title: 'Noticias', public: false },
  { path: 'matches_section', title: 'Partidos', public: false },
  { path: 'profile_section', title: 'Perfil', public: false },
  { path: 'api_request', title: 'API', public: false },
  { path: 'team_detail/{name}', title: 'Detalle equipo', public: false },
  { path: 'match_detail/{id}', title: 'Detalle partido', public: false },
  { path: 'news_detail/{id}', title: 'Detalle noticia', public: false },
  { path: 'event_detail/{id}', title: 'Detalle evento', public: false },
  { path: 'registration_screen/{eventId}', title: 'Registro evento', public: false },
  { path: 'qr_screen', title: 'Crear evento / QR', public: false }
];

const ACCESS = [
  { role: 'ESTUDIANTE', path: 'home_home' },
  { role: 'ESTUDIANTE', path: 'team_section' },
  { role: 'ESTUDIANTE', path: 'news_section' },
  { role: 'ESTUDIANTE', path: 'matches_section' },
  { role: 'ESTUDIANTE', path: 'profile_section' },
  { role: 'ESTUDIANTE', path: 'api_request' },
  { role: 'ESTUDIANTE', path: 'tabs' },
  { role: 'ESTUDIANTE', path: 'team_detail/{name}' },
  { role: 'ESTUDIANTE', path: 'match_detail/{id}' },
  { role: 'ESTUDIANTE', path: 'news_detail/{id}' },
  { role: 'ESTUDIANTE', path: 'event_detail/{id}' },
  { role: 'ESTUDIANTE', path: 'registration_screen/{eventId}' },
  { role: 'ENTRENADOR', path: 'qr_screen' },
  { role: 'PROFESOR', path: 'qr_screen' },
  { role: 'COORDINADOR', path: 'qr_screen' }
  // Antes BECARIO también entraba aquí. Ya no existe ese rol: lo que hacía
  // (las becas) ahora lo hace COORDINADOR, que ya tiene qr_screen.
];

// Las mutaciones de GraphQL también las guardo como (:Route), pero con el
// prefijo 'gql:' para no confundirlas con las pantallas de la app.
// Así el Gateway puede usar la misma consulta [:INHERITS*0..] que ya tengo
// en validarAccesoRuta para saber si un usuario puede ejecutar una mutación.
// Las públicas (login, registro, logout) no se revisan por rol.
export const GRAPHQL_OPERATIONS = [
  { path: 'gql:actualizarFichaJugador', title: 'Actualizar ficha deportiva', public: false },
  { path: 'gql:cambiarFavoritoDeportivo', title: 'Cambiar favorito deportivo', public: false },
  { path: 'gql:registrarAsistenciaPractica', title: 'Registrar asistencia deportiva', public: false },
  { path: 'gql:login', title: 'Iniciar sesión', public: true },
  { path: 'gql:registrarUsuario', title: 'Registrar usuario', public: true },
  { path: 'gql:logout', title: 'Cerrar sesión', public: true },
  { path: 'gql:crearRol', title: 'Crear rol', public: false },
  { path: 'gql:cambiarRolUsuario', title: 'Cambiar rol de usuario', public: false },
  { path: 'gql:cambiarPermisosCoordinador', title: 'Cambiar permisos de coordinador', public: false },
  { path: 'gql:registrarEquipo', title: 'Registrar equipo', public: false },
  // Editar y borrar equipos desde la app. Si no están aquí, el Gateway las
  // rechaza con 403 aunque el usuario sea ADMIN.
  { path: 'gql:actualizarEquipo', title: 'Actualizar equipo', public: false },
  { path: 'gql:eliminarEquipo', title: 'Eliminar equipo', public: false },
  { path: 'gql:asignarEntrenador', title: 'Asignar entrenador a equipo', public: false },
  { path: 'gql:quitarEntrenador', title: 'Quitar entrenador de equipo', public: false },
  { path: 'gql:actualizarCupo', title: 'Actualizar cupo de equipo', public: false },
  { path: 'gql:inscribirseEnEquipo', title: 'Inscribirse en equipo', public: false },
  { path: 'gql:darseDeBajaDeEquipo', title: 'Darse de baja de equipo', public: false },
  { path: 'gql:inscribirAlumnoEnEquipo', title: 'Inscribir alumno en equipo', public: false },
  { path: 'gql:darDeBajaAlumnoDeEquipo', title: 'Dar de baja alumno de equipo', public: false },
  { path: 'gql:registrarPractica', title: 'Registrar práctica', public: false },
  { path: 'gql:crearEspacio', title: 'Crear espacio', public: false },
  { path: 'gql:activarEspacio', title: 'Activar espacio', public: false },
  { path: 'gql:desactivarEspacio', title: 'Desactivar espacio', public: false },
  { path: 'gql:crearCarrera', title: 'Crear carrera', public: false },
  { path: 'gql:actualizarCarrera', title: 'Editar carrera', public: false },
  { path: 'gql:actualizarMateria', title: 'Editar materia', public: false },
  { path: 'gql:asignarCarrera', title: 'Asignar carrera a un alumno', public: false },
  { path: 'gql:crearMateria', title: 'Crear materia', public: false },
  { path: 'gql:crearPlanAcademico', title: 'Crear plan académico', public: false },
  { path: 'gql:actualizarPlanAcademico', title: 'Actualizar plan académico', public: false },
  { path: 'gql:eliminarPlanAcademico', title: 'Eliminar plan académico', public: false },
  { path: 'gql:agregarMateriaAPlan', title: 'Agregar materia a un plan', public: false },
  { path: 'gql:actualizarMateriaDePlan', title: 'Actualizar materia de un plan', public: false },
  { path: 'gql:quitarMateriaDePlan', title: 'Quitar materia de un plan', public: false },
  { path: 'gql:actualizarLimiteMaterias', title: 'Cambiar el límite de materias', public: false },
  { path: 'gql:crearPeriodo', title: 'Crear periodo', public: false },
  { path: 'gql:actualizarPeriodo', title: 'Actualizar periodo', public: false },
  { path: 'gql:eliminarPeriodo', title: 'Eliminar periodo', public: false },
  { path: 'gql:crearAsignacionMateria', title: 'Asignar materia', public: false },
  { path: 'gql:cambiarProfesorAsignacion', title: 'Cambiar profesor de asignación', public: false },
  { path: 'gql:crearSesionHorario', title: 'Crear sesión de horario', public: false },
  { path: 'gql:actualizarSesionHorario', title: 'Actualizar sesión de horario', public: false },
  { path: 'gql:eliminarSesionHorario', title: 'Eliminar sesión de horario', public: false },
  { path: 'gql:registrarCalificacion', title: 'Registrar calificación', public: false },
  { path: 'gql:registrarFalta', title: 'Registrar falta', public: false },
  { path: 'gql:registrarAsistenciaClase', title: 'Registrar asistencia de clase', public: false },
  { path: 'gql:registrarExamen', title: 'Registrar examen', public: false },
  { path: 'gql:inscribirAlumno', title: 'Inscribir alumno', public: false },
  { path: 'gql:guardarPerfilAcademico', title: 'Guardar perfil académico', public: false },
  { path: 'gql:registrarHorasComplementarias', title: 'Registrar horas complementarias', public: false },
  { path: 'gql:registrarHorasBecarias', title: 'Registrar horas becarias', public: false },
  { path: 'gql:asignarBeneficiarioBeca', title: 'Asignar beneficiario de beca', public: false },
  // Eventos y QR (deportes-service). Si no las doy de alta aquí, el Gateway
  // las bloquea con 403 porque cierra todo lo que no está en el catálogo.
  { path: 'gql:crearEvento', title: 'Crear evento', public: false },
  { path: 'gql:actualizarEvento', title: 'Actualizar evento', public: false },
  { path: 'gql:cancelarEvento', title: 'Cancelar evento', public: false },
  { path: 'gql:registrarAsistente', title: 'Registrar asistente a evento', public: false },
  { path: 'gql:cancelarMiRegistroEvento', title: 'Cancelar registro propio de evento', public: false },
  { path: 'gql:crearTorneo', title: 'Crear torneo', public: false },
  { path: 'gql:actualizarTorneo', title: 'Actualizar torneo', public: false },
  { path: 'gql:cambiarEstadoTorneo', title: 'Cambiar estado de torneo', public: false },
  { path: 'gql:registrarParticipanteTorneo', title: 'Registrar participante de torneo', public: false },
  { path: 'gql:retirarParticipanteTorneo', title: 'Retirar participante de torneo', public: false },
  { path: 'gql:crearPartido', title: 'Crear partido', public: false },
  { path: 'gql:actualizarPartido', title: 'Actualizar partido', public: false },
  { path: 'gql:registrarResultado', title: 'Registrar resultado', public: false },
  { path: 'gql:crearActividad', title: 'Crear actividad', public: false },
  { path: 'gql:actualizarActividad', title: 'Actualizar actividad', public: false },
  { path: 'gql:cambiarEstadoActividad', title: 'Cambiar estado de actividad', public: false },
  { path: 'gql:crearNoticia', title: 'Crear noticia', public: false },
  { path: 'gql:actualizarNoticia', title: 'Actualizar noticia', public: false },
  { path: 'gql:cambiarEstadoNoticia', title: 'Cambiar estado de noticia', public: false },
  { path: 'gql:archivarNoticia', title: 'Archivar noticia', public: false },
  { path: 'gql:crearTarjetaNoticia', title: 'Crear tarjeta de noticia', public: false },
  { path: 'gql:actualizarTarjetaNoticia', title: 'Actualizar tarjeta de noticia', public: false },
  { path: 'gql:borrarTarjetaNoticia', title: 'Borrar tarjeta de noticia', public: false },
  { path: 'gql:crearEncuentro', title: 'Crear partido de la app', public: false },
  { path: 'gql:actualizarEncuentro', title: 'Actualizar partido de la app', public: false },
  { path: 'gql:finalizarEncuentro', title: 'Finalizar partido de la app', public: false },
  { path: 'gql:corregirMarcadorEncuentro', title: 'Corregir score de partido de la app', public: false },
  { path: 'gql:borrarEncuentro', title: 'Borrar partido de la app', public: false },
  { path: 'gql:guardarProducto', title: 'Administrar productos', public: false },
  { path: 'gql:crearPedido', title: 'Crear pedido de tienda', public: false },
  { path: 'gql:cambiarEstadoPedido', title: 'Gestionar pedidos', public: false },
  { path: 'gql:crearQR', title: 'Generar código QR', public: false },
  { path: 'gql:registrarAcceso', title: 'Escanear QR de evento', public: false }
];

// Solo le doy el permiso al rol más bajo que lo necesita.
// Los roles de arriba lo reciben solos por la herencia, por ejemplo
// ADMIN -> ENTRENADOR, entonces ADMIN también puede registrarPractica.
export const GRAPHQL_ACCESS = [
  { role: 'COORDINADOR', path: 'gql:crearActividad' },
  { role: 'COORDINADOR', path: 'gql:actualizarActividad' },
  { role: 'COORDINADOR', path: 'gql:cambiarEstadoActividad' },
  { role: 'ENTRENADOR', path: 'gql:actualizarFichaJugador' },
  { role: 'ESTUDIANTE', path: 'gql:cambiarFavoritoDeportivo' },
  { role: 'ENTRENADOR', path: 'gql:registrarAsistenciaPractica' },
  { role: 'ADMIN', path: 'gql:actualizarCarrera' },
  { role: 'ADMIN', path: 'gql:actualizarMateria' },
  { role: 'ADMIN', path: 'gql:crearRol' },
  { role: 'ADMIN', path: 'gql:cambiarRolUsuario' },
  { role: 'ADMIN', path: 'gql:cambiarPermisosCoordinador' },
  { role: 'ADMIN', path: 'gql:crearEspacio' },
  { role: 'ADMIN', path: 'gql:activarEspacio' },
  { role: 'ADMIN', path: 'gql:desactivarEspacio' },
  { role: 'ADMIN', path: 'gql:crearAsignacionMateria' },
  { role: 'ADMIN', path: 'gql:cambiarProfesorAsignacion' },
  { role: 'ADMIN', path: 'gql:crearSesionHorario' },
  { role: 'ADMIN', path: 'gql:actualizarSesionHorario' },
  { role: 'ADMIN', path: 'gql:eliminarSesionHorario' },
  // El COORDINADOR también lo puede con el permiso DEPORTES (PERMISSION_ACCESS). Que el
  // ENTRENADOR solo toque sus equipos lo revisa deportes-service.
  { role: 'ENTRENADOR', path: 'gql:actualizarCupo' },
  // Los demás roles lo heredan; deportes-service revisa que sea ESTUDIANTE.
  { role: 'ESTUDIANTE', path: 'gql:inscribirseEnEquipo' },
  { role: 'ESTUDIANTE', path: 'gql:darseDeBajaDeEquipo' },
  { role: 'ENTRENADOR', path: 'gql:registrarPractica' },
  { role: 'PROFESOR', path: 'gql:registrarCalificacion' },
  { role: 'PROFESOR', path: 'gql:registrarFalta' },
  { role: 'PROFESOR', path: 'gql:registrarAsistenciaClase' },
  { role: 'PROFESOR', path: 'gql:registrarExamen' },
  { role: 'ESTUDIANTE', path: 'gql:inscribirAlumno' },
  // Era de ESTUDIANTE, pero académico ya solo se lo permitía al ADMIN.
  { role: 'ADMIN', path: 'gql:guardarPerfilAcademico' },
  { role: 'ESTUDIANTE', path: 'gql:registrarHorasComplementarias' },
  // Las becas ahora las maneja COORDINADOR (antes era BECARIO, que ya quité).
  // El estudiante no se registra sus horas solo. ADMIN lo hereda.
  { role: 'COORDINADOR', path: 'gql:registrarHorasBecarias' },
  { role: 'COORDINADOR', path: 'gql:asignarBeneficiarioBeca' },
  // Crear eventos: los mismos 3 roles que ven la pantalla qr_screen
  // (ACCESS de arriba). ADMIN los hereda a todos.
  { role: 'ENTRENADOR', path: 'gql:crearEvento' },
  { role: 'PROFESOR', path: 'gql:crearEvento' },
  { role: 'COORDINADOR', path: 'gql:crearEvento' },
  { role: 'ENTRENADOR', path: 'gql:actualizarEvento' },
  { role: 'PROFESOR', path: 'gql:actualizarEvento' },
  { role: 'COORDINADOR', path: 'gql:actualizarEvento' },
  { role: 'ENTRENADOR', path: 'gql:cancelarEvento' },
  { role: 'PROFESOR', path: 'gql:cancelarEvento' },
  { role: 'COORDINADOR', path: 'gql:cancelarEvento' },
  // Escanean los mismos que crean eventos. Que sea su evento lo revisa deportes-service.
  { role: 'ENTRENADOR', path: 'gql:registrarAcceso' },
  { role: 'PROFESOR', path: 'gql:registrarAcceso' },
  { role: 'COORDINADOR', path: 'gql:registrarAcceso' },
  // Registrarse y pedir su QR lo hace el estudiante (registration_screen);
  // todos los demás roles heredan ESTUDIANTE. Que solo un gestor pueda dar
  // de alta un evento nuevo desde crearQR lo revisa deportes-service,
  // porque depende de si el evento ya existe (Neo4j no lo sabe).
  { role: 'ESTUDIANTE', path: 'gql:registrarAsistente' },
  { role: 'ESTUDIANTE', path: 'gql:cancelarMiRegistroEvento' },
  { role: 'COORDINADOR', path: 'gql:crearTorneo' },
  { role: 'COORDINADOR', path: 'gql:actualizarTorneo' },
  { role: 'COORDINADOR', path: 'gql:cambiarEstadoTorneo' },
  { role: 'COORDINADOR', path: 'gql:registrarParticipanteTorneo' },
  { role: 'COORDINADOR', path: 'gql:retirarParticipanteTorneo' },
  { role: 'COORDINADOR', path: 'gql:crearPartido' },
  { role: 'COORDINADOR', path: 'gql:actualizarPartido' },
  { role: 'COORDINADOR', path: 'gql:registrarResultado' },
  { role: 'ENTRENADOR', path: 'gql:registrarResultado' },
  { role: 'ADMIN', path: 'gql:crearNoticia' },
  { role: 'ADMIN', path: 'gql:actualizarNoticia' },
  { role: 'ADMIN', path: 'gql:cambiarEstadoNoticia' },
  { role: 'ADMIN', path: 'gql:archivarNoticia' },
  { role: 'ADMIN', path: 'gql:guardarProducto' },
  { role: 'ADMIN', path: 'gql:cambiarEstadoPedido' },
  { role: 'ESTUDIANTE', path: 'gql:crearPedido' },
  { role: 'ESTUDIANTE', path: 'gql:crearQR' }
];

// Lo que se puede hacer con cada permiso de coordinador. El rol COORDINADOR ya no da nada
// de esto por sí solo: se lo tiene que dar el ADMIN.
export const PERMISSION_ACCESS = {
  [Permisos.DEPORTES]: [
    'gql:registrarEquipo',
    'gql:actualizarEquipo',
    'gql:eliminarEquipo',
    'gql:asignarEntrenador',
    'gql:quitarEntrenador',
    'gql:actualizarCupo',
    // Inscribir y dar de baja a otro alumno: igual que administrar equipos, solo
    // ADMIN y el COORDINADOR que tenga DEPORTES (no se lo doy al rol completo).
    'gql:inscribirAlumnoEnEquipo',
    'gql:darDeBajaAlumnoDeEquipo',
    // Los partidos sencillos de la app (encuentros): crear, editar, finalizar con su score,
    // corregirlo y borrar. Cualquier gestor de deportes, aunque no lo haya creado.
    'gql:crearEncuentro',
    'gql:actualizarEncuentro',
    'gql:finalizarEncuentro',
    'gql:corregirMarcadorEncuentro',
    'gql:borrarEncuentro'
  ],
  [Permisos.ACADEMICO]: [
    'gql:crearCarrera',
    'gql:asignarCarrera',
    'gql:crearMateria',
    'gql:crearPeriodo',
    'gql:actualizarPeriodo',
    'gql:eliminarPeriodo',
    'gql:crearPlanAcademico',
    'gql:actualizarPlanAcademico',
    'gql:eliminarPlanAcademico',
    'gql:agregarMateriaAPlan',
    'gql:actualizarMateriaDePlan',
    'gql:quitarMateriaDePlan',
    'gql:actualizarLimiteMaterias',
    // Las tarjetas de noticias de la pestaña NEWS. Que solo el autor (o el ADMIN) pueda
    // editar o borrar la suya lo revisa deportes-service, porque Neo4j no sabe de quién es.
    'gql:crearTarjetaNoticia',
    'gql:actualizarTarjetaNoticia',
    'gql:borrarTarjetaNoticia'
  ]
};

// Permisos que ya quitamos. No basta con borrarlos de la lista de arriba:
// el MERGE solo agrega, así que en un Neo4j que ya existía (mi PC o la VM)
// la relación vieja seguiría ahí y el rol conservaría el permiso.
const REVOKED_ACCESS = [
  { role: 'ENTRENADOR', path: 'gql:registrarEquipo' },
  { role: 'ESTUDIANTE', path: 'gql:guardarPerfilAcademico' }
];

export async function seedRoutesAndAccess(driver) {
  const session = driver.session();
  try {
    await session.executeWrite(async (tx) => {
      for (const route of ROUTES) {
        await tx.run(
          `MERGE (rt:Route {path: $path})
           SET rt.title = $title, rt.public = $public`,
          route
        );
      }

      for (const { role, path } of ACCESS) {
        await tx.run(
          `MATCH (r:Role {name: $role})
           MATCH (rt:Route {path: $path})
           MERGE (r)-[:CAN_ACCESS]->(rt)`,
          { role, path }
        );
      }

      // Mismo MERGE que con las pantallas, solo que marco tipo = 'graphql'
      // para poder filtrarlas en Neo4j Browser si las quiero ver aparte.
      for (const operation of GRAPHQL_OPERATIONS) {
        await tx.run(
          `MERGE (rt:Route {path: $path})
           SET rt.title = $title, rt.public = $public, rt.tipo = 'graphql'`,
          operation
        );
      }

      for (const { role, path } of GRAPHQL_ACCESS) {
        await tx.run(
          `MATCH (r:Role {name: $role})
           MATCH (rt:Route {path: $path})
           MERGE (r)-[:CAN_ACCESS]->(rt)`,
          { role, path }
        );
      }

      for (const [permiso, paths] of Object.entries(PERMISSION_ACCESS)) {
        // El ADMIN no necesita el permiso, así que se lo doy a su rol. Al COORDINADOR se
        // lo quito del rol, porque antes lo tenía.
        await tx.run(
          `MATCH (rt:Route) WHERE rt.path IN $paths
           MATCH (p:Permission {name: $permiso})
           MATCH (admin:Role {name: 'ADMIN'})
           MERGE (p)-[:CAN_ACCESS]->(rt)
           MERGE (admin)-[:CAN_ACCESS]->(rt)
           WITH rt
           MATCH (:Role {name: $rol})-[viejo:CAN_ACCESS]->(rt)
           DELETE viejo`,
          { permiso, paths, rol: ROL_CON_PERMISOS }
        );
      }

      // Borro solo la relación; el rol y la ruta se quedan.
      for (const { role, path } of REVOKED_ACCESS) {
        await tx.run(
          `MATCH (:Role {name: $role})-[acceso:CAN_ACCESS]->(:Route {path: $path})
           DELETE acceso`,
          { role, path }
        );
      }
    });
  } finally {
    await session.close();
  }
}
