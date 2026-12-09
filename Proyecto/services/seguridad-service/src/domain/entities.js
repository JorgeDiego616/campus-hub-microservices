import { DatoRepetido, ErrorDeDominio } from './errors.js';

// Las reglas de negocio lanzan ErrorDeDominio (antes new Error) para que
// lleguen al cliente como BAD_USER_INPUT y no como error interno.

// Entidad de Dominio (Modelo de Negocio Puro - DDD)

// Roles que se crean automáticamente al arrancar el servicio.
export const ROLES_POR_DEFECTO = ['ESTUDIANTE', 'ENTRENADOR', 'PROFESOR', 'COORDINADOR', 'ADMIN'];

// Mismo mínimo que pide la app Android en RegisterViewModel (password.length < 6).
export const PASSWORD_MIN_LENGTH = 6;

// Guardo y busco el email siempre en minúsculas y sin espacios. Antes
// "Ana@Test.com" y "ana@test.com" contaban como dos usuarios distintos y el
// login fallaba si la persona escribía una mayúscula diferente.
export function normalizarEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

const LARGO_MINIMO_NOMBRE = 2;
const LARGO_MAXIMO_NOMBRE = 50;

// \p{L} es cualquier letra, con acentos y ñ. Entre palabras dejo un espacio, un
// guion o un apóstrofo (García-López, O'Connor), pero no números ni símbolos. Es
// la misma regla que usa deportes-service en la inscripción a equipos: si fueran
// distintas, alguien podría registrarse con un nombre que luego no le aceptan.
const PATRON_NOMBRE = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

// Sirve para el nombre y para el apellido. Regresa el texto ya limpio
// ("  Ana   María " -> "Ana María"). normalize junta la letra con su acento,
// porque algunos teclados los mandan separados.
// Los mensajes van en inglés porque son los que ve el usuario en la app.
// etiqueta es lo que lee el usuario; campo es para la app (ver errors.js).
function limpiarNombre(valor, etiqueta, campo) {
  const limpio = typeof valor === 'string'
    ? valor.normalize('NFC').trim().replace(/\s+/g, ' ')
    : '';

  if (!limpio) throw new ErrorDeDominio(`${etiqueta} is required.`, campo);

  if (limpio.length < LARGO_MINIMO_NOMBRE || limpio.length > LARGO_MAXIMO_NOMBRE) {
    throw new ErrorDeDominio(
      `${etiqueta} must be between ${LARGO_MINIMO_NOMBRE} and ${LARGO_MAXIMO_NOMBRE} characters.`,
      campo
    );
  }
  if (!PATRON_NOMBRE.test(limpio)) {
    throw new ErrorDeDominio(`${etiqueta} can only contain letters.`, campo);
  }
  return limpio;
}

// Antes decía "Ya existe un usuario con esa matrícula o email" y no se sabía cuál
// de los dos cambiar. Recibe el nombre del dato que se repitió.
export function usuarioRepetido(dato) {
  return dato === 'matricula'
    ? new DatoRepetido('This student ID is already registered.', 'student_id')
    : new DatoRepetido('This email is already registered.', 'email');
}

// Para mostrarlo en una lista. Los usuarios viejos no tienen apellido y sin el
// trim les quedaría un espacio al final.
export function nombreCompleto({ nombre, apellido }) {
  return `${nombre} ${apellido ?? ''}`.trim();
}

export class Usuario {
  // apellido va al final para no mover los demás datos de lugar.
  constructor(id, matricula, nombre, email, rol, apellido = '') {
    this.id = id;
    this.matricula = matricula;
    this.nombre = nombre;
    this.email = email;
    this.rol = rol;
    this.apellido = apellido;
  }

  // Antes solo revisaba que no viniera vacío y aceptaba "123" o "@@@".
  validarNombre() {
    this.nombre = limpiarNombre(this.nombre, 'First name', 'first_name');
  }

  validarApellido() {
    this.apellido = limpiarNombre(this.apellido, 'Last name', 'last_name');
  }

  // Regla de negocio: formato básico de correo (algo@algo.algo).
  // No es perfecto a propósito; solo evita basura como "" o "hola".
  validarEmail() {
    const formatoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email);
    if (!formatoValido) {
      throw new ErrorDeDominio('Email is not valid.', 'email');
    }
  }

  // La contraseña no vive en la entidad (solo guardamos el hash), por eso
  // esta validación es estática: se revisa antes de hacer el hash.
  static validarPassword(password) {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
      throw new ErrorDeDominio(`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`, 'password');
    }
  }

  // Regla de negocio: la matrícula debe tener entre 4 y 6 dígitos numéricos.
  // Ojo: deportes-service (inscripcion.js) y la app Android validan lo mismo; si cambio
  // esto, tengo que cambiarlo en los tres lados.
  validarMatricula() {
    const formatoValido = /^\d{4,6}$/.test(this.matricula);
    if (!formatoValido) {
      throw new ErrorDeDominio('Student ID must be 4 to 6 digits.', 'student_id');
    }
  }

  // Regla de negocio: el rol debe tener un formato válido.
  // Que exista en el sistema se verifica contra la base de datos.
  validarRol() {
    const formatoValido = /^[A-ZÁÉÍÓÚÑ0-9_]{3,30}$/.test(this.rol);
    if (!formatoValido) {
      throw new ErrorDeDominio("El rol debe tener entre 3 y 30 caracteres: letras, números o guion bajo.");
    }
  }
}
