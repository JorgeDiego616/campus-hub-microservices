# Plan de evolución del backend de Campus Hub

> **Nota del 9 de diciembre de 2026:** después de este plan se quitó el rol `BECARIO` (las becas pasan a `COORDINADOR`) y la matrícula quedó de 4 a 6 dígitos en todos los servicios. Lo que falta en Android, Azure y el web está en `PENDIENTES_ANDROID_WEB_AZURE.md`. Lo de abajo se deja como estaba en su fecha.

Fecha de revisión: 8 de diciembre de 2026. Rama observada: `main`. Esta es una revisión estática; no se ejecutaron pruebas, servicios ni consultas a bases, y no se verificó producción. El catálogo de necesidades del frontend procede de la solicitud y de `AUDITORIA_COMPATIBILIDAD_FRONTEND_BACKEND.md` en este repositorio; no se inspeccionó el repositorio frontend en esta tarea.

La rúbrica oficial completa no está disponible en el contexto examinado. La matriz usa los criterios y proveedores enumerados en la solicitud como referencia de trabajo; no afirma una calificación ni sustituye la rúbrica y sus ponderaciones oficiales.

## 1. Objetivo y alcance

Evolucionar los cinco servicios existentes, Apollo Server/Federation, gateway, worker, MongoDB, Redis, Neo4j, RabbitMQ y Cassandra/ScyllaDB, incluyendo la adaptación para Astra DB. Mantener operaciones y consumidores actuales, y agregar contratos solo tras justificar y acordar su compatibilidad. No se proponen servicios nuevos ni sustitución de tecnologías obligatorias.

**Estados:** COMPLETO significa evidencia estática suficiente para la capacidad acotada, no funcionamiento en producción; PARCIAL indica implementación incompleta o evidencia limitada; FALTANTE indica ausencia del contrato/capacidad en el código revisado; PENDIENTE DE PRUEBA requiere ejecutar/verificar; NO VERIFICABLE requiere información externa o la rúbrica oficial. Los estados de implementación y despliegue son independientes.

## 2. Arquitectura actual verificada

`Proyecto/gateway/src/index.js` compone mediante `ApolloGateway` e `IntrospectAndCompose` los cinco subgrafos. Valida JWT y sesión Redis, aplica autorización Neo4j a mutations y reenvía identidad; adaptadores REST del gateway traducen peticiones a operaciones GraphQL. Los subgrafos tienen esquemas SDL, resolvers y reglas propias. Académico y Deportes llaman a Seguridad por GraphQL; Deportes consulta carreras de Académico. RabbitMQ recibe eventos de auditoría y el worker de Auditoría los consume y persiste en ScyllaDB.

Estructura: `Proyecto/gateway`, `Proyecto/services/{seguridad,academico,deportes,mapa,auditoria}-service`, `Docker/docker-compose.yml`, `Despliegue/`, `init-rbac.cql`, guías y pruebas por servicio. Compose local define infraestructura y volúmenes; `Despliegue` contiene scripts, Caddy, PM2 y una configuración orientada a VM. Estos archivos no acreditan Render ni servicios cloud activos.

## 3. Inventario de los cinco microservicios

| Servicio | Estado funcional | Entidades y operaciones comprobadas | Límite principal |
| --- | --- | --- | --- |
| Seguridad | PARCIAL | `Usuario`, `Rol`, `Permiso`; `registrarUsuario`, `login`, `logout`, `verUsuario`, `allUsuarios`, `roles`, `cambiarRolUsuario`, `cambiarPermisosCoordinador`, `misPermisos`, `menuUsuario`, `validarAccesoRuta`, listas de estudiantes/profesores/entrenadores/coordinadores. | Sesión y RBAC implementados, pero revocación y sincronización en condiciones de fallo requieren pruebas reales. |
| Académico | PARCIAL | Carreras, materias, periodos, planes, perfiles, asignaciones, inscripciones, calificaciones, faltas, exámenes, horas y horario semanal; queries y mutations en `src/schema.graphql`, conectadas en `src/index.js`. | Falta asistencia por sesión fechada y consulta de historial de horas; no hay query pública de alumnos por asignación. |
| Deportes | PARCIAL | `Equipo`, `Practica`, `InscripcionEquipo`, `Evento`, `RegistroEvento`, QR y acceso; `allEquipos`, `verEquipo`, gestión de equipo, inscripción, `eventos`, `crearEvento`, `registrarAsistente`, `crearQR`, `registrarAcceso`. | No se identificaron torneos, partidos, resultados, favoritos ni asistencia deportiva. |
| Mapa | PARCIAL | `Espacio` con tipo, edificio, piso, descripción, coordenadas y activo; `espacio`, `espacios`, `crearEspacio`, `activarEspacio`, `desactivarEspacio`. | Falta edición general y verificar referencias externas a ubicación. |
| Auditoría | PARCIAL | `buscarLogsAuditoria`; worker RabbitMQ, tablas `logs_eventos` y `tipos_evento_por_dia` en ScyllaDB. | Consulta retorna lista vacía si falla la base; conectividad y esquema de Astra no están demostrados. |

