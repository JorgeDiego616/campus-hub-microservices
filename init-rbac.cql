// init-rbac.cql
// Modelo RBAC de UlsaHub para Neo4j 5.x.
// Uso: cypher-shell -u neo4j -p <password> -f init-rbac.cql
// El script es idempotente: puede ejecutarse varias veces sin duplicar datos.

// 1) Restricciones de unicidad
CREATE CONSTRAINT unique_user_id IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE;
CREATE CONSTRAINT unique_role_name IF NOT EXISTS FOR (r:Role) REQUIRE r.name IS UNIQUE;
CREATE CONSTRAINT unique_route_path IF NOT EXISTS FOR (rt:Route) REQUIRE rt.path IS UNIQUE;
CREATE CONSTRAINT unique_menu_id IF NOT EXISTS FOR (m:MenuNode) REQUIRE m.id IS UNIQUE;
CREATE CONSTRAINT unique_permission_name IF NOT EXISTS FOR (p:Permission) REQUIRE p.name IS UNIQUE;

// 2) Roles del negocio
UNWIND [
  {name: 'ADMIN', level: 1, description: 'Administrador del campus'},
  {name: 'PROFESOR', level: 2, description: 'Docente'},
  {name: 'ENTRENADOR', level: 2, description: 'Entrenador deportivo'},
  {name: 'COORDINADOR', level: 2, description: 'Coordinador de actividades'},
  {name: 'ESTUDIANTE', level: 3, description: 'Alumno regular'}
] AS role
MERGE (r:Role {name: role.name})
SET r.level = role.level, r.description = role.description;

// 2.0.1) Quito BECARIO si ya existía de antes. Ese rol ya no se usa: las becas
// ahora las maneja COORDINADOR. Como el MERGE solo agrega, si no lo borro aquí
// el nodo se queda con sus permisos viejos. DETACH DELETE también le quita sus
// relaciones (INHERITS, CAN_ACCESS, CAN_VIEW_MENU, HAS_ROLE).
MATCH (r:Role {name: 'BECARIO'})
DETACH DELETE r;

// 2.1) Jerarquia: el rol superior hereda hacia el inferior
UNWIND [
  {superior: 'ADMIN', inferior: 'PROFESOR'},
  {superior: 'ADMIN', inferior: 'ENTRENADOR'},
  {superior: 'ADMIN', inferior: 'COORDINADOR'},
  {superior: 'PROFESOR', inferior: 'ESTUDIANTE'},
  {superior: 'ENTRENADOR', inferior: 'ESTUDIANTE'},
  {superior: 'COORDINADOR', inferior: 'ESTUDIANTE'}
] AS link
MATCH (superior:Role {name: link.superior})
MATCH (inferior:Role {name: link.inferior})
MERGE (superior)-[:INHERITS]->(inferior);

// 2.2) Permisos que el ADMIN le da a cada COORDINADOR
UNWIND ['DEPORTES', 'ACADEMICO'] AS nombre
MERGE (:Permission {name: nombre});

// 3) Rutas de la aplicacion
UNWIND [
  {path: 'onboarding', title: 'Onboarding', public: true},
  {path: 'login', title: 'Login', public: true},
  {path: 'register', title: 'Registro', public: true},
  {path: 'tabs', title: 'Pestañas', public: false},
  {path: 'home_home', title: 'Inicio', public: false},
  {path: 'team_section', title: 'Equipos', public: false},
  {path: 'news_section', title: 'Noticias', public: false},
  {path: 'matches_section', title: 'Partidos', public: false},
  {path: 'profile_section', title: 'Perfil', public: false},
  {path: 'api_request', title: 'API', public: false},
  {path: 'team_detail/{name}', title: 'Detalle equipo', public: false},
  {path: 'match_detail/{id}', title: 'Detalle partido', public: false},
  {path: 'news_detail/{id}', title: 'Detalle noticia', public: false},
  {path: 'event_detail/{id}', title: 'Detalle evento', public: false},
  {path: 'registration_screen/{eventId}', title: 'Registro evento', public: false},
  {path: 'qr_screen', title: 'Crear evento / QR', public: false}
] AS route
MERGE (rt:Route {path: route.path})
SET rt.title = route.title, rt.public = route.public;

