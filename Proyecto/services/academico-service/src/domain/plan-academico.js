// Qué hace este archivo: tiene las reglas de los planes académicos: qué datos llevan, que
// los horarios no se crucen, que las materias no se repitan y el límite por carrera.
//
// Por qué lo creé: son las reglas más importantes del plan y aquí no dependen de Mongo, así
// que las puedo probar todas rápido. Los mensajes van en inglés porque los ve el usuario.

import { ConflictoDeNegocio, ErrorDeDominio } from './errors.js';
import { FORMATO_HORA } from './horario.js';

// Cuántas materias puede llevar una carrera en un periodo. El 6 es solo el valor con el
// que se empieza; ADMIN y COORDINADOR lo pueden cambiar.
export const LIMITE_INICIAL = 6;
const LIMITE_MINIMO = 1;
const LIMITE_MAXIMO = 20;

const DIAS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function limpiarTexto(valor) {
  return typeof valor === 'string' ? valor.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
}

// Quita los ids repetidos y exige que venga al menos una carrera.
function limpiarCarreras(carreraIds) {
  const limpias = [...new Set((Array.isArray(carreraIds) ? carreraIds : []).map(String))];
  if (limpias.length === 0) throw new ErrorDeDominio('Choose at least one career.');
  return limpias;
}

// ---------------- Datos del plan ----------------

// Un plan junta una o varias carreras en un periodo.
export class PlanAcademico {
  constructor({ nombre, periodoId, carreraIds }) {
    const limpio = limpiarTexto(nombre);

    if (!limpio) throw new ErrorDeDominio('Plan name is required.');
    if (limpio.length < 3 || limpio.length > 80) throw new ErrorDeDominio('Plan name must be between 3 and 80 characters.');
    if (!periodoId) throw new ErrorDeDominio('Choose a period.');

    this.nombre = limpio;
    this.periodoId = String(periodoId);
    this.carreraIds = limpiarCarreras(carreraIds);
  }
}

// Una clase a la semana, por ejemplo lunes de 08:00 a 10:00.
export class BloqueHorario {
  constructor({ diaSemana, horaInicio, horaFin, aula = null }) {
    if (!Number.isInteger(diaSemana) || diaSemana < 1 || diaSemana > 7) {
      throw new ErrorDeDominio('Day must be a number from 1 (Monday) to 7 (Sunday).');
    }
    if (!FORMATO_HORA.test(horaInicio) || !FORMATO_HORA.test(horaFin)) {
      throw new ErrorDeDominio('Time must use the 24-hour format HH:mm.');
    }
    // Como siempre traen dos dígitos, comparar los textos es comparar las horas.
    if (horaFin <= horaInicio) throw new ErrorDeDominio('End time must be after start time.');

    this.diaSemana = diaSemana;
    this.horaInicio = horaInicio;
    this.horaFin = horaFin;
    this.aula = limpiarTexto(aula) || null;
  }

  // Si una clase termina a las 10:00 y la otra empieza a las 10:00, no se cruzan.
  seCruzaCon(otro) {
    return this.diaSemana === otro.diaSemana
      && this.horaInicio < otro.horaFin
      && otro.horaInicio < this.horaFin;
  }

  get texto() {
    return `${DIAS[this.diaSemana]} ${this.horaInicio}-${this.horaFin}`;
  }
}

// Una materia dentro del plan: quién la da, qué carreras la llevan y a qué horas.
export class MateriaDePlan {
  // carrerasDelPlan son los ids de las carreras que tiene el plan.
  constructor({ materiaId, profesorId, carreraIds, bloques }, carrerasDelPlan) {
    if (!materiaId) throw new ErrorDeDominio('Choose a subject.');
    if (!profesorId) throw new ErrorDeDominio('Choose a professor.');

    this.materiaId = String(materiaId);
    this.profesorId = String(profesorId);
    this.carreraIds = limpiarCarreras(carreraIds);

    const delPlan = new Set(carrerasDelPlan.map(String));
    if (!this.carreraIds.every((id) => delPlan.has(id))) {
      throw new ErrorDeDominio('All careers must belong to the plan.');
    }

    if (!Array.isArray(bloques) || bloques.length === 0) {
      throw new ErrorDeDominio('Add at least one class time.');
    }
    this.bloques = bloques.map((bloque) => new BloqueHorario(bloque));

    this.bloques.forEach((bloque, i) => {
      if (this.bloques.slice(i + 1).some((otro) => bloque.seCruzaCon(otro))) {
        throw new ErrorDeDominio(`This subject has two classes at the same time (${bloque.texto}).`);
      }
    });
  }
}