Todos tienen pruebas bajo `test/`; su presencia no prueba que pasen. Los resolvers de Seguridad siguen concentrados en `index.js`; Académico, Deportes y Mapa separan en distintos grados dominio, casos de uso y repositorios.

## 4. Estado de infraestructura y bases de datos

| Tecnología | Evidencia local | Estado hacia objetivo cloud |
| --- | --- | --- |
| Apollo/Federation | Gateway con cinco subgrafos y SDL por servicio. | PENDIENTE DE PRUEBA de composición y despliegue en Render. |
| MongoDB | Modelos Mongoose separados por servicio, prácticas embebidas, referencias e índices. | PENDIENTE DE PRUEBA en Atlas; no se acreditan índices/datos efectivos. |
| Redis | Sesiones por `jti`, caché de horarios y espacios, TTL e invalidación en código. | PENDIENTE DE PRUEBA en Redis Cloud/Upstash con TLS y latencias. |
| Neo4j | Roles, herencia, restricciones, permisos y rutas; gateway consulta mutations. | PENDIENTE DE PRUEBA en AuraDB y contra grafo real. |
| RabbitMQ | Colas durables y publicadores; worker con prefetch/ack. | PENDIENTE DE PRUEBA de `amqps`, certificados y degradación cloud. |
| Cassandra/Scylla | Cliente Cassandra, tablas query-first y worker; Compose local usa ScyllaDB. | PARCIAL: no se observó configuración de secure connect bundle/credenciales para Astra. Scylla local no acredita Astra DB. |
| Render | No se encontró despliegue Render para estos servicios en la inspección. | PENDIENTE DE PRUEBA y configuración. Azure no es requisito inferido. |

Variables observadas, según servicio: `JWT_SECRET`, `MONGODB_URI`, `REDIS_URL`, `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`, `RABBITMQ_URL`, `SCYLLADB_CONTACT_POINTS`, `SCYLLADB_PORT`, `INFRASTRUCTURE_MODE`, `PORT_GATEWAY`, `PORT_SEGURIDAD`, `PORT_ACADEMICO`, `PORT_DEPORTES`, `PORT_MAPA`, `PORT_AUDITORIA`, `SEGURIDAD_URL`, `ACADEMICO_URL`, `DEPORTES_URL`, `MAPA_URL`, `AUDITORIA_URL`, `HORARIO_TTL_SECONDS`, `REDIS_CACHE_TTL_SECONDS`, `NODE_ENV`, `TRUST_PROXY`. La obligatoriedad varía con perfil y servicio; no se inspeccionaron valores efectivos ni se muestran secretos.

## 5. Matriz de compatibilidad frontend/backend

