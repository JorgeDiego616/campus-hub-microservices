# Campus Hub: mapa real de integración

> **Nota del 9 de diciembre de 2026:** después de esta revisión se quitó el rol `BECARIO` (las becas pasan a `COORDINADOR`) y la matrícula quedó de 4 a 6 dígitos en todos los servicios. Lo que falta en Android, Azure y el web está en `PENDIENTES_ANDROID_WEB_AZURE.md`. Lo de abajo se deja como estaba en su fecha.

## Continuación Deportes y Eventos — 8 de diciembre de 2026

Deportes ya cuenta con fichas de jugador (posición), favoritos por estudiante,
asistencia única por práctica/jugador y consultas de equipos propios. Eventos
ahora expone edición y cancelación para el creador o ADMIN, estado explícito
`ACTIVO`/`CANCELADO`, registros propios de pases dinámicos y cancelación propia
que libera el cupo. Un evento cancelado bloquea nuevas inscripciones y el
check-in. Las mutations nuevas están registradas en el catálogo RBAC que usa
el gateway; no se modificó ni ejecutó el script histórico `init-rbac.cql`.

Siguen pendientes torneos, participaciones, partidos y resultados, además de
pruebas de composición/Federation y MongoDB/Neo4j reales. La prueba local no
se pudo ejecutar en este checkout porque faltan dependencias declaradas de
Node; la comprobación sintáctica de los archivos modificados sí pasó.

## Avance académico posterior — implementación parcial

Se añadieron `inscripcionesDeAsignacion`, `sesionesDeAsignacion`, `asistenciasDeInscripcion` y `registrarAsistenciaClase`. Una sesión se identifica por asignación y fecha civil; la asistencia se vincula a sesión e inscripción y usa estados PRESENTE, AUSENTE, RETARDO o JUSTIFICADA. Hay índices únicos para sesión por asignación/fecha y asistencia por sesión/inscripción. El docente debe ser responsable de la asignación; el estudiante consulta solo sus asistencias. Se incorporó la mutation al seed RBAC JavaScript. Este contrato aún necesita pruebas con MongoDB, Federation y Neo4j reales; el script CQL histórico no se actualizó ni ejecutó y debe revisarse para el despliegue.

El frontend muestra inscripciones, historial de calificaciones y horario propios, y una vista docente con grupos, IDs de alumnos, calificaciones y asistencia. Las operaciones se han probado con repositorios simulados, no contra servicios reales. Faltan nombres de alumnos autorizados para el profesor, administración académica real en UI y pruebas completas de integración; el módulo no debe considerarse terminado.

Revisión estática del 8 de diciembre de 2026. Backend `main`; frontend `feature/backend-integration`. Este documento no acredita ejecución de servicios ni datos de producción. Se conservarán gateway, Apollo Federation, cinco servicios, worker, bases, contratos existentes y experiencia web; no se realizaron cambios de código ni de infraestructura.

**Estados:** COMPATIBLE = contrato existente cubre la acción indicada; COMPATIBLE CON ADAPTADOR = existe correspondencia pero requiere transformación/composición; REQUIERE AMPLIACIÓN = cobertura parcial; NO EXISTE = no se encontró contrato en los servicios revisados; PENDIENTE DE PRUEBA = correspondencia o funcionamiento real aún no comprobados. Los primeros cuatro describen cobertura estática; todos requieren prueba integrada antes de afirmar conexión funcional.

## 1. Arquitectura real verificada

`Proyecto/gateway/src/index.js` compone los subgrafos con Apollo Gateway/Federation; autentica JWT contra sesión Redis, consulta RBAC de mutations en Neo4j y reenvía identidad. El gateway ofrece además adaptadores REST que ejecutan operaciones GraphQL; la matriz usa nombres GraphQL realmente declarados. Los subgrafos verifican actor y reglas propias; queries no pasan por el plugin central de mutations.

