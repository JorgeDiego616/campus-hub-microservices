# Auditoría de compatibilidad: frontend Campus Hub y backend

> **Nota del 9 de diciembre de 2026:** después de esta revisión se quitó el rol `BECARIO` (las becas pasan a `COORDINADOR`) y la matrícula quedó de 4 a 6 dígitos en todos los servicios. Lo que falta en Android, Azure y el web está en `PENDIENTES_ANDROID_WEB_AZURE.md`. Lo de abajo se deja como estaba en su fecha.

Fecha de revisión: 8 de diciembre de 2026. Alcance: lectura estática del repositorio
`campus-hub-microservices` y del contexto funcional del frontend
`C:\Users\rodri\Desktop\Campus_Web\frontend-web\PROJECT_CONTEXT.md`. No se modificó
código, configuración, datos ni dependencias.

## Resumen ejecutivo

El backend sí implementa la base de identidad, los seis roles, RBAC, catálogo y
operación académica parcial, equipos/prácticas/inscripciones deportivas, eventos con
QR, espacios y consulta de auditoría. Por tanto, una integración inicial puede conectar
autenticación, equipos, inscripciones a equipos, eventos, catálogo académico, horario,
calificaciones, faltas, horas becarias, espacios y auditoría.

Las brechas principales frente a la interfaz son: no hay entidades ni operaciones de
asistencia por sesión académica, no hay jugadores/plantilla ni asistencia deportiva,
no hay consulta de historial o total de horas becarias, y no existen módulos de
noticias, tienda, pedidos, inventario, pagos o configuración de módulos. Los eventos
se pueden crear y consultar, pero el esquema no ofrece mutaciones generales de edición,
cancelación ni cambio de estado de inscripción/check-in.

`COORDINADOR` existe realmente: se siembra en Mongo y Neo4j, hereda de `ESTUDIANTE`,
administra equipos y carreras, y puede gestionar eventos. `BECARIO` también existe,
pero su semántica real es **coordinador de becas**, no alumno beneficiario: puede
registrar horas becarias de cualquier estudiante; el backend no ofrece la lectura de
beneficiarios, historial ni totales que necesita su pantalla.

## Arquitectura comprobada

| Componente | Responsabilidad comprobada | Persistencia / integración |
| --- | --- | --- |
| `gateway` | Compone cinco subgrafos, valida JWT y sesión Redis; aplica RBAC de mutaciones antes de enviarlas. Incluye adaptadores REST para eventos y equipos. | Redis, Neo4j, RabbitMQ; GraphQL federado. |
| `seguridad-service` | Usuarios, roles, registro, login/logout, sesión JWT y menú/RBAC. | MongoDB, Redis y Neo4j. |
| `academico-service` | Carreras, materias, periodos, perfiles, asignaciones, inscripciones académicas, calificaciones, faltas, exámenes, horas y horario semanal. | MongoDB, Redis para horario, RabbitMQ. |
| `deportes-service` | Equipos, cupo, entrenador, prácticas, inscripción a equipo, eventos, registros de asistentes y QR. | MongoDB, clientes internos a Seguridad y Académico, RabbitMQ. |
| `mapa-service` | Espacios físicos y coordenadas. | MongoDB, Redis, RabbitMQ. |
| `auditoria-service` | Consume eventos y permite consultar logs. | RabbitMQ y ScyllaDB. |

## Matriz de compatibilidad

Estado: **existente** = esquema y resolver/caso de uso comprobados; **pendiente** =
no se encontró contrato que lo cubra; **por verificar** = existe una dependencia de
datos/operación fuera del contrato observable o una discrepancia de siembra que debe
probarse en un ambiente integrado.

