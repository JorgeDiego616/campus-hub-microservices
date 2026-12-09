import assert from 'node:assert/strict';
import test from 'node:test';
import { createCompetitionUseCases } from '../src/application/competition-use-cases.js';

const admin = { id: 'admin', rol: 'ADMIN' };
const coordinator = { id: 'coord', rol: 'COORDINADOR', permisos: ['DEPORTES'] };
const student = { id: 'student', rol: 'ESTUDIANTE' };

function fixture() {
  const teams = new Map([['a', { id: 'a' }], ['b', { id: 'b' }], ['c', { id: 'c' }]]);
  const tournaments = new Map(); const participants = []; const matches = [];
  const repo = {
    async listTournaments() { return [...tournaments.values()]; }, async findTournament(id) { return tournaments.get(id) ?? null; },
    async createTournament(x) { tournaments.set(x.torneoId, { ...x }); return { ...x }; }, async updateTournament(id, x) { const y = { ...tournaments.get(id), ...x }; tournaments.set(id, y); return y; },
    async listParticipants(id) { return participants.filter((x) => x.torneoId === id); }, async findParticipant(t, e) { return participants.find((x) => x.torneoId === t && x.equipoId === e) ?? null; },
    async addParticipant(x) { if (await this.findParticipant(x.torneoId, x.equipoId)) return null; participants.push(x); return x; }, async removeParticipant(t, e) { const i = participants.findIndex((x) => x.torneoId === t && x.equipoId === e); return i < 0 ? null : participants.splice(i, 1)[0]; },
    async listMatches(t) { return matches.filter((x) => x.torneoId === t); }, async findMatch(id) { return matches.find((x) => x.partidoId === id) ?? null; }, async createMatch(x) { matches.push(x); return x; }, async updateMatch(id, x) { const y = { ...matches.find((m) => m.partidoId === id), ...x }; matches[matches.findIndex((m) => m.partidoId === id)] = y; return y; },
    async findConflictingMatch(ids, from, to, except) { return matches.find((m) => m.partidoId !== except && m.estado !== 'CANCELADO' && ids.some((id) => [m.equipoLocalId, m.equipoVisitanteId].includes(id)) && m.iniciaEn >= from && m.iniciaEn < to) ?? null; }
  };
  const useCases = createCompetitionUseCases({ repository: repo, equipoRepository: { findById: async (id) => teams.get(id) ?? null }, eventPublisher: { publish: async () => {} } });
  return { useCases };
}

async function setup() {
  const { useCases } = fixture();
  await useCases.createTournament(coordinator, { id: 'cup', nombre: 'Copa', deporte: 'Fútbol', categoria: 'Mixto', iniciaEn: '2026-12-10T10:00:00Z', terminaEn: '2026-12-20T10:00:00Z', sede: 'Campus' });
  await useCases.addParticipant(coordinator, 'cup', 'a'); await useCases.addParticipant(coordinator, 'cup', 'b');
  return useCases;
}

test('torneo valida equipos, evita duplicados y permite calendario', async () => {
  const useCases = await setup();
  await assert.rejects(() => useCases.addParticipant(coordinator, 'cup', 'a'), /ya participa/);
  await assert.rejects(() => useCases.addParticipant(coordinator, 'cup', 'missing'), /no existe/);
  const partido = await useCases.createMatch(coordinator, { id: 'm1', torneoId: 'cup', equipoLocalId: 'a', equipoVisitanteId: 'b', iniciaEn: '2026-12-11T10:00:00Z', sede: 'Cancha 1' });
  assert.equal(partido.estado, 'PROGRAMADO');
  await assert.rejects(() => useCases.createMatch(coordinator, { id: 'm2', torneoId: 'cup', equipoLocalId: 'a', equipoVisitanteId: 'b', iniciaEn: '2026-12-11T11:00:00Z', sede: 'Cancha 2' }), /cercano/);
});

test('resultado valida marcador y conserva relación partido/torneo', async () => {
  const useCases = await setup();
  await useCases.createMatch(coordinator, { id: 'm1', torneoId: 'cup', equipoLocalId: 'a', equipoVisitanteId: 'b', iniciaEn: '2026-12-11T10:00:00Z', sede: 'Cancha 1' });
  const result = await useCases.recordResult(coordinator, { partidoId: 'm1', marcadorLocal: 2, marcadorVisitante: 1 });
  assert.equal(result.estado, 'FINALIZADO'); assert.equal(result.torneoId, 'cup');
  await assert.rejects(() => useCases.recordResult(student, { partidoId: 'm1', marcadorLocal: 1, marcadorVisitante: 0 }), /permission|permission/i);
  await assert.rejects(() => useCases.recordResult(admin, { partidoId: 'm1', marcadorLocal: -1, marcadorVisitante: 0 }), /entero/);
});