Seguridad usa MongoDB para usuario, Redis para sesión y Neo4j para grafo de roles/permisos. Académico usa MongoDB y caché Redis y consulta Seguridad; Deportes usa MongoDB y consulta Seguridad y Académico; Mapa usa MongoDB y caché Redis. Productores publican eventos RabbitMQ; el worker de Auditoría consume y guarda en ScyllaDB mediante Cassandra driver. `Docker/docker-compose.yml` define infraestructura local; no demuestra un despliegue operativo. El plan conserva las cinco tecnologías y no asume que Scylla local acredite Astra DB.

Frontend: `App.jsx` controla pantalla y sesión demo; `main.jsx` monta `DemoProvider`. `DemoContext.jsx` comparte en memoria usuarios, estudiantes, grupos, notas, asistencias, horas, eventos, equipos, torneos, resultados, favoritos, noticias y pedidos. `authDemo.js` contiene permisos de presentación; `academicDemo.js`, `sportsDemo.js`, `sportsAdmin.js`, `editorialDemo.js`, `shopDemo.js` y `publicContent.js` alimentan los flujos. `services/integration.js`, `session.js`, `authRepository.js`, `transport.js` y adaptadores preparan login real; no están conectados a las pantallas. El selector de modo por sí solo no convierte la UI en real.

## 2. Inventario funcional del frontend

| Superficie | Componentes y fuente | Lecturas y escrituras actuales |
| --- | --- | --- |
| Inicio, noticias, eventos y oportunidades | `MainContent.jsx`, `PublicPages.jsx`, `Opportunities.jsx`, `DemoContext.jsx` | Noticias publicadas, eventos, partidos/resultados y filtros; inscripción demo a eventos. |
| Deportes público y favoritos | `Sports.jsx`, `SportsAdmin.jsx`, `PublicPages.jsx`, `sportsDemo.js`, `sportsAdmin.js`, contexto | Equipos, torneos, encuentros y resultados; favoritos por estudiante. |
| Tienda y pedidos | `Shop.jsx`, `Orders.jsx`, `shopDemo.js`, contexto | Catálogo, variantes, cantidades, pedidos propios y gestión de estados demo. |
| Identidad/perfil y seis paneles | `Login.jsx`, `Register.jsx`, `App.jsx`, `AuthenticatedArea.jsx`, `RoleWorkspace.jsx`, `authDemo.js`, `usersDemo.js` | Selección de identidad, perfil y navegación demo; permisos de presentación. |
| Estudiante y becas | `SharedStudent.jsx`, `academicDemo.js`, contexto | Materias, horario, calificaciones, asistencia, eventos, horas, equipos; responsable confirma asistencia y valida horas demo. |
| Profesor | `AcademicOverview.jsx`, `RoleOperations.jsx`, `academicDemo.js` | Grupos, alumnos, calificaciones y asistencia por sesión, horarios y propuestas editoriales. |
| Entrenador y coordinador | `RoleOperations.jsx`, `Sports.jsx`, `SportsAdmin.jsx`, contexto | Plantillas/prácticas, asistencia, eventos, torneos, partidos y reporte/aprobación de resultados. |
| Administrador | `RoleWorkspace.jsx`, `RoleOperations.jsx`, `AcademicAssignments.jsx`, `SportsAdmin.jsx`, `Orders.jsx`, `Editorial.jsx` | Usuarios/roles, asignaciones, equipos, espacios, auditoría, módulos, pedidos y publicaciones; varios paneles son genéricos en memoria. |

## 3. Inventario de operaciones backend

Los nombres siguientes se encontraron en SDL y resolvers, no representan pruebas de funcionamiento desplegado.