| Necesidad | Evidencia actual | Estado | Evolución responsable |
| --- | --- | --- | --- |
| Registro, login, perfil y cierre | Seguridad: `registrarUsuario`, `login`, `logout`, `verUsuario`. | PARCIAL | Seguridad/gateway: probar expiración, revocación y errores; no existe refresh expuesto. |
| Roles, rutas y permisos | Seguridad: roles, `misPermisos`, `cambiarPermisosCoordinador`, menú; gateway RBAC. | PARCIAL | Sincronizar semillas y validar seis roles y propiedad de recursos. |
| Carreras, periodos, planes y horarios | Académico: consultas y mutations existentes, incluyendo `planesAcademicos`, `horarioDeCarrera`, `miHorario`. | PARCIAL | Alinear IDs, periodos y expectativas del frontend; probar datos reales. |
| Grupos, inscripciones y alumnos | `AsignacionMateria` y `Inscripcion` por `alumnoId` y `asignacionMateriaId`. | PARCIAL | Académico: diseñar listado de inscritos por grupo con autorización del profesor. |
| Calificaciones y faltas | `registrarCalificacion`, `calificaciones`, `registrarFalta`, `faltas`, asociadas a inscripción. | PARCIAL | Añadir edición/historial grupal si se acuerda; no asumir que registrar sustituye una nota. |
| Asistencia por sesión/fecha | `Falta` tiene fecha e inscripción; `SesionHorario` es un bloque semanal. | FALTANTE | Académico: sesión fechada, asistencia por inscripción, unicidad, historial y autorización. |
| Becas y horas | `registrarHorasBecarias` persiste alumno, periodo, horas y concepto. | PARCIAL | Académico: beneficiarios, lectura, historial, total y validación/rechazo vinculados a actividad; rol BECARIO responsable. |
| Equipos y alta/baja | `allEquipos`, `verEquipo`, gestión y `inscribirseEnEquipo`, `darseDeBajaDeEquipo`. | PARCIAL | Deportes: mapear campos, visibilidad pública y modelo de entrenador; lecturas actuales requieren sesión. |
| Plantillas y prácticas | `inscritosDeEquipo`, prácticas embebidas, `registrarPractica`. | PARCIAL | Deportes: fichas, posición, asistencia y edición; verificar pertenencia del entrenador al registrar práctica. |
| Torneos, partidos, resultados y favoritos | No se encontraron entidades ni operaciones. | FALTANTE | Deportes: diseñar relaciones, calendario, publicación, resultado y seguimiento personal. |
| Eventos, inscripción y QR | `crearEvento`, `eventos`, `registrarAsistente`, `crearQR`, `registrarAcceso`. | PARCIAL | Deportes: edición/cancelación, asociación de inscripción al usuario, consulta propia y flujo de estados; preservar check-in existente. |
| Espacios y coordenadas | `espacios`, `espacio`, creación y activación/desactivación. | PARCIAL | Mapa: edición y validar existencia de referencias desde otros servicios. |
| Auditoría de administración | `buscarLogsAuditoria` por tipo/día/límite. | PARCIAL | Auditoría: diferenciar indisponibilidad de lista vacía y planificar acceso a Astra. |
| Noticias/editorial | Sin operaciones encontradas. | FALTANTE | Decisión académica y de dominio antes de asignar responsabilidad; no crear microservicio. |
| Tienda/pedidos | Sin operaciones encontradas. | FALTANTE | Decisión académica y de dominio antes de introducir persistencia o transacciones; no crear microservicio. |

## 6. Matriz de cumplimiento de criterios proporcionados

