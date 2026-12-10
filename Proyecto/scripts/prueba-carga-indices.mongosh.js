// =====================================================================
// Prueba de carga para ver el efecto del índice { usuarioId: 1 }
// =====================================================================
// Cómo lo corro (con Docker arriba):
//   docker exec -i ulsa-mongodb mongosh -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" \
//     --authenticationDatabase admin --quiet < Proyecto/scripts/prueba-carga-indices.mongosh.js
//
// Por qué existe: en deportes.inscripciones casi no hay datos, y con un solo
// documento COLLSCAN e IXSCAN revisan lo mismo, así que no se nota el índice.
// Para que se vea la diferencia hago una copia de la colección con datos
// falsos en una base aparte, pruebas_indices, y NO toco la base deportes.
//
// Qué hace:
//  1. Crea pruebas_indices.inscripciones con los mismos índices que la real.
//  2. Mete 500 alumnos de prueba con 10 inscripciones cada uno (5,000 docs).
//     Si ya estaban, no los duplica, así lo puedo correr las veces que quiera.
//  3. Compara la consulta de "mis equipos" sin índice y con índice usando
//     explain("executionStats").
// =====================================================================

const pruebas = db.getSiblingDB('pruebas_indices');
const inscripciones = pruebas.inscripciones;

const TOTAL_ALUMNOS = 500;
const EQUIPOS_POR_ALUMNO = 10;

// ---------------------------------------------------------------------
// 1. Índices: los mismos que tiene la colección real en deportes-service
//    (src/infrastructure/mongoose-models.js)
// ---------------------------------------------------------------------
// El único { equipoId, usuarioId } es el que evita que un alumno se inscriba
// dos veces al mismo equipo; aquí además me sirve para no duplicar los datos
// de prueba si corro el script otra vez.
inscripciones.createIndex({ equipoId: 1, usuarioId: 1 }, { unique: true });
// Este es el índice que quiero medir: busca rápido los equipos de un alumno.
inscripciones.createIndex({ usuarioId: 1 });

// ---------------------------------------------------------------------
// 2. Datos de prueba con la misma forma que una inscripción real
// ---------------------------------------------------------------------
const carreras = [
  'Ingeniería en Software',
  'Ingeniería Civil',
  'Ingeniería Industrial',
  'Arquitectura',
  'Derecho',
  'Administración'
];

const operaciones = [];
for (let i = 1; i <= TOTAL_ALUMNOS; i++) {
  for (let e = 1; e <= EQUIPOS_POR_ALUMNO; e++) {
    const equipoId = `prueba-equipo-${e}`;
    const usuarioId = `prueba-usuario-${i}`;
    const ahora = new Date();
    // Uso upsert con $setOnInsert: si la inscripción ya existe no la cambia
    // ni la repite, y si no existe la crea. Por eso el script es repetible.
    operaciones.push({
      updateOne: {
        filter: { equipoId, usuarioId },
        update: {
          $setOnInsert: {
            posicion: '',
            equipoId,
            usuarioId,
            nombre: `Alumno Prueba ${i}`,
            apellido: 'Prueba',
            // Matrícula de 6 dígitos, que es la regla de la app (4 a 6 dígitos).
            matricula: String(900000 + i),
            carrera: carreras[i % carreras.length],
            semestre: (i % 9) + 1,
            createdAt: ahora,
            updatedAt: ahora
          }
        },
        upsert: true
      }
    });
  }
}

const resultado = inscripciones.bulkWrite(operaciones, { ordered: false });
print('\n=== Datos de prueba en pruebas_indices.inscripciones ===');
printjson({
  nuevos: resultado.upsertedCount,
  yaExistian: resultado.matchedCount,
  totalEnLaColeccion: inscripciones.countDocuments()
});

// ---------------------------------------------------------------------
// 3. Comparación con explain("executionStats")
// ---------------------------------------------------------------------
// Es la misma consulta de la app para "mis equipos": todas las inscripciones
// de un alumno. Tomo un alumno de en medio para que no sea el primero.
const filtro = { usuarioId: 'prueba-usuario-250' };

// Saco solo los datos que me sirven para comparar.
const resumen = (titulo, r) => {
  const plan = JSON.stringify(r.queryPlanner.winningPlan);
  const etapa = plan.includes('IXSCAN') ? 'IXSCAN' : plan.includes('COLLSCAN') ? 'COLLSCAN' : 'OTRA';
  print(`\n--- ${titulo} ---`);
  printjson({
    etapa,
    documentosRegresados: r.executionStats.nReturned,
    totalDocsExamined: r.executionStats.totalDocsExamined,
    totalKeysExamined: r.executionStats.totalKeysExamined,
    executionTimeMillis: r.executionStats.executionTimeMillis
  });
};

// Sin índice: con hint({ $natural: 1 }) obligo a MongoDB a leer toda la
// colección, que es lo que pasaría si el índice no existiera.
resumen(
  'Prueba de carga - Sin índice (COLLSCAN forzado)',
  inscripciones.find(filtro).hint({ $natural: 1 }).explain('executionStats')
);

// Con índice: MongoDB elige solo el índice { usuarioId: 1 }.
resumen(
  'Prueba de carga - Con índice { usuarioId: 1 }',
  inscripciones.find(filtro).explain('executionStats')
);

print('\nLo que debe verse: sin índice revisa los 5,000 documentos para regresar 10;');
print('con índice revisa solo las 10 llaves y los 10 documentos que regresa.');