- **Seguridad:** queries `verUsuario`, `allUsuarios`, `roles`, `entrenadores`, `profesores`, `estudiante`, `estudiantes`, `coordinadores`, `misPermisos`, `validarAccesoRuta`, `menuUsuario`; mutations `registrarUsuario`, `cambiarRolUsuario`, `cambiarPermisosCoordinador`, `login`, `logout`, `crearRol`.
- **Académico:** queries `carreras`, `catalogoCarreras`, `carrerasDeAlumnos`, `materias`, `periodos`, `planesAcademicos`, `planAcademico`, `horarioDeCarrera`, `limiteMaterias`, `perfilAcademico`, `asignaciones`, `inscripciones`, `calificaciones`, `faltas`, `examenes`, `horarios`, `miHorario`, `horarioAlumno`; mutations `crearCarrera`, `crearMateria`, `crearPlanAcademico`, `actualizarPlanAcademico`, `eliminarPlanAcademico`, `agregarMateriaAPlan`, `actualizarMateriaDePlan`, `quitarMateriaDePlan`, `actualizarLimiteMaterias`, `crearPeriodo`, `actualizarPeriodo`, `eliminarPeriodo`, `asignarCarrera`, `guardarPerfilAcademico`, `crearAsignacionMateria`, `inscribirAlumno`, `registrarCalificacion`, `registrarFalta`, `registrarExamen`, `registrarHorasBecarias`, `registrarHorasComplementarias`, `crearSesionHorario`, `actualizarSesionHorario`, `eliminarSesionHorario`.
- **Deportes:** queries `verEquipo`, `allEquipos`, `inscritosDeEquipo`, `reportePracticasPorDeporte`, `eventos`, `evento`, `capacidadDeEvento`, `registrosDeEvento`; mutations `registrarEquipo`, `actualizarEquipo`, `eliminarEquipo`, `asignarEntrenador`, `quitarEntrenador`, `actualizarCupo`, `inscribirseEnEquipo`, `darseDeBajaDeEquipo`, `registrarPractica`, `crearEvento`, `registrarAsistente`, `crearQR`, `registrarAcceso`.
- **Mapa:** `espacio`, `espacios`, `crearEspacio`, `desactivarEspacio`, `activarEspacio`.
- **Auditoría:** `buscarLogsAuditoria`; escritura interna por worker, no mutation pública.

## 4. Matriz de integración por rol y módulo