| Funcionalidad del frontend | Entidad relacionada | Microservicio responsable | Operación disponible | Estado | Cambios necesarios | Permisos requeridos |
| --- | --- | --- | --- | --- | --- | --- |
| Registro, inicio/cierre de sesión y perfil | `Usuario`, `Rol`, sesión | Seguridad | `registrarUsuario`, `login`, `logout`, `verUsuario` | existente | Sustituir selector/demo por `AuthPayload.token`; guardar/renovar sesión y manejar 401. | Registro público crea solo `ESTUDIANTE`; otro rol y cambios de rol: `ADMIN`; perfil propio o `ADMIN`. |
| Usuarios, roles y permisos | `Usuario`, `Rol`, `Route`, `MenuNode` | Seguridad + gateway | `allUsuarios`, `roles`, `crearRol`, `cambiarRolUsuario`, `menuUsuario`, `validarAccesoRuta` | existente | Integrar administración solo con operaciones expuestas; no hay CRUD de usuario ni editor de permisos/rutas. | Listar/cambiar usuario y crear rol: `ADMIN`; menú/ruta: sesión. |
| Carrera y perfil del estudiante | `Carrera`, `PerfilAcademico` | Académico | `carreras`, `catalogoCarreras`, `perfilAcademico`, `guardarPerfilAcademico`, `crearCarrera` | existente | La creación/edición de perfil del propio estudiante no existe: el frontend debe pedirla a `ADMIN` o ampliar backend. | Leer perfil: propio o `ADMIN`; guardar perfil: `ADMIN`; crear carrera: `ADMIN` o `COORDINADOR`. |
| Materias, grupos y horario de estudiante | `Materia`, `AsignacionMateria`, `SesionHorario`, `Inscripcion` | Académico | `materias`, `asignaciones`, `miHorario`, `horarioAlumno` | existente | Unir vistas por IDs de Mongo, no por IDs demo. No hay query directa "grupo con alumnos". | Estudiante ve sus asignaciones/horario; profesor ve las propias; `ADMIN` ve todo horario. |
| Alta de materias, periodos, grupos y sesiones | `Materia`, `Periodo`, `AsignacionMateria`, `SesionHorario` | Académico | `crearMateria`, `crearPeriodo`, `crearAsignacionMateria`, `crear/actualizar/eliminarSesionHorario` | existente | Construir UI administrativa con los IDs requeridos. | `ADMIN`. |
| Inscripción de estudiante a materia | `Inscripcion` académica | Académico | `inscribirAlumno`, `inscripciones(alumnoId)` | existente | El alumno solo puede inscribirse a sí mismo; no hay alta administrativa para terceros salvo `ADMIN`. | Propio `ESTUDIANTE` o `ADMIN`; profesor solo consulta inscripciones de sus asignaciones. |
| Calificaciones por grupo | `Calificacion` -> `Inscripcion` -> `AsignacionMateria` | Académico | `calificaciones`, `registrarCalificacion` | existente | Resolver primero la inscripción de cada alumno; no hay actualización/eliminación ni calificación agregada por materia/grupo. | Profesor dueño de la asignación o `ADMIN`; estudiante solo las propias. |
| Asistencia académica por fecha/sesión | `Falta` -> `Inscripcion`; `SesionHorario` semanal | Académico | `faltas`, `registrarFalta` | pendiente | Crear entidad `Asistencia` con `sesionId`, `alumnoId/inscripcionId`, fecha y estado; queries, mutaciones y reglas. `Falta` no identifica una sesión. | Debería ser profesor dueño / `ADMIN`; estudiante solo la propia. |
| Exámenes | `Examen` -> `AsignacionMateria`, `Periodo`, `Espacio` | Académico | `examenes`, `registrarExamen` | existente | El frontend debe obtener/seleccionar `ubicacionId`; no se verifica contra Mapa en este servicio. | Profesor dueño o `ADMIN`; estudiante inscrito puede consultar. |
| Horas becarias y beneficiarios | `HorasBecarias` -> estudiante, periodo | Académico | `registrarHorasBecarias` | pendiente | Añadir queries de horas por alumno/periodo e historial/totales; definir entidad/estado de beneficiario de beca. Hoy solo se persiste el registro de horas. | Registrar: `BECARIO` o `ADMIN`; lectura requerida por UI aún no existe. |
| Horas complementarias propias | `HorasComplementarias` | Académico | `registrarHorasComplementarias` | existente | Falta query de historial/total si la interfaz lo muestra. | Estudiante propio o `ADMIN`. |
| Equipos y detalle público | `Equipo` | Deportes | `allEquipos`, `verEquipo`; REST `GET /teams` y `/teams/{id}` | existente | Reemplazar datos demo; la lectura requiere sesión, por lo que no es realmente pública sin login. | Cualquier autenticado. |
| Administración de equipos/cupo/entrenador | `Equipo`, usuario `ENTRENADOR` | Deportes + Seguridad | `registrar/actualizar/eliminarEquipo`, `actualizarCupo`, `asignar/quitarEntrenador`, `entrenadores` | existente | La UI puede usar GraphQL o REST disponible; no hay imagen alojada, solo `fotoUrl`. | Equipos/asignación: `COORDINADOR` o `ADMIN`; cupo además entrenador solo de sus equipos. |
| Plantilla, fichas de jugadores y asistencia deportiva | Inscripción a equipo; jugador | Deportes | `inscritosDeEquipo` | pendiente | La inscripción almacena datos de alumno, no entidad `Jugador`, posición, ficha ni asistencia por práctica. Crear modelos y operaciones si se requieren. | Lista: `ADMIN`, `COORDINADOR` o entrenador asignado; nuevas operaciones por definir. |
| Prácticas | `Practica` embebida en `Equipo`, referencia `ubicacionId` | Deportes | `registrarPractica`; prácticas se devuelven en `Equipo` | existente | No hay actualizar/eliminar práctica ni control de que `ubicacionId` exista en Mapa; añadir si la UI lo necesita. | `ENTRENADOR` o `ADMIN` en el resolver actual; no se aprecia restricción de equipo asignado para registrar. |
| Inscripción/baja de estudiante en equipo | `InscripcionEquipo` -> `usuarioId`, `equipoId` | Deportes | `inscribirseEnEquipo`, `darseDeBajaDeEquipo`; REST de enrollments | existente | Se valida matrícula contra Seguridad y carrera por nombre contra Académico. El frontend debe mantener esos formatos, no IDs demo. | Inscripción: solo rol directo `ESTUDIANTE`; baja: autenticado, solo propia. |
| Eventos, agenda y capacidad | `Evento` | Deportes | `eventos`, `evento`, `capacidadDeEvento`, `crearEvento`; REST `GET/POST /events` | existente | No hay actualizar/cancelar/eliminar evento como mutaciones explícitas. La actualización limitada ocurre al pedir QR estático del creador. | Lectura: sesión; crear: `ENTRENADOR`, `PROFESOR`, `COORDINADOR`, `BECARIO` o `ADMIN` heredado. |
| Inscripciones/asistentes de eventos | `RegistroEvento` -> `Evento`; opcional `usuarioId` | Deportes | `registrarAsistente`, `registrosDeEvento`; REST `POST /registrations` | existente | No hay asociación obligatoria a estudiante: `registrarAsistente` usa nombre/email y `usuarioId` queda nulo. Tampoco hay cancelación/cambio de estado/check-in expuesto. | Registro: autenticado; lista: creador del evento o `ADMIN`. |
| Credencial y QR | `TicketQR`, `RegistroEvento` | Deportes | `crearQR` | existente | La credencial del frontend debe abandonar QR visual y conservar `ticketId`/token. Falta operación de validación/check-in para una puerta. | Estudiante puede crear su pase; gestionar evento/crear para otro exige gestor. |
| Espacios universitarios/mapa | `Espacio` | Mapa | `espacio`, `espacios`, `crear/activar/desactivarEspacio` | existente | No existe integración de referencia entre `ubicacionId` y Mapa comprobada; el cliente debe usar IDs de Espacio reales. | Lectura autenticada; gestión `ADMIN`. |
| Auditoría | `LogTransmision` | Auditoría | `buscarLogsAuditoria(limite, tipoEvento, fecha)` | existente | La interfaz solo podrá filtrar por tipo/día y límite; el resultado no expone actor/IP como campos GraphQL. | `ADMIN`. |
| Noticias | Noticia | — | Ninguna encontrada | pendiente | Crear servicio/entidad, consulta, filtros y administración. | Por definir. |
| Tienda, catálogo, pedidos, inventario y pagos | Producto, pedido, inventario, pago | — | Ninguna encontrada | pendiente | Diseñar módulo y contratos; no conectar la demo a operaciones inexistentes. | Por definir. |

