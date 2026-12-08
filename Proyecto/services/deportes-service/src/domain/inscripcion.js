// Qué hace este archivo: revisa y limpia los datos del formulario con el que un
// estudiante se inscribe a un equipo (nombre, apellido, matrícula, carrera y
// semestre).
//
// Por qué lo creé: la app también va a revisar el formulario, pero alguien puede
// mandar datos directo al backend (por ejemplo con Postman) y saltársela. Aquí es
// donde de verdad se decide si los datos son válidos.
//
// Los mensajes van en inglés porque son los que ve el usuario en la app.

import { ConflictoDeNegocio, ErrorDeDominio } from './errors.js';

export const SEMESTRE_MINIMO = 1;
export const SEMESTRE_MAXIMO = 10;

const LARGO_MINIMO_NOMBRE = 2;
const LARGO_MAXIMO_NOMBRE = 50;

// \p{L} es cualquier letra, con acentos y ñ. Entre palabras dejo un espacio, un
// guion o un apóstrofo (García-López, O'Connor), pero no números ni símbolos.
const PATRON_NOMBRE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

// La misma regla que usa seguridad-service al registrar usuarios.
const PATRON_MATRICULA = /^\d{6,10}$/;

// Quita los espacios de las orillas y los repetidos ("  Ana   María " -> "Ana María").
// normalize junta la letra con su acento, porque algunos teclados los mandan
// separados y "José" no pasaría como puras letras.
function quitarEspacios(texto) {
  return texto.normalize('NFC').trim().replace(/\s+/g, ' ');
}

function limpiarTexto(valor, campo) {
  const limpio = typeof valor === 'string' ? quitarEspacios(valor) : '';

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
    throw new ErrorDeDominio('Student ID must be 6 to 10 digits.');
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

// Regresa la carrera como está escrita en académico. Limpio las dos porque una
// carrera guardada con un espacio de más nunca sería igual a la del formulario.
export function elegirCarrera(carrera, carrerasQueExisten) {
  const encontrada = carrerasQueExisten.find((nombre) => quitarEspacios(nombre) === carrera);
  if (!encontrada) throw new ErrorDeDominio('Please choose a career from the list.');
  return encontrada;
}

// La matrícula del formulario debe ser la de la cuenta con la que inició sesión.
export function validarMatriculaPropia(matricula, matriculaDeLaCuenta) {
  if (matricula !== matriculaDeLaCuenta?.trim()) {
    throw new ErrorDeDominio('Student ID does not match your account.');
  }
}

// Regresa los datos ya limpios, o lanza el error del primer campo que esté mal.
// Aquí solo reviso cómo están escritos. Que la carrera exista y que la matrícula
// sea la del estudiante hay que preguntárselo a otros servicios.
export function inscripcionDesdeFormulario({ nombre, apellido, matricula, carrera, semestre } = {}) {
  return {
    nombre: validarNombre(nombre, 'First name'),
    apellido: validarNombre(apellido, 'Last name'),
    matricula: validarMatricula(matricula),
    carrera: limpiarTexto(carrera, 'Career'),
    semestre: validarSemestre(semestre)
  };
}