| Funcionalidad visible / rol | Frontend y fuente | Operación y entidad real / servicio | Campos coincidentes | Diferencias e información faltante | Permisos reales | Estado y trabajo |
| --- | --- | --- | --- | --- | --- | --- |
| Login/registro/cierre; todos | `Login`, `Register`, `App`; `authRepository`, `session` aún sin conectar | Seguridad: `login`, `registrarUsuario`, `logout`; `Usuario`, `AuthPayload` | email, nombre, apellido, matrícula, token, rol | UI usa identidad demo; rol backend mayúsculo, sesión real por `jti`; no hay refresh en SDL. | Registro público ESTUDIANTE; otro rol requiere ADMIN. | COMPATIBLE CON ADAPTADOR: conectar identidad real, errores y expiración. |
| Perfil; todos | `AuthenticatedArea`, `academicDemo`, contexto | Seguridad `verUsuario`; Académico `perfilAcademico`; `Usuario`, `PerfilAcademico` | id, nombre, email, matrícula, carrera y semestre en combinación | Perfil no es el usuario; `carreraId` requiere catálogo; no asumir perfil de otros roles. | Usuario propio o ADMIN; perfil académico propio de ESTUDIANTE o ADMIN. | COMPATIBLE CON ADAPTADOR; probar IDs y perfil ausente. |
| Usuarios/roles/permisos; ADMIN | `RoleOperations`, `usersDemo`, contexto | Seguridad `allUsuarios`, `roles`, `cambiarRolUsuario`, `coordinadores`, `cambiarPermisosCoordinador`, `misPermisos`; `Usuario`, `Rol`, `Permiso` | id, nombre, rol, activo | UI maneja módulos genéricos; backend solo modela permisos de coordinador `ACADEMICO`, `DEPORTES`; sin edición general de usuario. | ADMIN administra; no puede cambiar su propio rol. | REQUIERE AMPLIACIÓN para CRUD/módulos; adaptar permisos específicos. |
| Carrera y materias; ESTUDIANTE/ADMIN/COORDINADOR | `SharedStudent`, `AcademicAssignments`, `academicDemo` | Académico `carreras`, `materias`, `perfilAcademico`, `asignarCarrera`; `Carrera`, `Materia`, `PerfilAcademico` | nombre, carrera, semestre, materia | `carreraId`/créditos y IDs reales difieren de datos demo; falta componer vistas. | Propio o ADMIN para perfil; asignar carrera ADMIN o COORDINADOR con `ACADEMICO`. | COMPATIBLE CON ADAPTADOR, PENDIENTE DE PRUEBA de relaciones. |
| Planes/horarios; ESTUDIANTE/PROFESOR/ADMIN | `SharedStudent`, `AcademicOverview`, `RoleOperations` | Académico `planesAcademicos`, `horarioDeCarrera`, `asignaciones`, `miHorario`, `horarioAlumno`; `PlanAcademico`, `AsignacionMateria`, `SesionHorario` | materia, profesor, día, horas, grupo | `SesionHorario` es semanal; UI usa grupo/materia y fecha demo. `miHorario` busca inscripciones del actor, no un horario docente dedicado. | Según resolver: propias asignaciones para profesor; alumno propio o ADMIN para horario de alumno; `horarios` ADMIN. | REQUIERE AMPLIACIÓN para horario docente completo; adaptar periodo/día. |
| Alumnos y grupos; PROFESOR | `AcademicOverview`, `RoleOperations`, `academicDemo` | Académico `asignaciones`, `inscripciones(alumnoId)`; `AsignacionMateria`, `Inscripcion` | alumno y asignación, grupo como texto | No hay query de alumnos por asignación; profesores no pueden usar lista general de estudiantes para derivarlos. | Profesor solo sus asignaciones; ADMIN global. | REQUIERE AMPLIACIÓN para lista grupal autorizada. |
| Calificaciones/faltas; ESTUDIANTE/PROFESOR | `SharedStudent`, `RoleOperations`, contexto | Académico `calificaciones`, `registrarCalificacion`, `faltas`, `registrarFalta`; `Calificacion`, `Falta`, `Inscripcion` | valor, fecha, alumno indirecto | Necesita `inscripcionId`; calificación se crea, no se encontró mutation de reemplazo; profesor/grupo son indirectos. | Profesor asignado o ADMIN escribe; estudiante consulta propias. | REQUIERE AMPLIACIÓN para edición y vista grupal. |
| Asistencia por sesión; ESTUDIANTE/PROFESOR | `SharedStudent`, `RoleOperations`, `registroAcademico` | Académico `faltas`, `registrarFalta`; `Falta` | fecha, inscripción | Falta `sesionId`, presencia/estado e historial de sesión impartida; `SesionHorario` no tiene fecha concreta. | Operaciones nuevas: por definir; faltas actuales profesor asignado/ADMIN. | REQUIERE AMPLIACIÓN: modelo sesión fechada + asistencia única por inscripción. |
| Horas y becas; BECARIO/ESTUDIANTE | `SharedScholarships`, `SharedStudent`, contexto | Académico `registrarHorasBecarias`; `HorasBecarias` | alumno, periodo, horas | UI guarda actividad, responsable, estado y semestre; backend usa `periodoId`, `concepto` y no expone lectura, beneficiarios ni validación/rechazo. | Registro BECARIO o ADMIN; permisos de consultas futuras por definir. | REQUIERE AMPLIACIÓN; BECARIO es gestor, no beneficiario. |
| Equipos públicos | `PublicPages`, `Sports`, `publicContent`, contexto | Deportes `allEquipos`, `verEquipo`; `Equipo` | id, nombre, disciplina ↔ `deporte`, imagen ↔ `fotoUrl` | Falta descripción, publicación, temporada, rama y varios `entrenadorIds`; backend `categoria` = VARONIL/FEMENIL/MIXTO. | Cualquier actor autenticado; no hay lectura anónima en resolver. | REQUIERE AMPLIACIÓN para portal público y campos; adaptar sin eliminar UI. |
| Equipos/cupo/entrenador; ADMIN/COORDINADOR | `SportsAdmin`, `RoleWorkspace`, contexto | Deportes `registrarEquipo`, `actualizarEquipo`, `eliminarEquipo`, `actualizarCupo`, `asignarEntrenador`, `quitarEntrenador`; Seguridad `entrenadores` | nombre, deporte, foto, entrenador | Equipo persiste un `entrenadorId`; UI admite arreglo y catálogo disciplinario. | ADMIN o COORDINADOR con `DEPORTES`; cupo además ENTRENADOR asignado. | REQUIERE AMPLIACIÓN de campos/reglas según producto; adaptar contratos existentes. |
| Inscripción a equipo; ESTUDIANTE | `SharedStudent`, `Sports`, contexto | Deportes `inscribirseEnEquipo`, `darseDeBajaDeEquipo`, `estoyInscrito`; `InscripcionEquipo` | estudiante, equipo, matrícula, carrera, semestre | Entrada requiere nombre/apellido y carrera por nombre; salida no expone `usuarioId`, aunque se persiste. | Solo ESTUDIANTE directo se inscribe; baja propia con sesión. | COMPATIBLE CON ADAPTADOR; comprobar matrícula en Seguridad y catálogo Académico. |
| Plantilla y prácticas; ENTRENADOR | `SportsAdmin`, `RoleOperations`, contexto | Deportes `inscritosDeEquipo`, `registrarPractica`, `Equipo.practicas`; `InscripcionEquipo`, `Practica` | nombre, matrícula, fecha, horas | No hay posición, ficha, edición de jugador ni asistencia de práctica; `ubicacionId` no se valida contra Mapa en camino revisado. | Lista: ADMIN/coordinador con permiso o entrenador asignado; registrar práctica exige ENTRENADOR/ADMIN, sin comprobación de propiedad observada. | REQUIERE AMPLIACIÓN; aclarar propiedad antes de conectar escritura. |
| Torneos/partidos/resultados/favoritos; todos según rol | `Sports`, `SportsAdmin`, `sportsDemo`, contexto | Ninguna operación encontrada en Deportes | Ninguno verificable | Faltan `Torneo`, participación, partido, marcador, reportes y favorito. | No existen permisos backend para esas operaciones. | NO EXISTE; diseñar dentro de Deportes y preservar reglas/flujo UI. |
| Agenda y evento; público/COORDINADOR/ADMIN | `PublicPages`, `RoleOperations`, `Opportunities`, contexto | Deportes `eventos`, `evento`, `crearEvento`, `capacidadDeEvento`; `Evento` | id, título/nombre, categoría, sede/lugar, fecha | Falta descripción, estado/publicación y edición/cancelación general; backend requiere hora, organizador e ID de cliente. | Lectura requiere sesión; crear: gestores y ADMIN heredado. | REQUIERE AMPLIACIÓN para público y ciclo de vida; acordar fechas/categorías. |
| Inscripción, asistentes y QR; ESTUDIANTE/COORDINADOR | `SharedStudent`, `RoleOperations`, contexto | Deportes `registrarAsistente`, `registrosDeEvento`, `crearQR`, `registrarAcceso`; `RegistroEvento`, `TicketQR` | evento, nombre, email, estado/ticket | Alta estática deja `usuarioId` nulo; no hay consulta de registros propios ni cancelación; QR de evento no es credencial universitaria. | Alta autenticada; lista creador/ADMIN; escaneo creador gestor o ADMIN. | REQUIERE AMPLIACIÓN para identidad, cancelación y flujos del frontend. |
| Espacios/mapa; ADMIN | `RoleWorkspace`, listas demo | Mapa `espacio`, `espacios`, `crearEspacio`, `activarEspacio`, `desactivarEspacio`; `Espacio` | nombre, tipo, edificio, coordenadas | Falta edición general; UI genérica no define todos los campos reales. | Lectura autenticada; gestión ADMIN. | REQUIERE AMPLIACIÓN de edición; adaptar coordenadas y estados. |
| Auditoría; ADMIN | `RoleWorkspace`, lista demo | Auditoría `buscarLogsAuditoria`; `LogTransmision` | evento, fecha, detalle | Filtros por día/tipo/límite; actor/IP no son campos separados; fallo DB puede devolver vacío. | ADMIN. | REQUIERE AMPLIACIÓN para distinguir indisponibilidad y filtros deseados. |
| Noticias/editorial; público/PROFESOR/ENTRENADOR/COORDINADOR/ADMIN | `Editorial`, `PublicPages`, `editorialDemo`, contexto | Ninguna operación encontrada | Ninguno verificable | Faltan noticia, estados editoriales, portada y publicación. | No existen permisos backend para el dominio. | NO EXISTE; decidir ubicación justificada sin nuevos servicios. |
| Productos/pedidos; ESTUDIANTE/ADMIN | `Shop`, `Orders`, `shopDemo`, contexto | Ninguna operación encontrada | Ninguno verificable | Faltan catálogo, variantes, pedido, precio e historial. | No existen permisos backend para el dominio. | NO EXISTE; decidir ownership y alcance sin nuevos servicios. |