## Relaciones e identificadores

### Académico

La cadena comprobada para calificación/falta es `Usuario(estudiante) -> Inscripcion
(alumnoId, asignacionMateriaId) -> AsignacionMateria(materiaId, profesorId,
periodoId, grupo) -> Materia`; tanto `Calificacion` como `Falta` apuntan solo a
`inscripcionId`. `SesionHorario` apunta a `asignacionMateriaId` y representa un bloque
semanal, no una sesión fechada impartida. Por eso no puede expresar la relación de la
UI `asistencia -> sesión fechada -> estudiante -> grupo -> materia`.

Las colecciones académicas usan `ObjectId` de Mongo como `ID` GraphQL. `usuarioId`,
`alumnoId` y `profesorId` se guardan como ObjectId, por lo que deben coincidir con el
ID Mongo emitido por Seguridad. No hay foreign key de Mongo entre bases: esta
compatibilidad se deduce de las validaciones y debe probarse con datos reales.

### Deportes y eventos

`Equipo.id` es un ObjectId de Mongo; la inscripción deportiva persiste `equipoId` y
`usuarioId` como cadenas. Es única por `(equipoId, usuarioId)`. La práctica contiene
`ubicacionId` ObjectId, pero no se encontró llamada al servicio Mapa que confirme que
el espacio exista. Los eventos usan un `eventoId` suministrado por cliente (se expone
como `Evento.id`), deliberadamente distinto del `_id` Mongo; los registros se unen por
esa cadena y pueden llevar `usuarioId` nulo. No se debe asumir que un ID de evento sea
intercambiable con un ID Mongo académico/deportivo.

