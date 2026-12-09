const ROLES = [
  { name: 'ADMIN', level: 1, description: 'Administrador del campus' },
  { name: 'PROFESOR', level: 2, description: 'Docente' },
  { name: 'ENTRENADOR', level: 2, description: 'Entrenador deportivo' },
  { name: 'COORDINADOR', level: 2, description: 'Coordinador de actividades' },
  // Aquí estaba BECARIO (coordinador de becas). Lo quité: las becas ahora las
  // maneja COORDINADOR, así que ya no hace falta un rol aparte.
  { name: 'ESTUDIANTE', level: 3, description: 'Alumno regular' }
];

const INHERITS = [
  ['ADMIN', 'PROFESOR'],
  ['ADMIN', 'ENTRENADOR'],
  ['ADMIN', 'COORDINADOR'],
  ['PROFESOR', 'ESTUDIANTE'],
  ['ENTRENADOR', 'ESTUDIANTE'],
  ['COORDINADOR', 'ESTUDIANTE'],
];

export async function seedRoleHierarchy(driver) {
  const session = driver.session();
  try {
    await session.executeWrite(async (tx) => {
      for (const role of ROLES) {
        await tx.run(
          `MERGE (r:Role {name: $name})
           SET r.description = $description, r.level = $level`,
          role
        );
      }

      for (const [superior, inferior] of INHERITS) {
        await tx.run(
          `MATCH (s:Role {name: $superior})
           MATCH (i:Role {name: $inferior})
           MERGE (s)-[:INHERITS]->(i)`,
          { superior, inferior }
        );
      }
    });
  } finally {
    await session.close();
  }
}
