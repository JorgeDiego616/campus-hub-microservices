// Qué hace este archivo: lista a los coordinadores y les da o les quita permisos.
//
// Por qué lo creé: index.js ya es muy largo, y aquí lo puedo probar sin prender las bases.
import { assertPuedeDarPermisos, requireActor } from '../domain/authorization.js';
import { nombreCompleto } from '../domain/entities.js';
import { NoDisponible, NoEncontrado } from '../domain/errors.js';
import { ROL_CON_PERMISOS, loQueManeja, permisosDe } from '../domain/permisos.js';

function aCoordinador(doc) {
  return { id: doc._id.toString(), nombre: nombreCompleto(doc), permisos: permisosDe(doc) };
}

export class CoordinadoresUseCases {
  #fila = Promise.resolve();

  // repositorio guarda en MongoDB y copiarANeo4j pasa los permisos a Neo4j.
  constructor({ repositorio, copiarANeo4j }) {
    this.repositorio = repositorio;
    this.copiarANeo4j = copiarANeo4j;
  }

  async listar(actor) {
    assertPuedeDarPermisos(actor);
    return (await this.repositorio.listar()).map(aCoordinador);
  }

  // Los leo de MongoDB y no del token, para que un cambio aplique al momento.
  async misPermisos(actor) {
    requireActor(actor);
    const usuario = await this.repositorio.buscar(actor.id);
    return usuario ? loQueManeja(usuario) : [];
  }

  // El mismo actor con sus permisos, para las reglas que los piden.
  async conPermisos(actor) {
    return actor ? { ...actor, permisos: await this.misPermisos(actor) } : actor;
  }

  // La lista que llega reemplaza a la anterior; vacía le quita todo. auditar recibe qué
  // cambió, y viene de afuera porque necesita los datos de la petición (la IP).
  async cambiarPermisos(actor, id, permisos, auditar) {
    assertPuedeDarPermisos(actor);
    const nuevos = permisosDe({ rol: ROL_CON_PERMISOS, permisos });
    return this.#enFila(() => this.#cambiar(id, nuevos, auditar));
  }

  async #cambiar(id, nuevos, auditar) {
    const antes = await this.repositorio.cambiarPermisos(id, nuevos);
    if (!antes) throw new NoEncontrado('That coordinator does not exist.');

    const anteriores = permisosDe(antes);
    const coordinador = { _id: antes._id, nombre: antes.nombre, apellido: antes.apellido, rol: antes.rol, permisos: nuevos };

    try {
      await this.copiarANeo4j(coordinador);
    } catch (error) {
      // El Gateway revisa Neo4j: si ahí no se guardó, tampoco lo dejo en MongoDB.
      console.error('No se pudieron copiar los permisos a Neo4j:', error.message);
      await this.repositorio.cambiarPermisos(id, anteriores);
      throw new NoDisponible("We couldn't save the permissions. Try again later.");
    }

    // Si quedó igual, no lleno la auditoría de cambios que no pasaron.
    if (anteriores.join() !== nuevos.join()) {
      auditar({ usuarioAfectado: coordinador._id.toString(), anteriores, nuevos });
    }

    return aCoordinador(coordinador);
  }

  // Un cambio a la vez. Si dos ADMIN guardan al mismo tiempo, MongoDB podría quedarse
  // con lo de uno y Neo4j con lo del otro.
  #enFila(tarea) {
    const turno = this.#fila.then(tarea);
    this.#fila = turno.catch(() => {});
    return turno;
  }
}
