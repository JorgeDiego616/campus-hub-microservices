// Qué hace este archivo: revisa y limpia los datos del formulario con el que un
// estudiante se inscribe a un equipo (nombre, apellido, matrícula, carrera y
// semestre).
//
// Por qué lo creé: la app también va a revisar el formulario, pero alguien puede
// mandar datos directo al backend (por ejemplo con Postman) y saltársela. Aquí es
// donde de verdad se decide si los datos son válidos.
//
// Los mensajes van en inglés porque son los que ve el usuario en la app.

import { ConflictoDeNegocio, ErrorDeDominio, RecursoNoEncontrado } from './errors.js';

export const SEMESTRE_MINIMO = 1;
export const SEMESTRE_MAXIMO = 10;

const LARGO_MINIMO_NOMBRE = 2;
const LARGO_MAXIMO_NOMBRE = 50;

// \p{L} es cualquier letra, con acentos y ñ. Entre palabras dejo un espacio, un
// guion o un apóstrofo (García-López, O'Connor), pero no números ni símbolos.
const PATRON_NOMBRE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

// La misma regla que usa seguridad-service al registrar usuarios. Antes era de 6 a 10,
// pero seguridad y el web ya piden de 4 a 6; si no la cambio aquí, alguien con 4 o 5
// dígitos se registra bien y luego no se puede inscribir a ningún equipo.
const PATRON_MATRICULA = /^\d{4,6}$/;

// Quita los espacios de las orillas y los repetidos ("  Ana   María " -> "Ana María").
// normalize junta la letra con su acento, porque algunos teclados los mandan
// separados y "José" no pasaría como puras letras.
function limpiarTexto(valor, campo) {
  const limpio = typeof valor === 'string'
    ? valor.normalize('NFC').trim().replace(/\s+/g, ' ')
    : '';

  if (!limpio) throw new ErrorDeDominio(`${campo} is required.`);
  return limpio;
}

function validarNombre(valor, campo) {
  const nombre = limpiarTexto(valor, campo);

  if (nombre.length < LARGO_MINIMO_NOMBRE || nombre.length > LARGO_MAXIMO_NOMBRE) {
    throw new ErrorDeDominio(
      `${campo} must be between ${LARGO_MINIMO_NOMBRE} and ${LARGO_MAXIMO_NOMBRE} characters.`
    );
  }
  if (!PATRON_NOMBRE.test(nombre)) {
    throw new ErrorDeDominio(`${campo} can only contain letters.`);
  }
  return nombre;
}

function validarMatricula(valor) {
  const matricula = limpiarTexto(valor, 'Student ID');

  if (!PATRON_MATRICULA.test(matricula)) {
    throw new ErrorDeDominio('Student ID must be 4 to 6 digits.');
  }
  return matricula;
}

function validarSemestre(semestre) {
  if (!Number.isInteger(semestre) || semestre < SEMESTRE_MINIMO || semestre > SEMESTRE_MAXIMO) {
    throw new ErrorDeDominio(
      `Semester must be a whole number between ${SEMESTRE_MINIMO} and ${SEMESTRE_MAXIMO}.`
    );
  }
  return semestre;
}

export function yaInscrito() {
  return new ConflictoDeNegocio('You are already enrolled in this team.');
}

export function carreraNoExiste() {
  return new ErrorDeDominio('Please choose a career from the list.');
}

export function noInscrito() {
  return new RecursoNoEncontrado('You are not enrolled in this team.');
}

// Estos tres son para cuando un ADMIN o COORDINADOR inscribe a otro alumno. Los hice
// aparte porque los de arriba hablan de "you" (el propio estudiante) y aquí el que
// lee el error es el gestor, no el alumno.
export function alumnoYaInscrito() {
  return new ConflictoDeNegocio('The student is already enrolled in this team.');
}

export function alumnoNoInscrito() {
  return new RecursoNoEncontrado('The student is not enrolled in this team.');
}

export function alumnoNoExiste() {
  return new RecursoNoEncontrado('The student does not exist or is not active.');
}

// Igual que validarMatriculaPropia, pero contra la cuenta del alumno que se inscribe,
// para que el gestor no meta a alguien con la matrícula de otro.
export function validarMatriculaDelAlumno(matricula, matriculaDelAlumno) {
  if (matricula !== matriculaDelAlumno?.trim()) {
    throw new ErrorDeDominio("Student ID does not match the student's account.");
  }
}

// La matrícula del formulario debe ser la de la cuenta con la que inició sesión.
export function validarMatriculaPropia(matricula, matriculaDeLaCuenta) {
  if (matricula !== matriculaDeLaCuenta?.trim()) {
    throw new ErrorDeDominio('Student ID does not match your account.');
  }
}

// Regresa los datos ya limpios, o lanza el error del primer campo que esté mal.
// Que la carrera exista y que la matrícula sea la del estudiante se revisa después,
// porque hay que preguntárselo a otros servicios.
export function inscripcionDesdeFormulario({ nombre, apellido, matricula, carrera, semestre } = {}) {
  return {
    nombre: validarNombre(nombre, 'First name'),
    apellido: validarNombre(apellido, 'Last name'),
    matricula: validarMatricula(matricula),
    carrera: limpiarTexto(carrera, 'Career'),
    semestre: validarSemestre(semestre)
  };
}
