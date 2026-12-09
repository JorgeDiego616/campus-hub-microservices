// Qué hace este archivo: prueba el escaneo de los QR en la entrada: quién puede escanear y
// qué pases pasan. No prende Mongo.
//
// Por qué lo creé: si esto falla, alguien entra sin pase o se queda afuera con uno bueno.

import assert from 'node:assert/strict';
import test from 'node:test';

import { createAccesoUseCases } from '../src/application/acceso-use-cases.js';

const profe = { id: 'p-1', rol: 'PROFESOR' };
const fecha = (texto) => new Date(`2027-03-10T${texto}:00-06:00`); // hora de CDMX

const eventoBase = {
  id: 'ev-1', fecha: '2027-03-10', horaInicio: '18:00', horaFin: '20:00', qrToken: 'token-del-evento',
  puertaEntrada: 'Puerta principal', validoHasta: fecha('20:00'), creadoPor: 'p-1'
};
const paseBase = {
  id: 'r-1', eventoId: 'ev-1', portador: { nombre: 'Ana' }, modo: 'EVENTO_ESTATICO', qrToken: 'token-de-ana',
  qrExpiraEn: null, estado: 'ACTIVO', usadoEn: null, validoHasta: fecha('20:00')
};

// Un evento con un pase. hora es qué hora es al escanear.
function preparar({ hora = '18:05', pase = {}, antesDeMarcar = () => {} } = {}) {
  const registro = { ...paseBase, ...pase };
  const eventos = [];
  const casos = createAccesoUseCases({
    repositories: {
      eventoRepository: { findById: async (id) => (id === 'ev-1' ? eventoBase : null) },
      registroEventoRepository: {
        findByToken: async (token) => (token === registro.qrToken ? { ...registro } : null),
        async marcarUsado(id, token, usadoEn, usadoEnPuerta) {
          antesDeMarcar(registro);
          if (registro.estado !== 'ACTIVO' || registro.qrToken !== token) return null;
          return { ...Object.assign(registro, { estado: 'USADO', usadoEn, usadoEnPuerta }) };
        }
      }
    },
    eventPublisher: { async publish(evento, payload) { eventos.push({ evento, payload }); } },
    ahora: () => fecha(hora)
  });
  const escanear = (token = 'token-de-ana', actor = profe, eventoId = 'ev-1') => casos.registrarAcceso(actor, { eventoId, token });
  return { escanear, registro, eventos };
}

const falla = (codigo, texto) => (error) => error.extensions?.code === codigo && texto.test(error.message);

test('un pase bueno entra y queda marcado', async () => {
  const { escanear, registro, eventos } = preparar();

  assert.deepEqual(await escanear(' token-de-ana '), {
    registroId: 'r-1', nombreAsistente: 'Ana', entroEn: fecha('18:05').toISOString(), puerta: 'Puerta principal'
  });
  assert.equal(registro.estado, 'USADO');
  assert.deepEqual(eventos.map(({ evento, payload }) => [evento, payload.registroId]), [['QR_ACEPTADO', 'r-1']]);
});

test('solo entra una vez, y dice a qué hora se usó', async () => {
  const { escanear, eventos } = preparar();
  await escanear();

  await assert.rejects(escanear(), falla('CONFLICT', /already used on 2027-03-10 at 18:05/));
  assert.equal(eventos[1].payload.motivo, 'YA_USADO');
});

test('si dos lo escanean a la vez, solo entra uno', async () => {
  const { escanear } = preparar();
  const resultados = await Promise.allSettled([escanear(), escanear(), escanear()]);
  assert.equal(resultados.filter(({ status }) => status === 'fulfilled').length, 1);
});

test('si el pase se renueva justo al escanearlo, no pasa', async () => {
  const { escanear } = preparar({ antesDeMarcar: (registro) => { registro.qrToken = 'otro'; } });
  await assert.rejects(escanear(), falla('NOT_FOUND', /not valid/));
});

test('se entra desde una hora antes y hasta que termina', async () => {
  await assert.rejects(preparar({ hora: '16:59' }).escanear(), falla('CONFLICT', /opens on 2027-03-10 at 17:00/));
  await preparar({ hora: '17:00' }).escanear();
  await preparar({ hora: '19:59' }).escanear();
  await assert.rejects(preparar({ hora: '20:00' }).escanear(), falla('CONFLICT', /expired/));
});

test('un pase no dura más que su evento, pero sí puede durar menos', async () => {
  await assert.rejects(preparar({ hora: '21:00', pase: { validoHasta: fecha('23:00') } }).escanear(), falla('CONFLICT', /expired/));
  await assert.rejects(preparar({ hora: '19:00', pase: { validoHasta: fecha('18:30') } }).escanear(), falla('CONFLICT', /expired/));
});

test('del pase dinámico solo sirve el código vigente', async () => {
  const dinamico = (hora) => preparar({ pase: { modo: 'PASE_DINAMICO', qrExpiraEn: hora && fecha(hora) } });

  await dinamico('18:06').escanear();
  await assert.rejects(dinamico('18:05').escanear(), falla('CONFLICT', /refresh/));
  await assert.rejects(dinamico(null).escanear(), falla('CONFLICT', /refresh/));
});

test('no pasan los cancelados, los de otro evento, el del propio evento ni los inventados', async () => {
  await assert.rejects(preparar({ pase: { estado: 'CANCELADO' } }).escanear(), falla('CONFLICT', /cancelled/));
  await assert.rejects(preparar({ pase: { eventoId: 'ev-2' } }).escanear(), falla('CONFLICT', /another event/));
  await assert.rejects(preparar().escanear('token-del-evento'), falla('CONFLICT', /event's QR/));
  await assert.rejects(preparar().escanear('https://otra-cosa.com'), falla('NOT_FOUND', /not valid/));
  await assert.rejects(preparar().escanear('a'.repeat(5000)), falla('NOT_FOUND', /not valid/));
  for (const vacio of [' ', null, 5]) await assert.rejects(preparar().escanear(vacio === null ? {} : vacio), falla('BAD_USER_INPUT', /required/));
  await assert.rejects(preparar().escanear('token-de-ana', profe, 'ev-9'), falla('NOT_FOUND', /event does not exist/));
});

test('solo escanean quien creó el evento y el ADMIN', async () => {
  const { escanear, registro, eventos } = preparar();
  const ajenos = [
    ...['PROFESOR', 'ENTRENADOR', 'COORDINADOR', 'BECARIO', 'ESTUDIANTE'].map((rol) => ({ id: 'x', rol })),
    { id: 'p-1', rol: 'ESTUDIANTE' } // lo creó, pero ya es estudiante
  ];

  for (const actor of ajenos) await assert.rejects(escanear('token-de-ana', actor), falla('FORBIDDEN', /./));
  await assert.rejects(escanear('token-de-ana', null), falla('UNAUTHENTICATED', /./));
  assert.equal(registro.estado, 'ACTIVO');
  assert.equal(eventos.length, 0);

  await escanear('token-de-ana', { id: 'a', rol: 'ADMIN' });
});

test('el código del QR nunca llega a la auditoría', async () => {
  const { escanear, eventos } = preparar();
  await escanear();
  await escanear().catch(() => {});
  await escanear('token-del-evento').catch(() => {});

  assert.equal(eventos.length, 3);
  assert.doesNotMatch(JSON.stringify(eventos), /token-de/);
});