| Criterio de referencia | Evidencia y brecha | Estado | Evidencia por obtener |
| --- | --- | --- | --- |
| Federation modular y SDL tipado | Gateway compone cinco SDL; separación de resolvers desigual. | PARCIAL | Composición y pruebas de compatibilidad, inventario de SDL/resolvers. |
| Contexto limpio y errores 400/401/403/500 | Identidad y errores semánticos existen; GraphQL puede responder HTTP 200 con `errors`. | PARCIAL | Tabla real HTTP y `extensions.code` para GraphQL/REST; pruebas de cada caso, sin asumir que coinciden. |
| Render seguro | Configuración local/VM encontrada, no despliegue Render verificado. | FALTANTE | Topología, secretos, TLS, health checks y despliegue autorizado. |
| Mongo Atlas, referencias y validación | Modelos incluyen embebidos, ObjectId y validaciones. | PARCIAL | Confirmar Atlas, trazabilidad de Extended Reference y estrategia de sincronización. |
| Aggregation `$match`, `$group`, `$lookup`, `$project` | Reporte de prácticas incluye `$match` y `$group`; no se localizaron `$lookup`/`$project` en implementación revisada. | PARCIAL | Diseñar pipeline útil que emplee operadores donde corresponda y aportar ejecución y `explain`; no introducir joins artificiales. |
| Índices Mongo | Índices únicos de inscripciones y plan, entre otros, definidos en modelos. | PARCIAL | Obtener `listIndexes` y `explain` con dataset representativo en Atlas. |
| Redis cache-aside, TTL, invalidación y latencia | Cachés y TTL en código; horarios usan lock en memoria por instancia. | PARCIAL | Pruebas HIT/MISS, invalidación y mediciones en Redis Cloud/Upstash; revisar concurrencia multiinstancia. |
| JWT `jti`, logout/revocación | Token y sesión Redis; logout elimina sesión y cambio de rol contempla invalidación. | PARCIAL | Probar múltiples sesiones, expiración, fallo Redis y revocación mediante gateway. |
| Neo4j RBAC, unicidad, herencia acíclica | Seeds, constraints y plugin para mutations; jerarquía predefinida. | PARCIAL | Consultar constraints, ciclos y permisos efectivos en AuraDB; verificar comportamiento de cambios y datos viejos. |
| RabbitMQ `amqps`, fire-and-forget y degradación | Publicadores separados, intentos tolerantes a fallos según servicio; no se demuestra cloud seguro ni semántica homogénea. | PARCIAL | Probar TLS, caída/reconexión y tiempos de respuesta por publicador; formalizar pérdida aceptable. |
| Colas durables, prefetch y ack manual | Worker declara colas durables, prefetch y `channel.ack(msg)`; reintentos y DLQ. | PARCIAL | Prueba de entrega, caída del worker, reintentos y duplicados con broker cloud. |
| CWE-532 | Parte de los eventos evita tokens; hay logs de mensajes en worker. | PARCIAL | Revisar todos los productores y logs con datos sintéticos; política de minimización y redacción. |
| Astra DB query-first, particiones, clustering timeuuid y TTL | Scylla: partición `(fecha_dia,tipo_evento)`, clustering `(timestamp,evento_id)` con `evento_id` timeuuid y TTL. | PARCIAL | Verificar modelo y operaciones compatibles en Astra, bundle/credenciales y ejecución real; timestamp es primer clustering, timeuuid segundo. |
| Rúbrica oficial y ponderaciones | Solo lista resumida proporcionada. | NO VERIFICABLE | Obtener documento oficial y contrastar criterios y evidencias. |

## 7. Funcionalidades existentes que deben conservarse

Mantener registro/login/logout, roles y menús, validación de sesión, RBAC del gateway y reglas por servicio; carreras, planes, asignaciones, horario, inscripciones, notas, faltas, exámenes y horas; equipos, cupo, entrenadores, inscripciones, prácticas, eventos, QR y escaneo; espacios y auditoría asíncrona. Mantener adaptadores REST y nombres GraphQL existentes mientras haya consumidores Android/web; versionar cambios incompatibles con una migración explícita.

## 8. Funcionalidades que requieren mejoras

Sincronizar fuentes RBAC: el seed JS incluye operaciones de eventos/QR que `init-rbac.cql` no refleja completamente; validar el grafo efectivo sin ejecutar scripts en esta etapa. Mejorar observabilidad del fallo de auditoría, revisar validación de identidad/propiedad en prácticas y referencias a espacios, integridad entre bases y cache distribuida. Acordar consulta pública de equipos/eventos: hoy requieren sesión. Verificar revocación al cambiar rol y acceso directo a subgrafos, que no necesariamente comprueban Redis como el gateway.

## 9. Funcionalidades faltantes

Asistencia académica fechada; lista de alumnos por grupo; lectura y aprobación de horas/beneficiarios; fichas y asistencia deportiva; torneos, participaciones, partidos, resultados y favoritos; edición/cancelación general de eventos y gestión de inscripciones vinculadas a usuario; edición de espacios; módulos de noticias y pedidos. La creación de un pase de evento no equivale a una credencial universitaria general.

## 10. Propuesta de evolución por microservicio

- **Seguridad:** pruebas de ciclos y sincronización de grafo/usuarios, revocación y permisos; exponer información solo si un contrato lo necesita y con mínimo privilegio.
- **Académico:** ampliar grupo–inscripción–sesión–asistencia y becas con estados, identidad del responsable, auditoría y reglas de unicidad; no confundir calendario semanal con clase impartida.
- **Deportes:** extender el dominio existente con torneos/participaciones, encuentros/resultados y favoritos; mantener eventos generales separados salvo relación explícita. Añadir propiedad y reglas de asistencia a prácticas.
- **Mapa:** edición controlada, validación de coordenadas y acuerdo de validación de referencias por API; no realizar joins entre bases independientes como si fueran una colección compartida.
- **Auditoría:** adaptar el cliente Cassandra al mecanismo admitido por Astra, mantener worker, clave de consulta, TTL y cola, con señal de indisponibilidad y métricas.

