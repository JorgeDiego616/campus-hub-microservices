import assert from 'node:assert/strict';
import test from 'node:test';

import { createEventosUseCases } from '../src/application/eventos-use-cases.js';

const ahora = new Date('2026-12-08T18:00:00.000Z');
const creador = { id: 'gestor-1', rol: 'ENTRENADOR' };
const admin = { id: 'admin-1', rol: 'ADMIN' };
const ajeno = { id: 'gestor-2', rol: 'ENTRENADOR' };
const estudiante = { id: 'alumno-1', rol: 'ESTUDIANTE' };

function preparar() {
  const evento = {
    id: 'evt-1', titulo: 'Torneo', categoria: 'DEPORTIVO', sede: 'Cancha',
    fecha: '2026-12-20', horaInicio: '10:00', horaFin: '12:00', capacidad: 2,
    inscritos: 2, estado: 'ACTIVO', organizador: { nombre: 'Ana', matricula: '1', facultad: '' },
    creadoPor: creador.id, qrToken: 'qr-evento', validoHasta: new Date('2026-12-20T18:00:00.000Z'), creadoEn: ahora
  };
  const registro = {
    id: 'reg-1', eventoId: evento.id, usuarioId: estudiante.id, clavePortador: 'usuario:alumno-1',
    portador: { nombre: 'Eva', matricula: '2', facultad: '', email: null }, modo: 'PASE_DINAMICO',
    qrToken: 'qr-registro', estado: 'ACTIVO', registradoEn: ahora
  };
  let liberados = 0;
  const eventos = [];
  const repositorios = {
    eventoRepository: {
      async requireById(id) { return id === evento.id ? { ...evento } : null; },
      async actualizarDatos(_, cambios) { Object.assign(evento, cambios); return { ...evento }; },
      async cancelar(_, cuando) { if (evento.estado !== 'ACTIVO') return null; evento.estado = 'CANCELADO'; evento.canceladoEn = cuando; return { ...evento }; },
      async liberarLugar() { liberados += 1; }
    },
    registroEventoRepository: {
      async findByUsuario(id) { return id === estudiante.id ? [{ ...registro }] : []; },
      async cancelarPropio(id, usuarioId) {
        if (id !== registro.id || usuarioId !== estudiante.id || registro.estado !== 'ACTIVO') return null;
        registro.estado = 'CANCELADO'; return { ...registro };
      }
    }
  };
  const useCases = createEventosUseCases({
    repositories: repositorios,
    eventPublisher: { async publish(tipo, datos) { eventos.push({ tipo, datos }); } },
    ahora: () => new Date(ahora)
  });
  return { useCases, evento, eventos, liberados: () => liberados };
}

test('solo creador o ADMIN edita el evento y nunca baja capacidad bajo registros', async () => {
  const { useCases, evento } = preparar();
  const entrada = { id: evento.id, titulo: 'Torneo final', categoria: 'DEPORTIVO', sede: 'Estadio', fecha: '2026-12-21', horaInicio: '11:00', horaFin: '13:00', capacidad: 3 };
  const actualizado = await useCases.actualizarEvento(creador, entrada);
  assert.equal(actualizado.titulo, 'Torneo final');
  assert.equal(evento.capacidad, 3);
  await assert.rejects(() => useCases.actualizarEvento(ajeno, entrada), (error) => error.extensions?.code === 'FORBIDDEN');
  await assert.rejects(() => useCases.actualizarEvento(admin, { ...entrada, capacidad: 0 }), (error) => error.extensions?.code === 'BAD_USER_INPUT');
  await assert.rejects(() => useCases.actualizarEvento(admin, { ...entrada, capacidad: 1 }), /menor que los registros/);
});

test('cancelar el evento es idempotente y bloquea nuevos registros', async () => {
  const { useCases, evento, eventos } = preparar();
  assert.equal((await useCases.cancelarEvento(creador, evento.id)).estado, 'CANCELADO');
  assert.equal((await useCases.cancelarEvento(creador, evento.id)).estado, 'CANCELADO');
  assert.equal(eventos.filter(({ tipo }) => tipo === 'EVENTO_CANCELADO').length, 1);
  await assert.rejects(() => useCases.registrarAsistente(estudiante, { eventoId: evento.id, nombre: 'Eva', email: 'eva@example.test' }), /cancelado/);
});

test('un estudiante ve y cancela solamente su registro activo, liberando un lugar una vez', async () => {
  const { useCases, liberados } = preparar();
  assert.equal((await useCases.misRegistros(estudiante))[0].id, 'reg-1');
  assert.equal((await useCases.cancelarMiRegistro(estudiante, 'reg-1')).estado, 'CANCELADO');
  assert.equal(liberados(), 1);
  await assert.rejects(() => useCases.cancelarMiRegistro(estudiante, 'reg-1'), (error) => error.extensions?.code === 'NOT_FOUND');
});
