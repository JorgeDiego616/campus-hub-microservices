# Seed local (no ejecutado)

El script `scripts/seed-local.mjs` solo acepta MongoDB `localhost:27018`, base `seguridad`, Gateway local y `LOCAL_SEED_CONFIRM=CREATE_LOCAL_SEED`. Las credenciales se proporcionan por variables de entorno; no se guardan en el repositorio. `LOCAL_SEED_DRY_RUN=true` valida sin escribir.

Antes de autorizar su ejecución deben completarse las operaciones idempotentes GraphQL usando el ADMIN existente: `registrarUsuario` para COORDINADOR/PROFESOR/ESTUDIANTE, `crearNoticia` + `cambiarEstadoNoticia`, `guardarProducto`, `crearPeriodo`/`asignarBeneficiarioBeca`/`registrarHorasBecarias`, `registrarEquipo`, `crearTorneo`, `registrarParticipanteTorneo`, `crearPartido` y `registrarResultado`, además de las nuevas mutaciones de Actividad. Se consulta cada ID antes de crear. No se crea ENTRENADOR (y BECARIO ya no existe como rol); la asignación de entrenador requiere un ID ENTRENADOR preexistente y autorización separada. Los pedidos no se insertan en el seed.

Ejemplo posterior (no ejecutar ahora): `LOCAL_SEED_CONFIRM=CREATE_LOCAL_SEED MONGODB_URI=mongodb://localhost:27018/seguridad GATEWAY_URL=http://localhost:4000/graphql SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... node scripts/seed-local.mjs`.
