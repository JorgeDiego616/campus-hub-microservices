import { compareEntity, localConfigurationAllowed, shouldCreateById, shouldRegisterResult } from './seed-local-core.mjs';

export async function runLocalSeed({ call, env, log = () => {}, warn = () => {} }) {
  if (!localConfigurationAllowed({ mongoUri: env.MONGODB_URI || '', gatewayUrl: env.GATEWAY_URL || 'http://localhost:4000/graphql' })) throw new Error('Solo se permite infraestructura LOCAL.');
  if (env.LOCAL_SEED_CONFIRM !== 'CREATE_LOCAL_SEED') throw new Error('Falta confirmación explícita.');
  const stages = [];
  const step = async (name, action) => { await action(); stages.push(name); };
  const auth = await call('login', { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD });
  if (auth?.usuario?.rol !== 'ADMIN') throw new Error('La cuenta no es ADMIN.');
  const token = auth.token;
  await step('usuarios', () => call('usuarios', { token }));
  await step('noticias', () => call('noticias', { token }));
  await step('productos', () => call('productos', { token }));
  await step('academico', () => call('academico', { token }));
  const sports = await call('deportes', { token });
  for (const entity of sports.teams ?? []) { const result = compareEntity('equipo', entity.existing, entity.expected, ['nombre', 'deporte', 'categoria']); result.conflicts.forEach((c) => warn(`CONFLICTO equipo ${c.id}: ${c.field}; existente=${c.existing}; esperado=${c.expected}`)); }
  for (const entity of sports.tournaments ?? []) { const result = compareEntity('torneo', entity.existing, entity.expected, ['nombre', 'deporte', 'categoria', 'sede']); result.conflicts.forEach((c) => warn(`CONFLICTO torneo ${c.id}: ${c.field}; existente=${c.existing}; esperado=${c.expected}`)); }
  for (const entity of sports.matches ?? []) { const result = compareEntity('partido', entity.existing, entity.expected, ['torneoId', 'equipoLocalId', 'equipoVisitanteId', 'iniciaEn', 'sede']); result.conflicts.forEach((c) => warn(`CONFLICTO partido ${c.id}: ${c.field}; existente=${c.existing}; esperado=${c.expected}`)); if (entity.existing && !shouldRegisterResult(entity.existing)) warn(`Resultado existente conservado: ${entity.existing.partidoId}`); }
  if (!(sports.trainers ?? []).length) warn('BLOQUEO opcional: no existe usuario ENTRENADOR; se continúa.');
  stages.push('deportes'); log('Seed local preparado'); return { stages };
}