// 3.1) Accesos directos al rol mas bajo autorizado
UNWIND [
  {role: 'ESTUDIANTE', path: 'home_home'},
  {role: 'ESTUDIANTE', path: 'team_section'},
  {role: 'ESTUDIANTE', path: 'news_section'},
  {role: 'ESTUDIANTE', path: 'matches_section'},
  {role: 'ESTUDIANTE', path: 'profile_section'},
  {role: 'ESTUDIANTE', path: 'api_request'},
  {role: 'ESTUDIANTE', path: 'tabs'},
  {role: 'ESTUDIANTE', path: 'team_detail/{name}'},
  {role: 'ESTUDIANTE', path: 'match_detail/{id}'},
  {role: 'ESTUDIANTE', path: 'news_detail/{id}'},
  {role: 'ESTUDIANTE', path: 'event_detail/{id}'},
  {role: 'ESTUDIANTE', path: 'registration_screen/{eventId}'},
  {role: 'ENTRENADOR', path: 'qr_screen'},
  {role: 'PROFESOR', path: 'qr_screen'},
  {role: 'COORDINADOR', path: 'qr_screen'}
] AS access
MATCH (r:Role {name: access.role})
MATCH (rt:Route {path: access.path})
MERGE (r)-[:CAN_ACCESS]->(rt);

// 3.2) Mutaciones de GraphQL como rutas protegidas
// Uso el prefijo 'gql:' para no mezclarlas con las pantallas de la app.
// El Gateway revisa estas rutas antes de mandar la mutacion al subgrafo,
// asi que si no hay camino HAS_ROLE -> INHERITS*0.. -> CAN_ACCESS, se bloquea
// con 403 y nunca se escribe nada en MongoDB.
UNWIND [
  {path: 'gql:login', title: 'Iniciar sesión', public: true},
  {path: 'gql:registrarUsuario', title: 'Registrar usuario', public: true},
  {path: 'gql:logout', title: 'Cerrar sesión', public: true},
  {path: 'gql:crearRol', title: 'Crear rol', public: false},
  {path: 'gql:cambiarRolUsuario', title: 'Cambiar rol de usuario', public: false},
  {path: 'gql:cambiarPermisosCoordinador', title: 'Cambiar permisos de coordinador', public: false},
  {path: 'gql:registrarEquipo', title: 'Registrar equipo', public: false},
  {path: 'gql:actualizarEquipo', title: 'Actualizar equipo', public: false},
  {path: 'gql:eliminarEquipo', title: 'Eliminar equipo', public: false},
  {path: 'gql:asignarEntrenador', title: 'Asignar entrenador a equipo', public: false},
  {path: 'gql:quitarEntrenador', title: 'Quitar entrenador de equipo', public: false},
  {path: 'gql:actualizarCupo', title: 'Actualizar cupo de equipo', public: false},
  {path: 'gql:inscribirseEnEquipo', title: 'Inscribirse en equipo', public: false},
  {path: 'gql:darseDeBajaDeEquipo', title: 'Darse de baja de equipo', public: false},
  {path: 'gql:inscribirAlumnoEnEquipo', title: 'Inscribir alumno en equipo', public: false},
  {path: 'gql:darDeBajaAlumnoDeEquipo', title: 'Dar de baja alumno de equipo', public: false},
  {path: 'gql:crearTarjetaNoticia', title: 'Crear tarjeta de noticia', public: false},
  {path: 'gql:actualizarTarjetaNoticia', title: 'Actualizar tarjeta de noticia', public: false},
  {path: 'gql:borrarTarjetaNoticia', title: 'Borrar tarjeta de noticia', public: false},
  {path: 'gql:crearEncuentro', title: 'Crear partido de la app', public: false},
  {path: 'gql:actualizarEncuentro', title: 'Actualizar partido de la app', public: false},
  {path: 'gql:finalizarEncuentro', title: 'Finalizar partido de la app', public: false},
  {path: 'gql:corregirMarcadorEncuentro', title: 'Corregir score de partido de la app', public: false},
  {path: 'gql:borrarEncuentro', title: 'Borrar partido de la app', public: false},
  {path: 'gql:registrarPractica', title: 'Registrar práctica', public: false},
  {path: 'gql:asignarBeneficiarioBeca', title: 'Asignar beneficiario de beca', public: false},
  {path: 'gql:crearEspacio', title: 'Crear espacio', public: false},
  {path: 'gql:activarEspacio', title: 'Activar espacio', public: false},
  {path: 'gql:desactivarEspacio', title: 'Desactivar espacio', public: false},
  {path: 'gql:crearCarrera', title: 'Crear carrera', public: false},
  {path: 'gql:actualizarFichaJugador', title: 'Actualizar ficha deportiva', public: false},
  {path: 'gql:cambiarFavoritoDeportivo', title: 'Cambiar favorito deportivo', public: false},
  {path: 'gql:registrarAsistenciaPractica', title: 'Registrar asistencia deportiva', public: false},
  {path: 'gql:actualizarCarrera', title: 'Editar carrera', public: false},
  {path: 'gql:actualizarMateria', title: 'Editar materia', public: false},
  {path: 'gql:asignarCarrera', title: 'Asignar carrera a un alumno', public: false},
  {path: 'gql:crearMateria', title: 'Crear materia', public: false},
  {path: 'gql:crearPlanAcademico', title: 'Crear plan académico', public: false},
  {path: 'gql:actualizarPlanAcademico', title: 'Actualizar plan académico', public: false},
  {path: 'gql:eliminarPlanAcademico', title: 'Eliminar plan académico', public: false},
  {path: 'gql:agregarMateriaAPlan', title: 'Agregar materia a un plan', public: false},
  {path: 'gql:actualizarMateriaDePlan', title: 'Actualizar materia de un plan', public: false},
  {path: 'gql:quitarMateriaDePlan', title: 'Quitar materia de un plan', public: false},
  {path: 'gql:actualizarLimiteMaterias', title: 'Cambiar el límite de materias', public: false},
  {path: 'gql:crearPeriodo', title: 'Crear periodo', public: false},
  {path: 'gql:actualizarPeriodo', title: 'Actualizar periodo', public: false},
  {path: 'gql:eliminarPeriodo', title: 'Eliminar periodo', public: false},
  {path: 'gql:crearAsignacionMateria', title: 'Asignar materia', public: false},
  {path: 'gql:cambiarProfesorAsignacion', title: 'Cambiar profesor de asignación', public: false},
  {path: 'gql:crearSesionHorario', title: 'Crear sesión de horario', public: false},
  {path: 'gql:actualizarSesionHorario', title: 'Actualizar sesión de horario', public: false},
  {path: 'gql:eliminarSesionHorario', title: 'Eliminar sesión de horario', public: false},
  {path: 'gql:registrarCalificacion', title: 'Registrar calificación', public: false},
  {path: 'gql:registrarFalta', title: 'Registrar falta', public: false},
  {path: 'gql:registrarAsistenciaClase', title: 'Registrar asistencia de clase', public: false},
  {path: 'gql:registrarExamen', title: 'Registrar examen', public: false},
  {path: 'gql:inscribirAlumno', title: 'Inscribir alumno', public: false},
  {path: 'gql:guardarPerfilAcademico', title: 'Guardar perfil académico', public: false},
  {path: 'gql:registrarHorasComplementarias', title: 'Registrar horas complementarias', public: false},
  {path: 'gql:registrarHorasBecarias', title: 'Registrar horas becarias', public: false}
] AS op
MERGE (rt:Route {path: op.path})
SET rt.title = op.title, rt.public = op.public, rt.tipo = 'graphql';

