-- =====================================================================
-- Esquema de ScyllaDB para la auditoría forense de UlsaHub
-- =====================================================================
-- Es el mismo esquema que crea auditoria-service al arrancar, pero aquí
-- lo dejo en un archivo aparte para poder crearlo a mano y revisarlo.
--
-- Cómo lo corro:
--   docker cp init-scylla.cql ulsa-scylladb:/tmp/init-scylla.cql
--   docker exec ulsa-scylladb cqlsh -f /tmp/init-scylla.cql
--
-- Diseño Query-First: primero pensé la pregunta y luego la tabla.
-- Pregunta forense: "¿qué eventos de tipo X pasaron el día D,
-- del más reciente al más viejo?"
-- =====================================================================

-- SimpleStrategy con factor 1 porque en local solo tengo un nodo.
-- En un clúster real usaría NetworkTopologyStrategy con factor 3.
CREATE KEYSPACE IF NOT EXISTS auditoria
  WITH replication = {
    'class': 'SimpleStrategy',
    'replication_factor': 1
  };

USE auditoria;

-- Tabla principal de la bitácora.
-- - Partition Key compuesta (fecha_dia, tipo_evento): cada día y tipo de
--   evento vive en su propia partición. Así un ataque de LOGIN_FAILED no
--   llena la partición de los demás eventos del día (evito Hot Partitions).
-- - Clustering Keys (timestamp DESC, evento_id DESC): dentro de la partición
--   los eventos quedan ordenados en disco, lo más nuevo primero.
-- - evento_id es timeuuid: trae el tiempo adentro y nunca se repite,
--   aunque dos eventos caigan en el mismo milisegundo.
-- - default_time_to_live = 31536000 s (12 meses): los registros expiran solos.
CREATE TABLE IF NOT EXISTS logs_eventos (
  fecha_dia   text,
  tipo_evento text,
  timestamp   timestamp,
  evento_id   timeuuid,
  usuario_id  text,
  ip_origen   text,
  severidad   text,
  detalle     text,
  PRIMARY KEY ((fecha_dia, tipo_evento), timestamp, evento_id)
) WITH CLUSTERING ORDER BY (timestamp DESC, evento_id DESC)
  AND default_time_to_live = 31536000;

-- Tabla de apoyo: como la partición pide el tipo de evento, necesito saber
-- qué tipos hubo en un día para consultarlos todos sin un SELECT sin WHERE
-- (que recorrería todo el clúster).
CREATE TABLE IF NOT EXISTS tipos_evento_por_dia (
  fecha_dia   text,
  tipo_evento text,
  PRIMARY KEY (fecha_dia, tipo_evento)
) WITH default_time_to_live = 31536000;

-- Consulta forense de ejemplo (siempre con la Partition Key completa):
-- SELECT timestamp, evento_id, usuario_id, ip_origen, detalle
--   FROM logs_eventos
--  WHERE fecha_dia = '2026-12-09' AND tipo_evento = 'LOGIN_FAILED'
--  LIMIT 50;