// ---------------- Que no se repita ni se cruce ----------------

// nueva es una MateriaDePlan. ocupadas son todas las clases que ya hay en el periodo, en
// este plan o en otros: { nombre, materiaId, profesorId, carreraIds, bloques }. Al editar
// hay que quitar de ahí la que se está editando, si no chocaría consigo misma.
export function asegurarSinCruces(nueva, ocupadas) {
  for (const otra of ocupadas) {
    const mismaCarrera = otra.carreraIds.some((id) => nueva.carreraIds.includes(String(id)));

    if (mismaCarrera && String(otra.materiaId) === nueva.materiaId) {
      throw new ConflictoDeNegocio(`${otra.nombre} is already in the schedule of one of these careers.`);
    }

    for (const bloque of nueva.bloques) {
      for (const ocupado of otra.bloques) {
        if (!bloque.seCruzaCon(ocupado)) continue;
        const cruce = `${otra.nombre}, ${new BloqueHorario(ocupado).texto}`;

        if (mismaCarrera) throw new ConflictoDeNegocio(`One of these careers already has a class at that time (${cruce}).`);
        if (String(otra.profesorId) === nueva.profesorId) {
          throw new ConflictoDeNegocio(`The professor already has a class at that time (${cruce}).`);
        }
        if (mismaAula(bloque.aula, ocupado.aula)) {
          throw new ConflictoDeNegocio(`The classroom is already taken at that time (${cruce}).`);
        }
      }
    }
  }
}

// "a-101" y "A-101" son el mismo salón. Si no pusieron salón, no hay con qué chocar.
function mismaAula(a, b) {
  const primera = limpiarTexto(a).toLowerCase();
  return primera !== '' && primera === limpiarTexto(b).toLowerCase();
}

// ---------------- Límite de materias ----------------

export function validarLimite(limite) {
  if (!Number.isInteger(limite) || limite < LIMITE_MINIMO || limite > LIMITE_MAXIMO) {
    throw new ErrorDeDominio(`The limit must be a whole number from ${LIMITE_MINIMO} to ${LIMITE_MAXIMO}.`);
  }
  return limite;
}

// Cuántas materias tiene cada carrera. Una materia compartida cuenta para todas las
// carreras que la llevan.
function contarPorCarrera(materias) {
  const conteo = new Map();
  for (const { carreraIds } of materias) {
    for (const id of carreraIds) conteo.set(String(id), (conteo.get(String(id)) ?? 0) + 1);
  }
  return conteo;
}

// materiasDelPeriodo son las MateriaDePlan ya guardadas, de todos los planes del periodo
// (y también sin la que se está editando).
export function asegurarLimite(nueva, materiasDelPeriodo, limite) {
  const conteo = contarPorCarrera(materiasDelPeriodo);

  if (nueva.carreraIds.some((id) => (conteo.get(id) ?? 0) >= limite)) {
    throw new ConflictoDeNegocio(`One of these careers already has ${limite} subjects, which is the limit.`);
  }
}

// Para no bajar el límite a 4 cuando una carrera ya lleva 5 en ese periodo.
export function asegurarQueAlcanza(limite, materiasDelPeriodo) {
  const mayor = Math.max(0, ...contarPorCarrera(materiasDelPeriodo).values());

  if (mayor > limite) {
    throw new ConflictoDeNegocio(`A career already has ${mayor} subjects. Remove some before lowering the limit.`);
  }
}