// 3.3) Permiso al rol mas bajo; los de arriba lo heredan solos
UNWIND [
  {role: 'ADMIN', path: 'gql:crearRol'},
  {role: 'ADMIN', path: 'gql:cambiarRolUsuario'},
  {role: 'ADMIN', path: 'gql:cambiarPermisosCoordinador'},
  {role: 'ADMIN', path: 'gql:crearEspacio'},
  {role: 'ADMIN', path: 'gql:activarEspacio'},
  {role: 'ADMIN', path: 'gql:desactivarEspacio'},
  {role: 'ADMIN', path: 'gql:crearAsignacionMateria'},
  {role: 'ADMIN', path: 'gql:cambiarProfesorAsignacion'},
  {role: 'ENTRENADOR', path: 'gql:actualizarFichaJugador'},
  {role: 'ESTUDIANTE', path: 'gql:cambiarFavoritoDeportivo'},
  {role: 'ENTRENADOR', path: 'gql:registrarAsistenciaPractica'},
  {role: 'ADMIN', path: 'gql:actualizarCarrera'},
  {role: 'ADMIN', path: 'gql:actualizarMateria'},
  {role: 'ADMIN', path: 'gql:crearSesionHorario'},
  {role: 'ADMIN', path: 'gql:actualizarSesionHorario'},
  {role: 'ADMIN', path: 'gql:eliminarSesionHorario'},
  {role: 'ENTRENADOR', path: 'gql:actualizarCupo'},
  {role: 'ESTUDIANTE', path: 'gql:inscribirseEnEquipo'},
  {role: 'ESTUDIANTE', path: 'gql:darseDeBajaDeEquipo'},
  {role: 'ENTRENADOR', path: 'gql:registrarPractica'},
  {role: 'COORDINADOR', path: 'gql:asignarBeneficiarioBeca'},
  {role: 'PROFESOR', path: 'gql:registrarCalificacion'},
  {role: 'PROFESOR', path: 'gql:registrarFalta'},
  {role: 'PROFESOR', path: 'gql:registrarAsistenciaClase'},
  {role: 'PROFESOR', path: 'gql:registrarExamen'},
  {role: 'ESTUDIANTE', path: 'gql:inscribirAlumno'},
  {role: 'ADMIN', path: 'gql:guardarPerfilAcademico'},
  {role: 'ESTUDIANTE', path: 'gql:registrarHorasComplementarias'},
  // Antes era de BECARIO; ahora las becas son de COORDINADOR (igual que en neo4j-routes.js).
  {role: 'COORDINADOR', path: 'gql:registrarHorasBecarias'}
] AS access
MATCH (r:Role {name: access.role})
MATCH (rt:Route {path: access.path})
MERGE (r)-[:CAN_ACCESS]->(rt);