## 5. Diferencias entre contratos y modelos

1. **Identidad:** UI usa `estudianteId` demo (`a1` etc.) y roles minúsculos. Seguridad entrega `Usuario.id` y rol mayúsculo. Académico guarda `usuarioId`, `alumnoId`, `profesorId` como ObjectId; inscripciones deportivas guardan IDs como cadenas. No unir por nombre ni usar IDs demo como reales.
2. **Académico:** `Inscripcion(alumnoId, asignacionMateriaId)` enlaza estudiante con asignación que contiene `materiaId`, `profesorId`, `periodoId` y `grupo`. `Calificacion` y `Falta` referencian inscripción. La UI referencia explícitamente sesión, grupo, materia y estudiante; falta sesión de fecha concreta en backend.
3. **Deporte:** frontend tiene varios entrenadores, jugadores y publicación; `Equipo` tiene un `entrenadorId`, prácticas embebidas y cupo; inscripciones están en otra colección y son únicas por equipo/usuario. El retorno `InscripcionEquipo` no expone usuarioId.
4. **Evento:** `Evento.id` corresponde a `eventoId` entregado por cliente, distinto de `_id`; registro se une por esa cadena. Alta estática por email deja `usuarioId` nulo. No asumir identidad de estudiante al comparar correos. Fechas de evento son texto civil; UI usa otras representaciones y horarios.
5. **Becas:** UI liga horas a actividad, responsable y estado; backend usa alumno, periodo, horas y concepto. No inventar equivalencias ni totales sin lectura.
6. **QR:** el pase se relaciona con evento/registro y puede escanearse; no sustituye automáticamente una credencial estudiantil genérica.

