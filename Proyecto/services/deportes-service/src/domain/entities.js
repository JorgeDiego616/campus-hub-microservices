import { ErrorDeDominio } from './errors.js';

// Las reglas de negocio lanzan ErrorDeDominio (antes new Error) para que
// lleguen al cliente como BAD_USER_INPUT y no como error interno.

// Mismo catálogo que el enum de EquipoSchema (mongoose-models.js).
// Antes solo lo revisaba Mongoose al guardar: una categoría como "Prueba"
// tronaba con ValidationError, salía como error interno y en producción el
// usuario solo veía "Error interno del servidor.". Ahora lo valido aquí
// con un mensaje claro (igual que TIPOS_ESPACIO en mapa).
export const CATEGORIAS_EQUIPO = Object.freeze(['VARONIL', 'FEMENIL', 'MIXTO']);

// La foto es una liga, no un archivo. Pido https porque Android bloquea las
// imágenes por http y la tarjeta del equipo saldría sin foto.
function esLigaHttps(texto) {
  return URL.canParse(texto) && new URL(texto).protocol === 'https:';
}

// Entidad de Dominio (Modelo de Negocio Puro - DDD)
export class Equipo {
  constructor(id, nombre, deporte, categoria, practicas = [], entrenador = '', fotoUrl = '') {
    this.id = id;
    this.nombre = nombre;
    this.deporte = deporte;
    this.categoria = categoria;
    this.practicas = practicas;
    this.entrenador = entrenador;
    this.fotoUrl = fotoUrl;
  }

  // Se llama al crear y al editar un equipo. No lo pongo en el constructor
  // porque el constructor también se usa para reconstruir equipos que ya
  // existen (al registrar una práctica) y esos ya pasaron por aquí.
  validarDatos() {
    if (typeof this.nombre !== 'string' || !this.nombre.trim()) {
      throw new ErrorDeDominio('Team name is required.');
    }
    if (typeof this.deporte !== 'string' || !this.deporte.trim()) {
      throw new ErrorDeDominio('Team sport is required.');
    }
    if (!CATEGORIAS_EQUIPO.includes(this.categoria)) {
      throw new ErrorDeDominio(
        `Category must be one of: ${CATEGORIAS_EQUIPO.join(', ')}.`
      );
    }
    // La foto es opcional; solo la reviso si mandaron algo.
    if (this.fotoUrl && !esLigaHttps(this.fotoUrl)) {
      throw new ErrorDeDominio('The photo must be a link starting with https://.');
    }
  }

  // Lógica y reglas de negocio del dominio:
  // Un equipo no puede tener dos prácticas que se traslapen en el mismo horario.
  validarHorarioPractica(nuevaPractica) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nuevaPractica.fecha) || !Number.isFinite(Date.parse(`${nuevaPractica.fecha}T00:00:00Z`)) || new Date(`${nuevaPractica.fecha}T00:00:00Z`).toISOString().slice(0, 10) !== nuevaPractica.fecha || ![nuevaPractica.horaInicio, nuevaPractica.horaFin].every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new ErrorDeDominio('Fecha u horario de práctica inválidos.');
    const nuevoInicio = new Date(`${nuevaPractica.fecha}T${nuevaPractica.horaInicio}`);
    const nuevoFin = new Date(`${nuevaPractica.fecha}T${nuevaPractica.horaFin}`);

    if (nuevoFin <= nuevoInicio) {
      throw new ErrorDeDominio('The practice must end after it starts.');
    }

    const hayTraslape = this.practicas.some((practica) => {
      if (practica.fecha !== nuevaPractica.fecha) return false;
      const inicioExistente = new Date(`${practica.fecha}T${practica.horaInicio}`);
      const finExistente = new Date(`${practica.fecha}T${practica.horaFin}`);
      return nuevoInicio < finExistente && nuevoFin > inicioExistente;
    });

    if (hayTraslape) {
      throw new ErrorDeDominio(`${this.nombre} already has a practice that overlaps on that day.`);
    }
  }
}
