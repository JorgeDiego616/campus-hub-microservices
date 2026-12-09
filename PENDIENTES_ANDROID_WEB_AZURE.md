# Pendientes después de los cambios del backend (Android, Azure y web)

Este archivo lo hice para no olvidar lo que falta fuera del backend. Rodrigo subió
un cambio grande (`b8f8998`) y al revisarlo encontré dos reglas que ya no
coincidían entre backend, web y Android. En la rama `fix/compatibilidad-android-web`
dejé el backend arreglado; aquí apunto lo que todavía hay que cambiar en los otros
lados y en la VM de Azure.

## 1. Qué cambió en el backend (para tener el contexto)

| Commit | Cambio |
|---|---|
| `b1e15d9` | La matrícula es de **4 a 6 dígitos** en seguridad y deportes (antes deportes pedía 6 a 10 y seguridad 4 a 6, así que solo funcionaban las de 6). |
| `7a444fd` | Quité el rol **BECARIO** de todo el backend y de `init-rbac.cql`. Las becas (`registrarHorasBecarias`, `asignarBeneficiarioBeca`) ahora son de **COORDINADOR**, y ADMIN lo hereda. |
| `14fca02` | Editar un evento con `POST /qr` ya no borra `organizador.email`, y el error de `registrarPractica` ahora habla de prácticas. |

Las rutas REST que usa la app no cambiaron. Todas las suites de pruebas del backend pasan.

## 2. Android (`C:\Users\jorge\Documents\ULSAapp\Deportes_ULSA`)

Antes de tocar nada, crear una rama (no trabajar en `main`), por ejemplo
`fix/compatibilidad-backend`.

### 2.1 Matrícula de 4 a 6 dígitos en la inscripción a equipos

Archivo: `app/src/main/java/com/ulsa/deportes/ui/teamsSection/enrollment/view/TeamEnrollmentView.kt`, línea 79.

```kotlin
// Antes
private val STUDENT_ID_RULE = Regex("^\\d{6,10}$")

// Después: la misma regla que seguridad-service y deportes-service
private val STUDENT_ID_RULE = Regex("^\\d{4,6}$")
```

Por qué: con 6 a 10, un alumno con matrícula de 4 o 5 dígitos se registra bien,
pero el botón de inscribirse nunca se habilita (`idOk` queda en `false`, línea 345).

Opcional: `RegisterViewModel.kt` (`validateFields`, línea ~76) no revisa el formato
de la matrícula, solo que no esté vacía. No es obligatorio, porque el servidor
responde `Student ID must be 4 to 6 digits.` y la app muestra ese mensaje. Si quiero
avisar antes de mandar el registro, puedo agregar la misma regex ahí.

### 2.2 Quitar BECARIO de los roles que gestionan eventos

Archivo: `app/src/main/java/com/ulsa/deportes/ui/auth/data/SessionPreferences.kt`, línea 13.

```kotlin
// Antes
private val EVENT_ROLES = setOf("ADMIN", "PROFESOR", "ENTRENADOR", "COORDINADOR", "BECARIO")

// Después
private val EVENT_ROLES = setOf("ADMIN", "PROFESOR", "ENTRENADOR", "COORDINADOR")
```

Por qué: `EVENT_ROLES` decide (línea 79) si se muestra la pantalla de crear
evento / QR. Si un usuario BECARIO viejo entra, vería la pantalla y el backend le
respondería 403 en todo.

Busqué `BECARIO` en todo `app/src` y esa es la única mención.

### 2.3 Guías que hablan de esto

Las guías del backend (`GUIA_ANDROID_REGISTRO.md`, `GUIA_ANDROID_INSCRIPCIONES.md`,
`GUIA_ANDROID_PERMISOS.md`) ya dicen 4 a 6 dígitos y ya no listan BECARIO.

### 2.4 Cómo probarlo

1. Registrar una cuenta con matrícula de 4 dígitos (ej. `1234`): debe entrar.
2. Con matrícula de 7 dígitos: el servidor debe responder `Student ID must be 4 to 6 digits.`
3. Con la cuenta de 4 dígitos, inscribirse a un equipo: el botón se habilita y la inscripción pasa.
4. Entrar como COORDINADOR: ve Crear evento / QR y puede crear y escanear sus eventos.
5. Editar un evento desde la app (volver a pedir su QR cambiando la sede): el cambio se ve y el organizador conserva su correo.