## 6. Funcionalidades compatibles

La infraestructura de sesión real ya dispone de repositorio para `login`, `logout` y `misPermisos`; aún falta montarla en el flujo visual y probarla con gateway. Catálogos académicos, perfil propio, consultas de equipos autenticadas, alta/baja propia de equipo, consultas de espacios, registro de horas y consulta de auditoría tienen contratos aprovechables con adaptación y las restricciones indicadas. No se encontró conexión de las pantallas actuales a esos contratos.

## 7. Funcionalidades que requieren ampliación

Priorizar las brechas de cada flujo completo: alumnos por grupo y asistencia, historial/validación de becas, disponibilidad pública y campos de equipos/eventos, identidad de inscripción y cancelación, plantillas/asistencia deportiva y administración de espacios. Torneos, partidos, resultados, favoritos, noticias y tienda no tienen operación encontrada. Mantener flujos demo explícitos y separados durante la transición; nunca presentar datos demo o un fallback como respuesta real.

## 8. Dependencias entre módulos

Identidad y sesión → permisos efectivos → consultas/escrituras protegidas. Seguridad valida usuarios y permisos usados por Académico y Deportes; Académico aporta carreras para inscripciones deportivas. Inscripción académica → asignación → materia/profesor/periodo sostiene notas y faltas. Equipo → inscripción/práctica; evento → registro/ticket → escaneo. Mapa aporta IDs de ubicaciones, sin integridad referencial interservicio demostrada. Todas las mutations auditadas → RabbitMQ → worker → ScyllaDB; fallos de broker o almacenamiento deben probarse sin confundir éxito de negocio con entrega garantizada.

## 9. Orden recomendado

