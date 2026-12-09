import jwt from 'jsonwebtoken';

const ROLE_PATTERN = /^[A-ZÁÉÍÓÚÑ0-9_]{3,30}$/;

export function requireJwtSecret(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(
      'JWT_SECRET es obligatorio en Gateway y debe coincidir con Seguridad y Académico.'
    );
  }

  return value;
}

export function authenticateAuthorizationHeader(authorization, jwtSecret) {
  if (typeof authorization !== 'string') {
    console.log('[gateway-auth] jwt input rejected', { reason: 'token-absent', valueType: typeof authorization });
    return { actor: null, token: null };
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    console.log('[gateway-auth] jwt input rejected', { reason: 'malformed-bearer', hasValue: authorization.length > 0 });
    return { actor: null, token: null };
  }

  const token = match[1].trim();
  console.log('[gateway-auth] jwt token shape', { segmentCount: token.split('.').length, hasToken: token.length > 0 });

  try {
    const payload = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256']
    });

    if (
      typeof payload === 'string' ||
      typeof payload.id !== 'string' ||
      payload.id.length === 0 ||
      typeof payload.rol !== 'string' ||
      !ROLE_PATTERN.test(payload.rol) ||
      typeof payload.jti !== 'string' ||
      payload.jti.length === 0
    ) {
      console.log('[gateway-auth] jwt claims rejected', {
        payloadType: typeof payload,
        hasId: typeof payload !== 'string' && typeof payload?.id === 'string' && payload.id.length > 0,
        hasRole: typeof payload !== 'string' && typeof payload?.rol === 'string',
        roleFormatValid: typeof payload !== 'string' && typeof payload?.rol === 'string' && ROLE_PATTERN.test(payload.rol),
        hasJti: typeof payload !== 'string' && typeof payload?.jti === 'string' && payload.jti.length > 0
      });
      return { actor: null, token: null };
    }

    return {
      actor: {
        id: payload.id,
        rol: payload.rol
      },
      token,
      jti: payload.jti
    };
  } catch (error) {
    const name = error?.name || 'UnknownError';
    console.log('[gateway-auth] jwt verify failed', {
      errorType: name,
      isJsonWebTokenError: name === 'JsonWebTokenError',
      isTokenExpiredError: name === 'TokenExpiredError',
      isNotBeforeError: name === 'NotBeforeError',
      isAlgorithmError: name === 'JsonWebTokenError' && /algorithm/i.test(String(error?.message || ''))
    });
    return { actor: null, token: null };
  }
}

export async function authenticateActiveSession(
  authorization,
  jwtSecret,
  sessionStore
) {
  console.log('[gateway-auth] authenticateActiveSession input', { hasAuthorization: typeof authorization === 'string' && authorization.length > 0, authorizationFormat: typeof authorization === 'string' ? (authorization.match(/^Bearer\s+/i) ? 'bearer' : 'other') : 'absent' });
  const authentication = authenticateAuthorizationHeader(
    authorization,
    jwtSecret
  );

  if (!authentication.actor) { console.log('[gateway-auth] jwt rejected', { reason: 'invalid-or-missing-jwt' }); return authentication; }

  const isActive = await sessionStore.hasMatchingSession({
    jti: authentication.jti,
    actor: authentication.actor
  });

  console.log('[gateway-auth] redis session check', { active: isActive });
  return isActive ? authentication : { actor: null, token: null, jti: null };
}

export function applyAuthenticatedHeaders(headers, authentication) {
  // Nunca se reenvían encabezados de identidad suministrados por el cliente.
  headers.delete('x-user-id');
  headers.delete('x-user-role');
  headers.delete('authorization');

  console.log('[gateway-auth] applyAuthenticatedHeaders', { headersType: headers?.constructor?.name, hasSet: typeof headers?.set === 'function', hasActor: Boolean(authentication?.actor), hasToken: Boolean(authentication?.token) });
  if (!authentication?.actor || !authentication.token) return;

  headers.set('authorization', `Bearer ${authentication.token}`);
  headers.set('x-user-id', authentication.actor.id);
  headers.set('x-user-role', authentication.actor.rol);
}
