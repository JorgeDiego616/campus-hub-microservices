// =====================================================================
// Reporte de negocio + evidencia de índices con explain()
// =====================================================================
// Cómo lo corro (con Docker arriba):
//   docker exec -i ulsa-mongodb mongosh -u admin -p password123 \
//     --authenticationDatabase admin --quiet < Proyecto/scripts/reporte-ocupacion-equipos.mongosh.js
//
// Saca dos cosas:
//  1. Un reporte de ocupación de cada equipo y de qué carreras vienen sus
//     alumnos ($lookup + $project).
//  2. La comparación con explain("executionStats") de la misma consulta
//     sin índice (COLLSCAN) y con índice (IXSCAN).
// =====================================================================

const deportes = db.getSiblingDB('deportes');

// ---------------------------------------------------------------------
// 1. Reporte: ocupación de equipos por carrera
// ---------------------------------------------------------------------
// Las inscripciones guardan equipoId como texto y el _id del equipo es
// ObjectId, por eso primero lo paso a texto para poder hacer el $lookup.
// El $lookup usa el índice { equipoId: 1, usuarioId: 1 } de inscripciones,
// porque equipoId es el primer campo del índice compuesto.
const pipeline = [
  { $addFields: { idTexto: { $toString: '$_id' } } },
  {
    $lookup: {
      from: 'inscripciones',
      localField: 'idTexto',
      foreignField: 'equipoId',
      as: 'alumnos'
    }
  },
  // Los equipos que se crearon antes de que existieran los cupos no tienen el
  // campo cupo guardado, y al dividir entre él salía null. Por eso uso $ifNull
  // con 20, que es el mismo CUPO_POR_DEFECTO que usa deportes-service
  // (src/domain/cupo.js), así el reporte cuenta igual que la app.
  { $addFields: { cupo: { $ifNull: ['$cupo', 20] } } },
  {
    $project: {
      _id: 0,
      equipo: '$nombre',
      deporte: 1,
      categoria: 1,
      cupo: 1,
      inscritos: { $size: '$alumnos' },
      ocupacionPorcentaje: {
        $round: [{ $multiply: [{ $divide: [{ $size: '$alumnos' }, '$cupo'] }, 100] }, 1]
      },
      // Solo las carreras distintas, sin repetir.
      carreras: { $setUnion: ['$alumnos.carrera', []] }
    }
  },
  { $sort: { ocupacionPorcentaje: -1 } }
];

print('\n=== Reporte: ocupación de equipos por carrera ===');
printjson(deportes.equipos.aggregate(pipeline).toArray());

// ---------------------------------------------------------------------
// 2. Evidencia de índice con explain("executionStats")
// ---------------------------------------------------------------------
// Consulta real de la app: "mis equipos" busca las inscripciones de un
// alumno por usuarioId, que tiene su propio índice { usuarioId: 1 }.
const muestra = deportes.inscripciones.findOne({}, { usuarioId: 1 });

if (!muestra) {
  print('\nNo hay inscripciones todavía. Corre primero el seed (seed-local.mjs) o inscribe alumnos.');
} else {
  const filtro = { usuarioId: muestra.usuarioId };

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
    'Sin índice (COLLSCAN forzado)',
    deportes.inscripciones.find(filtro).hint({ $natural: 1 }).explain('executionStats')
  );

  // Con índice: MongoDB elige solo el índice { usuarioId: 1 }.
  resumen(
    'Con índice { usuarioId: 1 }',
    deportes.inscripciones.find(filtro).explain('executionStats')
  );

  print('\nLo que debe verse: con índice, totalDocsExamined baja a los documentos que');
  print('realmente regresa la consulta; sin índice, examina toda la colección.');
}
