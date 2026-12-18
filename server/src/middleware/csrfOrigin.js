const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const LOCALHOST_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export class CorsConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CorsConfigurationError';
  }
}

export function parseOrigin(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim() || rawValue.trim() === 'null') {
    return null;
  }
  try {
    const parsed = new URL(rawValue.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedAppOrigins(
  configuredOrigin = process.env.CORS_ORIGIN,
  { nodeEnv = process.env.NODE_ENV } = {}
) {
  const isProduction = nodeEnv === 'production';
  if (configuredOrigin === undefined || configuredOrigin === null || !String(configuredOrigin).trim()) {
    if (isProduction) {
      throw new CorsConfigurationError(
        'CORS_ORIGIN must be configured in production and cannot default to localhost.'
      );
    }
    return new Set(['http://localhost:5173']);
  }

  const origins = new Set();
  for (const rawCandidate of String(configuredOrigin).split(',')) {
    const candidate = rawCandidate.trim();
    if (!candidate) {
      throw new CorsConfigurationError('CORS_ORIGIN contains an empty origin entry.');
    }
    const origin = parseOrigin(candidate);
    if (!origin) {
      throw new CorsConfigurationError(
        `CORS_ORIGIN contains an invalid origin: "${candidate}".`
      );
    }
    const hostname = new URL(origin).hostname.toLowerCase();
    if (isProduction && LOCALHOST_HOSTNAMES.has(hostname)) {
      throw new CorsConfigurationError(
        `CORS_ORIGIN cannot use localhost or loopback origin "${origin}" in production.`
      );
    }
    origins.add(origin);
  }

  return origins;
}

export function validateCorsConfiguration(
  configuredOrigin = process.env.CORS_ORIGIN,
  { nodeEnv = process.env.NODE_ENV } = {}
) {
  return getAllowedAppOrigins(configuredOrigin, { nodeEnv });
}

export function createOriginGuard({
  getAllowedOrigins = () => getAllowedAppOrigins(),
} = {}) {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const allowedOrigins = getAllowedOrigins();
    const requestOrigin = req.get('origin');
    const candidateOrigin = requestOrigin !== undefined
      ? parseOrigin(requestOrigin)
      : parseOrigin(req.get('referer'));

    if (!candidateOrigin || !allowedOrigins.has(candidateOrigin)) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: invalid or missing request origin.',
      });
      return;
    }

    next();
  };
}

export const verifyAuthOrigin = createOriginGuard();