1. Verificar composición local, SDL efectivo, configuración y pruebas; reconciliar seed RBAC JS/CQL y usuarios de prueba.
2. Conectar identidad real, logout y permisos, sin alterar presentación y sin mezclar sesión demo/real; probar seis roles y revocación.
3. Entregar **perfil y carrera del estudiante** de extremo a extremo; después materias/horarios y calificaciones existentes, y ampliar lista por grupo y asistencia.
4. Integrar equipos y alta/baja con identidad; ampliar campos/publicidad, plantilla y prácticas, luego torneos/partidos/resultados/favoritos.
5. Integrar evento/QR y ampliar inscripción identificada, consultas propias, cancelación y ciclo de vida; coordinar becas/horas con asistencia.
6. Integrar espacios y referencias; endurecer consulta y transporte de auditoría y validar despliegue cloud autorizado.
7. Acordar ubicación académica y contratos de noticias/tienda sin crear microservicios; implementar flujos completos y probarlos. Cerrar con pruebas cruzadas de seis roles, UI, errores y persistencia.

Cada bloque conserva los módulos visuales existentes, incorpora lectura y escritura cuando el flujo lo exige, y necesita pruebas de permiso, errores, persistencia y aislamiento de datos. Un portal que solo autentica no completa esta hoja de ruta.

## 10. Riesgos y decisiones pendientes

- Resolver acceso público a equipos/eventos; el backend actual exige sesión.
- Confirmar si coordinador administra cualquier evento o solo los propios; asistentes y escaneo usan propiedad/ADMIN.
- Confirmar control de equipo asignado al registrar práctica y validación de ubicaciones.
- Reconciliar seed `init-rbac.cql` con semillas JS actuales y verificar grafo Neo4j real; cambios de permisos y disponibilidad de Seguridad afectan operaciones coordinador.
- Evitar exponer tokens e información sensible en eventos/logs. La auditoría devuelve lista vacía ante ciertos errores de base; acordar señal explícita.
- El frontend ya tiene modificaciones previas sin confirmar y servicio real no conectado; cambios futuros deben preservar estado y no combinar fuentes demo/reales.
- No se ejecutaron tests ni se consultaron servicios, bases, contratos desplegados, latencias o datos reales. Astra, nube, CORS y producción quedan pendientes de prueba; noticias/tienda requieren decisión académica sobre ownership, sin añadir servicios.

## 11. Primera unidad funcional recomendada

Tras la preparación de identidad y permisos, completar **perfil académico propio del estudiante**: login → identidad real → `verUsuario` → `perfilAcademico` → `carreras` para resolver nombre y semestre, con estados de carga, ausencia, expiración y denegación. Es una unidad visible con lectura real y relación entre servicios, sin cambiar la navegación. Comprobar dos estudiantes, ausencia de perfil y acceso ajeno denegado; después avanzar a horario y demás bloques, no detenerse en el login. El estado actual de esta unidad es PENDIENTE DE PRUEBA de extremo a extremo.

## Evidencia y trazabilidad

Frontend: `src/App.jsx`, `src/main.jsx`, `src/data/{DemoContext,authDemo,academicDemo,sportsDemo,sportsAdmin,editorialDemo,shopDemo,publicContent,workspacesDemo}`; `src/components/{AuthenticatedArea,RoleWorkspace,RoleOperations,SharedStudent,AcademicOverview,AcademicAssignments,Sports,SportsAdmin,PublicPages,Opportunities,Shop,Orders,Editorial}`; `src/services/{integration,authRepository,session,transport,adapters,permissions}.js`; `PROJECT_CONTEXT.md`, `PLAN_INTEGRACION_BACKEND.md` e `INTEGRATION_ARCHITECTURE.md`.

Backend: gateway `src/{index,authentication,redis-session-store,rbac-neo4j}.js`; cada `services/*/src/schema.graphql` e `index.js`; `academico-service/src/application/academic-use-cases.js`, `planes-use-cases.js`, modelos/repositorios y autorización; `deportes-service/src/application/{sports,inscripciones,eventos,acceso}-use-cases.js`, modelos/repositorios y autorización; `seguridad-service/src/index.js`, reglas y semillas Neo4j; `mapa-service/src/application/mapa-use-cases.js`, modelos/repositorios; `auditoria-service/src/{index,worker-auditoria}.js`; `Docker/docker-compose.yml`. Las rutas son relativas a sus respectivos repositorios. `BACKEND_EVOLUTION_PLAN.md` y `AUDITORIA_COMPATIBILIDAD_FRONTEND_BACKEND.md` sirven de antecedentes; código prevalece si difieren.