// 3.4) Borro el permiso viejo del ENTRENADOR para crear equipos, porque el MERGE de arriba solo agrega y no quita.
MATCH (:Role {name: 'ENTRENADOR'})-[acceso:CAN_ACCESS]->(:Route {path: 'gql:registrarEquipo'})
DELETE acceso;

// 3.5) Lo mismo con el perfil académico, que ahora solo lo guarda ADMIN.
MATCH (:Role {name: 'ESTUDIANTE'})-[acceso:CAN_ACCESS]->(:Route {path: 'gql:guardarPerfilAcademico'})
DELETE acceso;

// 3.6) Lo que puede hacer un COORDINADOR con cada permiso. El ADMIN puede todo, y al rol
// COORDINADOR se lo quito porque antes lo tenia sin necesitar permiso.
UNWIND [
  {permiso: 'DEPORTES', path: 'gql:registrarEquipo'},
  {permiso: 'DEPORTES', path: 'gql:actualizarEquipo'},
  {permiso: 'DEPORTES', path: 'gql:eliminarEquipo'},
  {permiso: 'DEPORTES', path: 'gql:asignarEntrenador'},
  {permiso: 'DEPORTES', path: 'gql:quitarEntrenador'},
  {permiso: 'DEPORTES', path: 'gql:actualizarCupo'},
  // Igual que en neo4j-routes.js: inscribir y dar de baja a otro alumno es del permiso DEPORTES.
  {permiso: 'DEPORTES', path: 'gql:inscribirAlumnoEnEquipo'},
  {permiso: 'DEPORTES', path: 'gql:darDeBajaAlumnoDeEquipo'},
  {permiso: 'DEPORTES', path: 'gql:crearEncuentro'},
  {permiso: 'DEPORTES', path: 'gql:actualizarEncuentro'},
  {permiso: 'DEPORTES', path: 'gql:finalizarEncuentro'},
  {permiso: 'DEPORTES', path: 'gql:corregirMarcadorEncuentro'},
  {permiso: 'DEPORTES', path: 'gql:borrarEncuentro'},
  {permiso: 'ACADEMICO', path: 'gql:crearCarrera'},
  {permiso: 'ACADEMICO', path: 'gql:asignarCarrera'},
  {permiso: 'ACADEMICO', path: 'gql:crearMateria'},
  {permiso: 'ACADEMICO', path: 'gql:crearPeriodo'},
  {permiso: 'ACADEMICO', path: 'gql:actualizarPeriodo'},
  {permiso: 'ACADEMICO', path: 'gql:eliminarPeriodo'},
  {permiso: 'ACADEMICO', path: 'gql:crearPlanAcademico'},
  {permiso: 'ACADEMICO', path: 'gql:actualizarPlanAcademico'},
  {permiso: 'ACADEMICO', path: 'gql:eliminarPlanAcademico'},
  {permiso: 'ACADEMICO', path: 'gql:agregarMateriaAPlan'},
  {permiso: 'ACADEMICO', path: 'gql:actualizarMateriaDePlan'},
  {permiso: 'ACADEMICO', path: 'gql:quitarMateriaDePlan'},
  {permiso: 'ACADEMICO', path: 'gql:actualizarLimiteMaterias'},
  {permiso: 'ACADEMICO', path: 'gql:crearTarjetaNoticia'},
  {permiso: 'ACADEMICO', path: 'gql:actualizarTarjetaNoticia'},
  {permiso: 'ACADEMICO', path: 'gql:borrarTarjetaNoticia'}
] AS acceso
MATCH (p:Permission {name: acceso.permiso})
MATCH (rt:Route {path: acceso.path})
MATCH (admin:Role {name: 'ADMIN'})
MERGE (p)-[:CAN_ACCESS]->(rt)
MERGE (admin)-[:CAN_ACCESS]->(rt)
WITH rt
MATCH (:Role {name: 'COORDINADOR'})-[viejo:CAN_ACCESS]->(rt)
DELETE viejo;

