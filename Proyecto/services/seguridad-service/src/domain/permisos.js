// Qué hace este archivo: dice qué permisos existen y quién puede tenerlos.
//
// Por qué lo creé: antes cualquier COORDINADOR manejaba todo. Ahora el ADMIN decide si
// maneja deportes, académico o los dos.

export const Permisos = Object.freeze({
  DEPORTES: 'DEPORTES',
  ACADEMICO: 'ACADEMICO'
});

export const ROL_CON_PERMISOS = 'COORDINADOR';

// Lo que tiene guardado. Los demás roles no usan permisos: el ADMIN puede todo y al resto
// le basta su rol. Por eso, si alguien ya no es COORDINADOR, lo que tenga guardado no cuenta.
// Los usuarios viejos no tienen el campo, así que empiezan sin permisos.
export function permisosDe({ rol, permisos }) {
  if (rol !== ROL_CON_PERMISOS) return [];
  return Object.values(Permisos).filter((permiso) => permisos?.includes(permiso));
}

// Lo que puede manejar. El ADMIN no tiene nada guardado, pero puede todo.
export function loQueManeja(usuario) {
  return usuario.rol === 'ADMIN' ? Object.values(Permisos) : permisosDe(usuario);
}