### Roles y permisos

Los seis roles se siembran en `seguridad-service`: `ADMIN`, `PROFESOR`,
`ENTRENADOR`, `COORDINADOR`, `BECARIO`, `ESTUDIANTE`. Neo4j define que `ADMIN`
hereda de los cuatro roles de gestión y estos de `ESTUDIANTE`. Las mutaciones pasan
primero por el gateway y luego por la comprobación específica del subgrafo. `BECARIO`
es inequívocamente el gestor de becas en el código de Académico y en la semilla RBAC.

## Auditoría y limitaciones

- Se verificaron archivos estáticos; no se levantaron servicios, no se consultaron
  MongoDB/Redis/Neo4j/ScyllaDB ni se ejecutaron operaciones end-to-end.
- Las queries no reciben la misma autorización central de Neo4j que las mutaciones;
  la evidencia de permisos de lectura procede de los resolvers de cada servicio.
- `init-rbac.cql` no está alineado con las semillas JavaScript actuales: omite las
  rutas GraphQL de eventos/QR y parte de la jerarquía actual. El arranque de
  `seguridad-service` sí siembra esas rutas y permisos; una instalación que solo
  ejecute el CQL requiere verificación/corrección antes de integrar eventos.
- No se inspeccionó una base con datos reales, así que la existencia de registros,
  migraciones previas y la compatibilidad de valores concretos quedan por verificar.
- La auditoría es funcional, no una evaluación de seguridad exhaustiva.

## Evidencia principal

- Esquemas GraphQL: `Proyecto/services/*/src/schema.graphql`.
- Resolución académica y modelos: `academico-service/src/application/academic-use-cases.js`,
  `src/infrastructure/mongoose-models.js` y `src/infrastructure/mongoose-repositories.js`.
- Deportes/eventos: `deportes-service/src/index.js`, `src/application/*-use-cases.js` y
  `src/infrastructure/mongoose-models.js`.
- Identidad/RBAC: `gateway/src/authentication.js`, `gateway/src/rbac-neo4j.js`,
  `seguridad-service/src/infrastructure/neo4j-*.js` y `src/domain/authorization.js`.
- Auditoría: `auditoria-service/src/index.js` y `src/worker-auditoria.js`.