## 3. VM de Azure: limpiar BECARIO de las bases

El arranque de `seguridad-service` **no borra nada**: solo dejó de crear BECARIO.
Si en Azure ya había usuarios con ese rol, siguen ahí. También se quedan el
documento del rol en Mongo y el nodo en Neo4j con sus permisos viejos. Esto lo
hago yo a mano, en este orden:

1. **Ver si hay usuarios BECARIO** (base `seguridad` de MongoDB, colección `usuarios`):
   ```js
   db.usuarios.find({ rol: 'BECARIO' }, { matricula: 1, nombre: 1, email: 1 })
   ```
2. **Cambiarles el rol a COORDINADOR** (o al que corresponda) desde la app o con
   `PUT /users/{id}/role` como ADMIN. Lo hago por la API y no directo en Mongo para
   que también se actualice Neo4j y quede en auditoría. Después les pido que vuelvan
   a iniciar sesión, porque su token todavía dice BECARIO.
3. **Borrar el rol en Mongo** (si no lo borro, un ADMIN todavía podría asignar
   BECARIO, porque `cambiarRolUsuario` solo revisa que el rol exista en `rols`):
   ```js
   db.rols.deleteOne({ nombre: 'BECARIO' })
   ```
4. **Borrar el nodo en Neo4j** (es el mismo paso `2.0.1` que agregué a `init-rbac.cql`):
   ```cypher
   MATCH (r:Role {name: 'BECARIO'}) DETACH DELETE r;
   MATCH (u:User {id: 'demo-becario', demo: true}) DETACH DELETE u;
   ```
5. **Desplegar la rama** en la VM y reiniciar los servicios (`pm2 restart all`), para
   que Neo4j reciba los permisos nuevos de COORDINADOR para las becas.
6. **Revisar**: `MATCH (r:Role) RETURN r.name` debe dar 5 roles sin BECARIO.

## 4. Web Campus Hub (`...\Programacion para internet\repo\Web_Page_Campus`)

La parte que se conecta al backend **solo está en la rama `feature/backend-integration`**
(commit `cf75633` de Rodrigo). `main` sigue siendo la versión con datos de prueba.

Revisé esa rama contra el backend ya arreglado. El resultado detallado está en la
sección 6.

Lo que sí conviene cambiar en el web, cuando se pueda:

| Archivo | Qué | Por qué |
|---|---|---|
| `src/services/integration.test.js:55` | La prueba espera `normalizeRole(" Becario ") === "becario"`; debería esperar `null`. | `permissions.js` ya no reconoce BECARIO (está bien así), y por eso esta prueba falla. |
| `src/data/opportunitiesDemo.test.js:46` | La prueba "perfiles y favoritos demostrativos…" espera `rolesDemo.length === 6`; debería esperar 5. | En esa rama `authDemo.js` ya tiene 5 roles de demo, pero la prueba no se actualizó. |
| `src/data/usersDemo.js`, `DemoContext.jsx`, `AuthenticatedArea.jsx` | Todavía tienen el rol `becario` en el modo demo. | No rompe el modo real, porque solo se usa con datos de prueba. Lo apunto para que quede igual que el backend. |

## 5. Lo que decidí no hacer por ahora

- **Logs de depuración** en `gateway/src/authentication.js`, `gateway/src/index.js`,
  `gateway/src/rbac-neo4j.js` y `deportes-service/src/infrastructure/gateway-identity.js`:
  se imprimen en cada petición. No exponen tokens, pero llenan los logs de pm2. Los
  dejé como estaban.
- **Documentos fechados de Rodrigo** (`AUDITORIA_COMPATIBILIDAD_FRONTEND_BACKEND.md`,
  `BACKEND_EVOLUTION_PLAN.md`, `INTEGRATION_MAP.md`): son fotos del 8 de diciembre.
  No les reescribí la historia, solo les puse una nota al inicio que apunta aquí.

## 6. Revisión del web contra el backend arreglado

La hice sobre `origin/feature/backend-integration` en `cf75633` (hice `fetch` y no
había commits nuevos), sin cambiar de rama en mi carpeta del web.

