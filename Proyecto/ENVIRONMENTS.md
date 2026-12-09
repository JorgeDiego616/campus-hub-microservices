# Entornos de Campus Hub

LOCAL y AZURE son entornos independientes. Nunca se deben reutilizar URLs, credenciales, bases de datos ni volúmenes entre ellos.

## LOCAL

1. Levanta únicamente la infraestructura local:

   `docker compose -f docker-compose.local.yml up -d`

2. Usa `.env.local.example` como plantilla para los microservicios y establece `INFRASTRUCTURE_MODE=local`.
3. El frontend usa `frontend-web/.env.local` con:

   `VITE_DATA_MODE=real`

   `VITE_API_URL=http://localhost:4000/graphql`

4. Las bases locales usan los volúmenes con prefijo `campus-hub-local_` y los puertos publicados por Compose.

## AZURE

1. No levantes `docker-compose.local.yml` para Azure.
2. Inyecta las variables desde la configuración segura de Azure/PM2/Caddy. Usa `.env.azure.example` solo como lista de nombres; no contiene secretos reales.
3. El frontend debe construirse con una copia segura de `frontend-web/.env.azure.example`, reemplazando `VITE_API_URL` por el Gateway de Azure:

   `npm run build`

4. Cada microservicio debe recibir sus propias URLs de Azure (`MONGODB_URI`, `REDIS_URL`, `NEO4J_URI`, `RABBITMQ_URL`, `SCYLLADB_*` y URLs internas). No debe apuntar a `localhost` ni a los puertos de Docker local.
5. Las bases, credenciales, volúmenes y colas de Azure permanecen fuera del Compose local. No se deben ejecutar seeds locales, migraciones ni comandos Docker contra Azure.

## Cambio controlado

- LOCAL → AZURE: detener el uso local, cambiar exclusivamente el conjunto de variables y reconstruir el frontend.
- AZURE → LOCAL: cargar las plantillas locales, arrancar Compose y reconstruir el frontend con `VITE_API_URL=http://localhost:4000/graphql`.
- No sobrescribir `.env.local` con valores Azure ni `.env` de Azure con valores locales.
