// Qué hace este archivo: saca la lista de carreras del formulario de inscripción y
// crea carreras nuevas.
//
// Por qué lo creé: para que el ADMIN o el COORDINADOR agreguen carreras desde la app,
// sin tener que cambiar el código y volver a subir el backend.

import { CARRERAS_INICIALES, carreraRepetida, validarNombreCarrera } from '../domain/carrera.js';
import { datosAuditoria } from './sports-use-cases.js';

export function createCarrerasUseCases({ repositories, eventPublisher }) {
  const { carreraRepository } = repositories;

  async function listarCarreras() {
    return carreraRepository.findAll();
  }

  async function crearCarrera(actor, nombre) {
    const creada = await carreraRepository.create(validarNombreCarrera(nombre));
    if (!creada) throw carreraRepetida();

    await eventPublisher.publish('CARRERA_DE_INSCRIPCION_CREADA', {
      ...datosAuditoria(actor),
      operacion: 'crearCarreraDeInscripcion',
      nombre: creada
    });

    return creada;
  }

  // Se llama al prender el servicio. Solo guarda las iniciales si no hay ninguna, así
  // en la nube también aparecen sin tener que hacer nada a mano.
  async function sembrarCarreras() {
    if ((await carreraRepository.findAll()).length > 0) return;
    for (const nombre of CARRERAS_INICIALES) await carreraRepository.create(nombre);
    console.log('🎓 Carreras iniciales guardadas.');
  }

  return { listarCarreras, crearCarrera, sembrarCarreras };
}
