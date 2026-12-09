# Bootstrap del primer ADMIN local

Este procedimiento solo sirve para la instalación LOCAL. No se ejecuta al iniciar Seguridad y no debe ejecutarse contra Azure.

## Credenciales locales

Configura las variables solo en la sesión de terminal local (no las guardes en Git):

```powershell
$env:MONGODB_URI='mongodb://admin:password123@localhost:27018/seguridad?authSource=admin'
$env:NEO4J_URI='bolt://localhost:7688'
$env:NEO4J_USER='neo4j'
$env:NEO4J_PASSWORD='password123'
$env:LOCAL_BOOTSTRAP_CONFIRM='CREATE_LOCAL_ADMIN'
$env:BOOTSTRAP_ADMIN_EMAIL='admin.local@campus.test'
$env:BOOTSTRAP_ADMIN_PASSWORD='CAMBIAR_POR_UNA_CLAVE_LOCAL'
$env:BOOTSTRAP_ADMIN_MATRICULA='260001'
$env:BOOTSTRAP_ADMIN_NOMBRE='Admin'
$env:BOOTSTRAP_ADMIN_APELLIDO='Local'
```

## Simulación

La simulación valida URI, base, confirmación y credenciales sin conectarse ni escribir:

```powershell
$env:LOCAL_BOOTSTRAP_DRY_RUN='true'
node scripts/bootstrap-local-admin.js
Remove-Item Env:LOCAL_BOOTSTRAP_DRY_RUN
```

## Escritura confirmada

El script muestra la base, email y matrícula. Solo continúa cuando recibe `CREATE_LOCAL_ADMIN` (o cuando se usa explícitamente `LOCAL_BOOTSTRAP_NON_INTERACTIVE=true` junto con la confirmación).

```powershell
node scripts/bootstrap-local-admin.js
```

Si el email o la matrícula ya existen, termina sin cambiar el usuario ni su contraseña. Si crea el usuario, usa bcrypt, comprueba el rol ADMIN en Mongo, sincroniza el usuario mediante `upsertUserGraph` y verifica la relación `User-[:HAS_ROLE]->Role(ADMIN)` en Neo4j.

Después se puede iniciar sesión por el Gateway en `http://localhost:4000/graphql` con el email y contraseña configurados. Este bootstrap no crea estudiantes, noticias, productos, pedidos, horas ni datos deportivos.