| Qué revisé | Resultado |
|---|---|
| Operaciones GraphQL | Las 78 que usa el web existen en los schemas del backend. |
| Matrícula | El web ya validaba 4 a 6 (`Register.jsx`, `RealUsers.jsx`): ahora coincide con seguridad y deportes. |
| BECARIO | El web en modo real ya no lo reconocía (`permissions.js`), y el backend tampoco. Coinciden. |
| `crearQR` (`sportsRepository.js:20`) | Lo usa para la credencial del estudiante. Lo que cambié solo afecta qué campos se guardan al editar un evento; la respuesta es la misma. |
| `registrarPractica` (`sportsRepository.js:36`) | Misma regla de permisos; solo cambió el texto del error y el web no depende de él. |
| Becas (`academicRepository.js:41-58`) | `expedienteBeca`, `beneficiariosBeca`, `asignarBeneficiarioBeca` y `registrarHorasBecarias` siguen igual. En el web la pantalla "Gestión de becas" solo aparece para ADMIN (`AuthenticatedArea.jsx:50`). |
| Pruebas del web (`node --test`) | 46 de 51 pasan, igual que antes de mis cambios. 2 fallan por las pruebas desactualizadas de la sección 4. Las otras 3 no pudieron correr porque mi copia no tiene `react` instalado (no hay `node_modules`); no indican un error del código. |

**Conclusión:** mis cambios al backend no rompen nada del web.

Algo que no está roto pero conviene saber: el backend deja que **COORDINADOR**
maneje becas, pero el web solo le muestra esa pantalla a ADMIN. Si quiero que el
coordinador también la vea, hay que agregar `gestion-becas` a sus secciones en
`authDemo.js` y una condición para `ROLES.COORDINADOR` en `AuthenticatedArea.jsx`.

## 7. Inscripción a equipos por el encargado (rama `feature/inscripcion-equipos-por-gestor`)

Antes solo el propio estudiante se inscribía o se daba de baja. Ahora **ADMIN** y
**COORDINADOR con permiso de deportes** pueden inscribir y dar de baja a cualquier alumno.

| Commit | Cambio |
|---|---|
| `eb70fe9` | Seguridad: `estudiante` y `estudiantes` ahora también los ve el COORDINADOR con permiso DEPORTES (antes solo ACADEMICO). |
| `e2d0b15` | Deportes: mutations `inscribirAlumnoEnEquipo(equipoId, alumnoId, input)` y `darDeBajaAlumnoDeEquipo(equipoId, alumnoId)`. Están en el catálogo RBAC bajo el permiso DEPORTES (`neo4j-routes.js` e `init-rbac.cql`). |
| `caf7795` | Gateway: `GET /teams/{id}/candidates`, `POST /teams/{id}/enrollments/{user_id}` y `DELETE /teams/{id}/enrollments/{user_id}`. |
| (siguiente) | Gateway: cada inscripción en REST trae `user_id`, para saber a quién dar de baja desde la lista de inscritos. |

Reglas: mismo formulario que el alumno, la matrícula tiene que ser la de ese alumno, el
alumno tiene que ser un estudiante activo y se respeta el cupo.

### Android

Todo está en `GUIA_ANDROID_INSCRIPCIONES.md`, sección 7 (rutas, errores, código para
`EnrollmentApi`, modelo `CandidateResponse`, botones y lista de pruebas).

### Web (rama de mi compañero, no la toqué)

El web usa GraphQL, así que puede usar directamente:

```graphql
# Candidatos: alumnos activos menos los que ya están en el equipo
query { estudiantes { id matricula nombre } inscritosDeEquipo(equipoId: $equipoId) { usuarioId } }

mutation { inscribirAlumnoEnEquipo(equipoId: $equipoId, alumnoId: $alumnoId, input: $input) { id usuarioId } }
mutation { darDeBajaAlumnoDeEquipo(equipoId: $equipoId, alumnoId: $alumnoId) { id inscritos cupo } }
```

`inscritosDeEquipo` ya trae `usuarioId`, que es lo que se necesita para dar de baja. Revisé
que nada de lo que ya usa el web cambió: las 78 operaciones siguen existiendo y sus pruebas
dan lo mismo que antes (46 de 51).

### VM de Azure

