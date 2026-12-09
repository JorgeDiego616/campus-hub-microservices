// Qué hace este archivo: crea en Neo4j un nodo por cada permiso.
//
// Por qué lo creé: cada coordinador se une a los suyos con (:User)-[:HAS_PERMISSION]->(:Permission),
// y el Gateway revisa Neo4j antes de dejar pasar una mutación.
import { Permisos } from '../domain/permisos.js';

export async function seedPermissions(driver) {
  const session = driver.session();
  try {
    await session.executeWrite((tx) =>
      tx.run(
        `UNWIND $nombres AS nombre
         MERGE (:Permission {name: nombre})`,
        { nombres: Object.values(Permisos) }
      )
    );
  } finally {
    await session.close();
  }
}
