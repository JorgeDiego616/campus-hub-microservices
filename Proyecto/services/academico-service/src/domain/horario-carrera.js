// Qué hace este archivo: ordena las clases de una carrera por día y hora, y elige qué periodo
// mostrar si no piden uno.
//
// Por qué lo creé: para que Android reciba el horario ya ordenado y solo tenga que pintarlo.

const UN_DIA_MS = 24 * 60 * 60 * 1000;
const ENTRE_SEMANA = [1, 2, 3, 4, 5];
const FIN_DE_SEMANA = [6, 7];

// fechaFin se guarda a las 00:00, y el último día todavía cuenta: por eso le sumo un día.
export function yaTermino(periodo, ahora) {
  return new Date(periodo.fechaFin).getTime() + UN_DIA_MS <= ahora.getTime();
}

// El que está en curso; si no hay, el próximo; y si tampoco, el último que terminó.
// Regresa null si no hay ningún periodo.
export function elegirPeriodo(periodos, ahora) {
  const porInicio = [...periodos].sort((a, b) => new Date(a.fechaInicio) - new Date(b.fechaInicio));
  const vigentes = porInicio.filter((periodo) => !yaTermino(periodo, ahora));
  if (vigentes.length > 0) return vigentes[0];

  return porInicio.sort((a, b) => new Date(b.fechaFin) - new Date(a.fechaFin))[0] ?? null;
}

// De lunes a viernes salen siempre, aunque no haya clases, para que la tabla de la app no
// cambie de forma. Sábado y domingo solo si hay clases.
export function ordenarPorDia(clases) {
  return [...ENTRE_SEMANA, ...FIN_DE_SEMANA]
    .map((diaSemana) => ({
      diaSemana,
      clases: clases
        .filter((clase) => clase.diaSemana === diaSemana)
        .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio))
    }))
    .filter(({ diaSemana, clases: delDia }) => ENTRE_SEMANA.includes(diaSemana) || delDia.length > 0);
}