// 4) Nodos de menu (se limpian para no arrastrar nodos viejos como 'root')
MATCH (m:MenuNode) DETACH DELETE m;

UNWIND [
  {id: 'home', title: 'Inicio', order: 1},
  {id: 'teams', title: 'Equipos', order: 2},
  {id: 'news', title: 'Noticias', order: 3},
  {id: 'matches', title: 'Partidos', order: 4},
  {id: 'management', title: 'Gestión', order: 5},
  {id: 'profile', title: 'Perfil', order: 6},
  {id: 'qr', title: 'Crear evento / QR', order: 1}
] AS menu
MERGE (m:MenuNode {id: menu.id})
SET m.title = menu.title, m.order = menu.order;

// 4.1) Jerarquia del menu: management es padre de qr
MATCH (p:MenuNode {id: 'management'})
MATCH (c:MenuNode {id: 'qr'})
MERGE (p)-[:HAS_CHILD]->(c);

// 4.2) Navegacion del menu hacia las rutas (management es solo contenedor)
UNWIND [
  {menu: 'home', path: 'home_home'},
  {menu: 'teams', path: 'team_section'},
  {menu: 'news', path: 'news_section'},
  {menu: 'matches', path: 'matches_section'},
  {menu: 'profile', path: 'profile_section'},
  {menu: 'qr', path: 'qr_screen'}
] AS nav
MATCH (m:MenuNode {id: nav.menu})
MATCH (rt:Route {path: nav.path})
MERGE (m)-[:NAVIGATES_TO]->(rt);

// 4.3) Visibilidad del menu por rol
UNWIND [
  {role: 'ESTUDIANTE', menu: 'home'},
  {role: 'ESTUDIANTE', menu: 'teams'},
  {role: 'ESTUDIANTE', menu: 'news'},
  {role: 'ESTUDIANTE', menu: 'matches'},
  {role: 'ESTUDIANTE', menu: 'profile'},
  {role: 'PROFESOR', menu: 'management'},
  {role: 'PROFESOR', menu: 'qr'},
  {role: 'ENTRENADOR', menu: 'management'},
  {role: 'ENTRENADOR', menu: 'qr'},
  {role: 'COORDINADOR', menu: 'management'},
  {role: 'COORDINADOR', menu: 'qr'}
] AS view
MATCH (r:Role {name: view.role})
MATCH (m:MenuNode {id: view.menu})
MERGE (r)-[:CAN_VIEW_MENU]->(m);

// 5) Usuarios de demostracion para probar el RBAC sin MongoDB
MATCH (u:User) WHERE u.demo = true
MATCH (u)-[old:HAS_ROLE]->(:Role)
DELETE old;

// El usuario demo del rol que quité ya no sirve para nada, así que lo borro.
MATCH (u:User {id: 'demo-becario', demo: true})
DETACH DELETE u;

UNWIND [
  {id: 'demo-admin', role: 'ADMIN'},
  {id: 'demo-profesor', role: 'PROFESOR'},
  {id: 'demo-entrenador', role: 'ENTRENADOR'},
  {id: 'demo-coordinador', role: 'COORDINADOR'},
  {id: 'demo-estudiante', role: 'ESTUDIANTE'}
] AS demo
MERGE (u:User {id: demo.id})
SET u.role = demo.role, u.demo = true
WITH u, demo
MATCH (r:Role {name: demo.role})
MERGE (u)-[:HAS_ROLE]->(r);

// Usuario real (opcional):
// UNWIND [
//   {id: 'ID_MONGO_1', role: 'PROFESOR'},
//   {id: 'ID_MONGO_2', role: 'ESTUDIANTE'}
// ] AS real
// MERGE (u:User {id: real.id})
// WITH u, real
// MATCH (r:Role {name: real.role})
// MERGE (u)-[:HAS_ROLE]->(r);

// Limpieza de usuarios demo (opcional):
// MATCH (u:User {demo: true}) DETACH DELETE u;
