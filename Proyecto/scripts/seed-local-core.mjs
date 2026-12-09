export function compareEntity(kind, existing, expected, fields) {
  if (!existing) return { action: 'create', conflicts: [] };
  const conflicts = fields.filter((field) => existing[field] !== expected[field]).map((field) => ({ kind, id: existing.id ?? existing.torneoId ?? existing.partidoId, field, existing: existing[field], expected: expected[field] }));
  return { action: 'reuse', conflicts };
}

export function shouldCreateById(rows, id, key = 'id') {
  return !rows.some((row) => row[key] === id);
}

export function shouldRegisterResult(match) {
  return match?.marcadorLocal == null && match?.marcadorVisitante == null;
}

export function localConfigurationAllowed({ mongoUri, gatewayUrl }) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1):27018\/seguridad(?:\?|$)/i.test(mongoUri) && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/graphql$/i.test(gatewayUrl);
}