Noticias y Tienda no encajan naturalmente en los cinco dominios existentes. Una incorporación a un servicio existente exigiría justificar ownership, aislamiento, seguridad y alcance con el docente; mientras no se decida, no asignarles arbitrariamente un servicio ni crear otro.

## 11. Contratos GraphQL que requieren atención

Mantener contratos existentes. Diseñar nuevas operaciones de manera aditiva, sin asignar nombres definitivos antes de aprobar el modelo: alumnos por asignación, asistencia, historial y validación de becas, torneos/partidos/resultados/favoritos y ciclo de vida de eventos. Diferenciar error parcial de datos vacíos; hacer explícita paginación y permisos en consultas sensibles. La actualización limitada de datos de evento al renovar QR no es un CRUD general. `registrarAcceso` sí existe y se debe preservar.

## 12. Relaciones entre roles, permisos y operaciones

| Rol | Capacidad comprobada y límite |
| --- | --- |
| ESTUDIANTE | Perfil y datos académicos propios; inscripción propia a equipo; eventos autenticados. La inscripción deportiva exige rol directo ESTUDIANTE. |
| PROFESOR | Asignaciones propias, notas/faltas de sus asignaciones y gestión de eventos; no heredar acceso automático a datos de terceros sin regla explícita. |
| ENTRENADOR | Inscritos y cupo de sus equipos, registrar práctica y gestionar eventos; comprobar asignación para prácticas antes de ampliar uso. |
| COORDINADOR | Existe y recibe permisos `ACADEMICO` y/o `DEPORTES` concedidos por ADMIN; gestionará lo que corresponda a cada permiso. Puede gestionar eventos por rol; lista de asistentes/escaneo exigen propiedad o ADMIN. |
| BECARIO | Responsable de becas, no alumno beneficiario; puede registrar horas de estudiantes. No tiene por ello acceso general a inscripciones o calificaciones. |
| ADMIN | Administración de roles/permisos, catálogos, equipos, espacios y auditoría, sujeta a reglas concretas; no puede cambiar su propio rol en el código revisado. |

Gateway aplica Neo4j a mutations; subgrafos comprueban recursos y permisos adicionales. Las queries deben protegerse en cada resolver. No usar la visibilidad de menú como autorización.

## 13. Persistencia y responsabilidades

MongoDB conserva datos transaccionales por dominio; emplear embebido cuando se lee con el agregado y referencias cuando se comparten identidades, documentando Extended Reference y actualización de copias. Redis conserva sesiones y cachés derivadas con TTL e invalidación, nunca como única fuente de verdad académica. Neo4j mantiene autorización, roles y relaciones; MongoDB mantiene identidad y se debe verificar sincronización. RabbitMQ transporta eventos, no es auditoría permanente. Cassandra/Astra almacena historial orientado a consultas; acordar retención y reconstrucción de índices. No existe integridad referencial automática entre servicios: IDs deben tratarse como opacos y validarse por contratos.

## 14. Plan por etapas y dependencias

1. **Infraestructura y contratos:** inventario de variables, configuración por ambiente, composición local, catálogo GraphQL y diferencias de seeds. Preparar perfiles cloud sin desplegar ni cambiar secretos en esta tarea.
2. **Autenticación y autorización:** pruebas de JWT, `jti`, logout, cambios de rol, seis roles y Neo4j; definir acceso público. Depende de Redis y Neo4j funcionales.
3. **Académico:** integración de lecturas y operaciones existentes; luego grupos/asistencia/becas aditivas e integridad con Seguridad.
4. **Deportes y eventos:** equipos/inscripción/QR existentes; después torneos, partidos y favoritos; definir permisos y propiedad.
5. **Mapa:** consultas y gestión, luego edición e integridad de ubicaciones.
6. **Auditoría/RabbitMQ/Astra:** adaptar conexión y esquema; probar entrega, reintento, DLQ y consulta. El diseño de eventos se inicia en etapa 1 para que las etapas 2–5 emitan eventos coherentes; la validación cloud completa queda aquí.
7. **Brechas restantes:** noticias/tienda solo tras decisión académica, y completar capacidades del frontend en los servicios aprobados.
8. **Pruebas integrales y despliegue:** seguridad, rendimiento, recuperación y evidencia de Render, Atlas, Redis Cloud/Upstash, AuraDB, RabbitMQ Cloud y Astra con autorización y presupuesto.