No hace falta limpiar nada. Cuando se despliegue, al reiniciar `seguridad-service` se dan de
alta solas las dos rutas nuevas en Neo4j (el `MERGE` agrega). Mientras no se despliegue,
la VM sigue funcionando como antes.

## 8. Tarjetas de noticias para la pestaña NEWS (rama `feature/noticias-tarjetas`)

Tarjetas cortas que se apilan en la pestaña NEWS de Android. Son **aparte** de las noticias del
web (`crearNoticia`, `noticiasPublicadas`...), que no se tocaron.

| Commit | Cambio |
|---|---|
| `08f73ad` | Deportes: `tarjetasNoticias`, `crearTarjetaNoticia`, `actualizarTarjetaNoticia` y `borrarTarjetaNoticia`. Mongo las borra solo al expirar (índice TTL en `expiraEn`). |
| `088cff3` | RBAC: las 3 mutations bajo el permiso ACADEMICO (`neo4j-routes.js` e `init-rbac.cql`). |
| `61de4fb` | Gateway: `GET/POST /news-cards` y `PUT/DELETE /news-cards/{id}`. |

Reglas: las ven todos los roles; las crean ADMIN y COORDINADOR con ACADEMICO; las edita o borra
quien la creó o un ADMIN. Título 3-60, descripción 10-300, 6 colores, 24/48/72 h contadas desde que
se creó, imagen opcional por URL y máximo 10 vigentes.

### Android

Todo está en `GUIA_ANDROID_NOTICIAS.md`.

### Web (rama de mi compañero, no la toqué)

Si algún día las quiere mostrar, puede usar `tarjetasNoticias { id titulo descripcion color duracionHoras imagenUrl creadaEn expiraEn puedoEditar }`.
Revisé que nada de lo que ya usa cambió: las 78 operaciones siguen existiendo y sus pruebas dan lo
mismo que antes (46 de 51).

### VM de Azure

No hace falta limpiar nada. Al desplegar, `seguridad-service` da de alta las 3 rutas en Neo4j y
Mongoose crea solo el índice TTL de las tarjetas cuando arranca `deportes-service`.

## 9. Partidos sencillos de la app (rama `feature/partidos-app`)

Partidos sin torneo para la pestaña de partidos de Android. En el backend se llaman **encuentros**
y son **aparte** de los partidos de torneos del web (`crearPartido`, `registrarResultado`...), que
no se tocaron: el sistema del web depende de torneos, no se puede borrar y siempre enseña el score.

| Commit | Cambio |
|---|---|
| `ba935c3` | Deportes: `encuentros`, `crearEncuentro`, `actualizarEncuentro`, `finalizarEncuentro`, `corregirMarcadorEncuentro` y `borrarEncuentro`. |
| `ef519be` | RBAC: las 5 mutations bajo el permiso DEPORTES (`neo4j-routes.js` e `init-rbac.cql`). |
| `ae418bb` | Gateway: `GET/POST /matches`, `PUT/DELETE /matches/{id}`, `POST /matches/{id}/finish` y `PUT /matches/{id}/score`. |

Reglas: los ven todos los roles; los maneja cualquier ADMIN o COORDINADOR con DEPORTES. Dos equipos
distintos del mismo deporte y categoría, inicio a futuro. El estado se calcula con la hora:
PROGRAMADO (azul) → EN_VIVO (rojo) → FINALIZADO (negro) cuando un gestor lo finaliza con su score y
se guarda la hora de ese momento. El score sale en `null` hasta que termina. Ya finalizado solo se
corrige el score; se puede borrar en cualquier estado.

### Android

Todo está en `GUIA_ANDROID_PARTIDOS.md`.

### Web (rama de mi compañero, no la toqué)

Si algún día los quiere mostrar, puede usar
`encuentros { id estado iniciaEn finalizadoEn marcadorLocal marcadorVisitante equipoLocal { nombre fotoUrl } equipoVisitante { nombre fotoUrl } }`.
Revisé que nada de lo que ya usa cambió: las 78 operaciones siguen existiendo y sus pruebas dan lo
mismo que antes (46 de 51).

### VM de Azure

No hace falta limpiar nada. Al desplegar, `seguridad-service` da de alta las 5 rutas en Neo4j y Mongo
crea la colección de encuentros al guardar el primero.
