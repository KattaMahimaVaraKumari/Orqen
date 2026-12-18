import { getDatabaseStatus } from '../config/db.js';
import { findSessionByToken, SESSION_COOKIE_NAME } from '../services/authService.js';

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }

  for (const pair of cookieHeader.split(';')) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex <= 0) continue;
    const name = pair.slice(0, separatorIndex).trim();
    if (!name) continue;
    const rawValue = pair.slice(separatorIndex + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }

  return cookies;
}

export async function requireAuth(req, res, next) {
  try {
    if (getDatabaseStatus() !== 'connected') {
      res.status(503).json({
        success: false,
        message: 'Database is unavailable',
      });
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    const session = await findSessionByToken(token);
    if (!session) {
      res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
      return;
    }

    req.user = session.user;
    req.sessionId = session.sessionId;
    next();
  } catch (err) {
    next(err);
  }
}
