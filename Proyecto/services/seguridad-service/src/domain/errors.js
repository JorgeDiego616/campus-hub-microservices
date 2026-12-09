import { GraphQLError } from 'graphql';

// Error de regla de negocio (dato inválido, choque de horario, etc.).
//
// Antes el dominio lanzaba new Error(...) y Apollo lo mandaba como
// INTERNAL_SERVER_ERROR: la app no podía distinguir "escribiste mal la
// matrícula" de "se cayó el servidor". Y en producción, el Gateway oculta el
// mensaje de los INTERNAL_SERVER_ERROR, así que el usuario ni siquiera vería
// qué hizo mal. Con BAD_USER_INPUT el mensaje sí llega tal cual.
//
// No le pongo http.status (como sí tienen los 401/403) a propósito: si el
// subgrafo responde 400, el Gateway toma TODA la respuesta como fallida y
// envuelve el mensaje en "400: Bad Request". Con 200 + errors el Gateway
// pasa el error limpio y además conserva los demás campos que sí salieron.
//
// campo (opcional) le dice a la app en qué casilla del formulario poner el
// mensaje: student_id, first_name, last_name, email o password. Así no tiene que
// adivinarlo buscando palabras dentro del texto.
export class ErrorDeDominio extends GraphQLError {
  constructor(mensaje, campo) {
    super(mensaje, { extensions: { code: 'BAD_USER_INPUT', ...(campo ? { field: campo } : {}) } });
    this.name = 'ErrorDeDominio';
  }
}

export class NoEncontrado extends GraphQLError {
  constructor(mensaje) {
    super(mensaje, { extensions: { code: 'NOT_FOUND' } });
    this.name = 'NoEncontrado';
  }
}

// Falló una base de datos; se puede volver a intentar.
export class NoDisponible extends GraphQLError {
  constructor(mensaje) {
    super(mensaje, { extensions: { code: 'SERVICE_UNAVAILABLE' } });
    this.name = 'NoDisponible';
  }
}

// Alguien ya se registró con ese dato. Usa CONFLICT, igual que los repetidos de
// deportes y académico. Tampoco lleva http.status por lo que explico arriba.
export class DatoRepetido extends GraphQLError {
  constructor(mensaje, campo) {
    super(mensaje, { extensions: { code: 'CONFLICT', field: campo } });
    this.name = 'DatoRepetido';
  }
}