Este orden conserva el solicitado; anticipa solo el diseño de eventos porque afecta a todas las mutations, sin adelantar despliegues cloud.

## 15. Pruebas y evidencias para la defensa

En local aislado: ejecutar pruebas existentes y añadir integración con gateway y bases de prueba; verificar SDL, seis roles, error HTTP/GraphQL, revocación, propiedad, duplicados, cupo y concurrencia. Capturar resultados de tests, contratos, `explain`/índices, diagramas de entidades y permisos. Medir HIT/MISS y latencias Redis con metodología repetible. Probar Mongo pipeline con dataset sintético. En broker de prueba, mostrar prefetch, ack posterior a persistencia, reconexión, reintentos, DLQ y redacción de información sensible; diseñar idempotencia pues los reintentos pueden duplicar. En Astra, probar ingesta y consulta por partición, orden y TTL en entorno autorizado, con evidencia sin secretos. Para cloud y despliegue registrar configuración no sensible, verificación TLS, costos y limitaciones; validar la rúbrica oficial antes de declarar cumplimiento.

## 16. Riesgos y decisiones pendientes

- Scylla local no acredita conectividad o compatibilidad de Astra: revisar secure connect bundle, autenticación, TLS, configuración del driver, permisos de creación de esquema, límites y TTL disponibles, antes de implementar.
- JWT/sesiones y grafo requieren pruebas de caída, sincronización y cambios de rol; acceso directo a subgrafos debe restringirse o comprobar revocación de forma consistente.
- IDs de Seguridad/Académico se guardan como ObjectId y algunos de Deportes como cadenas; eventos tienen ID externo y registro estático puede tener usuario nulo. Confirmar correspondencia real y validación entre servicios.
- Encolado asíncrono puede perder eventos si el publicador está desconectado; decidir garantía esperada, outbox si procede, idempotencia y comportamiento de negocio. Fire-and-forget no equivale a entrega garantizada.
- Worker imprime contenido del mensaje y hay payloads variables; revisar CWE-532 y sanitizar sin exponer datos en evidencias.
- Persistencia de auditoría con TTL de 12 meses no es conservación permanente; definir política y comprobar que la tabla existente tenga el TTL esperado, pues `CREATE TABLE IF NOT EXISTS` no actualiza opciones ya creadas.
- `buscarLogsAuditoria` devuelve `[]` ante fallo: UI no distingue fallo de ausencia de datos. El worker no arranca si la base no está disponible al inicio; verificar recuperación.
- Documentación histórica puede estar obsoleta; validar implementación actual y grafo efectivo. `AUDITORIA_COMPATIBILIDAD_FRONTEND_BACKEND.md` precede a permisos de coordinador, planes y escaneo QR actuales.
- Acceso público, semántica de permisos para noticias/tienda y modelo de beneficiarios requieren decisión de producto/docente. Disponibilidad cloud y rúbrica oficial no son verificables estáticamente.

## 17. Conclusión y siguientes pasos

La base existente admite evolución incremental y la integración inicial de identidad y catálogos; su cobertura funcional y cloud es parcial. La primera etapa recomendada es verificar contratos, configuración y pruebas locales con datos aislados, reconciliar seeds RBAC y producir una matriz de evidencia de los proveedores solicitados. Solicitar la rúbrica oficial y decidir el entorno cloud antes de afirmar cumplimiento o iniciar recursos.

### Fuentes del repositorio

`Proyecto/gateway/src/{index,authentication,redis-session-store,rbac-neo4j,servidor-http}.js`; esquemas y resolvers `Proyecto/services/*/src/{schema.graphql,index.js}`; `domain/authorization.js`, casos de uso y modelos/repositorios de Académico y Deportes; `seguridad-service/src/infrastructure/neo4j-*.js`, `sesiones-redis.js`; `mapa-service/src/application/mapa-use-cases.js`; `auditoria-service/src/{index,worker-auditoria}.js`; `Docker/docker-compose.yml`, `Despliegue/README.md`, `init-rbac.cql`, pruebas `test/` y `AUDITORIA_COMPATIBILIDAD_FRONTEND_BACKEND.md` (histórica). No se consultaron valores de archivos de entorno.
