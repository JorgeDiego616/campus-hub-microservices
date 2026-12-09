// Qué hace este archivo: edita y borra los periodos.
//
// Por qué lo creé: si alguien se equivocaba en el nombre o en las fechas, ya no se podía
// corregir desde la app.

import { assertCanManagePeriods } from '../domain/authorization.js';
import { Periodo } from '../domain/entities.js';
import { ConflictoDeNegocio, RecursoNoEncontrado } from '../domain/errors.js';

// Solo el día, para que la auditoría se lea fácil.
const dia = (fecha) => new Date(fecha).toISOString().slice(0, 10);
const resumen = ({ nombre, fechaInicio, fechaFin }) => ({ nombre, inicio: dia(fechaInicio), fin: dia(fechaFin) });

export class PeriodosUseCases {
  // enFila y auditar son los de PlanesUseCases. La fila tiene que ser la misma: si no,
  // alguien podría crear un plan en un periodo justo cuando otro lo está borrando.
  constructor({ repositories, enFila, auditar }) {
    this.periodos = repositories.periodos;
    this.enFila = enFila;
    this.auditar = auditar;
  }

  async exigirPeriodo(id) {
    const periodo = await this.periodos.findById(id);
    if (!periodo) throw new RecursoNoEncontrado('That period does not exist.');
    return periodo;
  }

  async actualizar(actor, id, input) {
    assertCanManagePeriods(actor);
    const { nombre, fechaInicio, fechaFin } = new Periodo(input);

    return this.enFila(async () => {
      const anterior = await this.exigirPeriodo(id);

      // Un examen siempre cae dentro de su periodo, así que no lo dejo afuera.
      if (await this.periodos.tieneExamenesFuera(id, fechaInicio, fechaFin)) {
        throw new ConflictoDeNegocio('This period has exams outside those dates.');
      }

      const guardado = await this.periodos.actualizarSinRepetir(id, { nombre, fechaInicio, fechaFin });
      if (!guardado) throw new ConflictoDeNegocio('That period already exists.');

      await this.auditar('PERIODO_ACTUALIZADO', actor, 'actualizarPeriodo', {
        periodo_id: id, antes: resumen(anterior), despues: resumen(guardado)
      });
      return guardado;
    });
  }

  // Solo si nada lo usa. Borrar también sus planes sería perder horarios por un descuido.
  async eliminar(actor, id) {
    assertCanManagePeriods(actor);

    return this.enFila(async () => {
      const periodo = await this.exigirPeriodo(id);

      const uso = await this.periodos.queLoUsa(id);
      if (uso) throw new ConflictoDeNegocio(`You cannot delete this period because it has ${uso}.`);

      await this.periodos.eliminar(id);
      await this.auditar('PERIODO_ELIMINADO', actor, 'eliminarPeriodo', { periodo_id: id, ...resumen(periodo) });
      return id;
    });
  }
}
