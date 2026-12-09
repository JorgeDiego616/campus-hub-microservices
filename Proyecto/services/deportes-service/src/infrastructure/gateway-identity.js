import jwt from 'jsonwebtoken';

const ROLE_PATTERN = /^[A-ZÁÉÍÓÚÑ0-9_]{3,30}$/;

function bearerToken(authorization) {
  if (typeof authorization !== 'string') return null;

  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Deportes (igual que académico) solo acepta los encabezados de identidad si coinciden con un JWT
 * válido. Así, llamar el subgrafo directamente con x-user-* no permite
 * suplantar a otro usuario.
 */
export function actorFromGatewayRequest(request, jwtSecret) {
  const headers = request.headers ?? {};
  const readHeader = (name) => typeof headers.get === 'function' ? headers.get(name) : headers[name];
  console.log('[deportes-auth] actorFromGatewayRequest', { requestType: typeof request, headersType: headers?.constructor?.name, headersExists: Boolean(request.headers), hasGet: typeof headers.get === 'function', hasUserId: Boolean(readHeader('x-user-id')), hasUserRole: Boolean(readHeader('x-user-role')), hasAuthorization: Boolean(readHeader('authorization')) });
  const userId = readHeader('x-user-id');
  const userRole = readHeader('x-user-role');
  const token = bearerToken(readHeader('authorization'));
  // La IP real del cliente la manda el Gateway en x-forwarded-for
  // (gateway/src/client-info.js). Igual que en académico.
  const ipOrigen = readHeader('x-forwarded-for') || request.socket?.remoteAddress || 'UNKNOWN';

  if (
    typeof userId !== 'string' ||
    typeof userRole !== 'string' ||
    !ROLE_PATTERN.test(userRole) ||
    !token
  ) {
    return null;
  }

  try {
    const payload = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256']
    });

    if (
      typeof payload === 'string' ||
      payload.id !== userId ||
      payload.rol !== userRole ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0
    ) {
      return null;
    }

    // Antes solo regresaba { id, rol } y los eventos de deportes llegaban a
    // auditoría con ip_origen = null y sin saber quién los hizo.
    // Ahora el actor trae lo mismo que en académico: ip_origen y jti.
    return {
      id: userId,
      rol: userRole,
      ip_origen: ipOrigen,
      jti: payload.jti
    };
  } catch {
    return null;
  }
}
