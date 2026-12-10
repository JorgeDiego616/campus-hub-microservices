# UlsaHub — Backend políglota de microservicios

Backend universitario con un API Gateway GraphQL (Apollo Federation) y cinco subgrafos en Node.js: seguridad, académico, deportes, mapa y auditoría. Los datos viven en el motor que mejor encaja con cada uso:

| Motor | Para qué lo uso |
| --- | --- |
| MongoDB 8.0 | Datos de negocio: usuarios, carreras, planes, horarios, equipos, eventos, partidos, noticias, espacios |
| Redis Stack 7.4 | Caché Cache-Aside y lista blanca de sesiones `session:<jti>` |
| Neo4j 5.26 | Grafo RBAC: roles, herencia, permisos, rutas y menú dinámico |
| RabbitMQ 3.13 | Cola durable de eventos de seguridad (fire-and-forget) |
| ScyllaDB 5.4 | Bitácora forense inmutable con TTL de 12 meses |

Guía detallada: [GUIA_CLONADO_Y_CONFIGURACION.md](GUIA_CLONADO_Y_CONFIGURACION.md).

## Requisitos

- Node.js 20 o superior
- Docker Desktop con Docker Compose
- Git

## Puesta en marcha

### 1. Levantar los motores

```bash
cd Docker
cp .env.example .env        # opcional: sin .env se usan las contraseñas de local
docker compose up -d
docker ps                   # esperar a que los 5 contenedores digan (healthy)
```

### 2. Variables de entorno

Copiar la plantilla en cada servicio y en el gateway. `Proyecto/.env.local.example` trae todas las URI de conexión (MongoDB, Redis, Neo4j, RabbitMQ, ScyllaDB), `JWT_SECRET` y los puertos.

```bash
cp Proyecto/gateway/.env.example Proyecto/gateway/.env
cp Proyecto/services/seguridad-service/.env.example Proyecto/services/seguridad-service/.env
# ...lo mismo en academico, deportes, mapa y auditoria
```

El `JWT_SECRET` debe ser el mismo en el gateway y en seguridad.

### 3. Dependencias

```bash
cd Proyecto/gateway && npm install
cd ../services/seguridad-service && npm install
# ...lo mismo en cada servicio
```

### 4. Scripts semilla

| Motor | Script | Cómo se corre |
| --- | --- | --- |
| Neo4j (Cypher) | `init-rbac.cql`: restricciones de unicidad, roles con `INHERITS`, permisos, rutas y menú | `docker cp init-rbac.cql ulsa-neo4j:/tmp/init-rbac.cql` y `docker exec ulsa-neo4j cypher-shell -u neo4j -p password123 -f /tmp/init-rbac.cql` |
| ScyllaDB (CQL) | `init-scylla.cql`: `CREATE KEYSPACE` y `CREATE TABLE` de la bitácora | `docker cp init-scylla.cql ulsa-scylladb:/tmp/init-scylla.cql` y `docker exec ulsa-scylladb cqlsh -f /tmp/init-scylla.cql` |
| MongoDB | `Proyecto/scripts/seed-local.mjs`: usuarios, equipos, noticias y datos académicos de prueba | Con todo encendido y las variables que pide (`LOCAL_SEED_CONFIRM`, `MONGODB_URI`, `GATEWAY_URL`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`): `node Proyecto/scripts/seed-local.mjs`. Los detalles están en [Proyecto/LOCAL_SEED.md](Proyecto/LOCAL_SEED.md) |

### 5. Arrancar los servicios

En este orden, cada uno en su terminal con `npm start`:

1. `seguridad-service` (4005)
2. `academico-service` (4004)
3. `deportes-service` (4001)
4. `mapa-service` (4002)
5. `auditoria-service` (4003, incluye el worker de RabbitMQ)
6. `gateway` (4000)

Apollo Sandbox: http://localhost:4000/graphql

## Pruebas de la defensa

| Escenario | Cómo se demuestra |
| --- | --- |
| Revocación de JWT | `login` → copiar token → `logout` → repetir una mutación con el mismo token: responde 401 |
| Bloqueo RBAC | Con un usuario ESTUDIANTE, ejecutar `registrarEquipo`: Neo4j lo bloquea con 403 antes de llegar a MongoDB |
| Cache-Aside | Ejecutar `espacios` dos veces: la consola de mapa muestra `MISS` (MongoDB) y luego `HIT` (Redis) con los milisegundos |
| Resiliencia | `docker stop ulsa-rabbitmq` y hacer `login`: el login sigue funcionando |
| Índices | Con los datos reales de `deportes`: `docker exec -i ulsa-mongodb mongosh -u admin -p password123 --authenticationDatabase admin --quiet < Proyecto/scripts/reporte-ocupacion-equipos.mongosh.js`. Prueba de carga: `docker exec -i ulsa-mongodb mongosh -u admin -p password123 --authenticationDatabase admin --quiet < Proyecto/scripts/prueba-carga-indices.mongosh.js`, que crea la base aparte `pruebas_indices` con 5,000 inscripciones de prueba (500 alumnos × 10) sin tocar los datos reales, no las duplica si se corre otra vez y compara COLLSCAN (revisa 5,000 documentos) contra IXSCAN con `{usuarioId: 1}` (revisa 10) |

## Pruebas automáticas

```bash
cd Proyecto/gateway && npm test
cd ../services/seguridad-service && npm test
```
