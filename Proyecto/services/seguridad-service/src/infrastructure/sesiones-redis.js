// Qué hace este archivo: cierra todas las sesiones de un usuario.
//
// Por qué lo creé: el rol va dentro del token. Si a un ADMIN le quitan el rol, su token
// viejo seguiría diciendo ADMIN hasta por una hora. Así tiene que volver a entrar.
export async function cerrarSesionesDe(redisClient, userId) {
  let cerradas = 0;

  for await (const encontradas of redisClient.scanIterator({ MATCH: 'session:*', COUNT: 100 })) {
    for (const clave of [encontradas].flat()) {
      const sesion = await redisClient.get(clave);
      // Puede ser null si venció justo ahora.
      if (sesion && JSON.parse(sesion).userId === userId) {
        await redisClient.del(clave);
        cerradas += 1;
      }
    }
  }

  return cerradas;
}
