import User from '../models/user.model.js';
import { getDatabaseStatus } from '../config/db.js';
import { parseCookies } from '../middleware/requireAuth.js';
import {
  AuthValidationError,
  createSession,
  getClearSessionCookieOptions,
  getSessionCookieOptions,
  hashPassword,
  isValidSessionTokenFormat,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  toPublicUser,
  validateName,
  validatePassword,
  verifyDummyPassword,
  verifyPassword,
} from '../services/authService.js';

function ensureDatabase(res) {
  if (getDatabaseStatus() !== 'connected') {
    res.status(503).json({
      success: false,
      message: 'Database is unavailable',
    });
    return false;
  }
  return true;
}

export async function signup(req, res, next) {
  try {
    if (!ensureDatabase(res)) return;

    let name;
    let email;
    let password;
    try {
      name = validateName(req.body?.name);
      email = normalizeEmail(req.body?.email);
      password = validatePassword(req.body?.password);
    } catch (err) {
      if (err instanceof AuthValidationError) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      throw err;
    }

    if (await User.exists({ email })) {
      res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await User.create({
        name,
        email,
        passwordHash,
      });
    } catch (err) {
      if (err?.code === 11000) {
        res.status(409).json({
          success: false,
          message: 'An account with this email already exists.',
        });
        return;
      }
      throw err;
    }

    const { token } = await createSession(user._id);
    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    res.status(201).json({
      success: true,
      user: toPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    if (!ensureDatabase(res)) return;

    let email;
    try {
      email = normalizeEmail(req.body?.email);
    } catch (err) {
      if (err instanceof AuthValidationError) {
        res.status(err.statusCode).json({ success: false, message: err.message });
        return;
      }
      throw err;
    }

    const password = req.body?.password;
    if (typeof password !== 'string' || password.length === 0) {
      res.status(400).json({
        success: false,
        message: 'Password is required.',
      });
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
      return;
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      await verifyDummyPassword(password);
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
      return;
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
      return;
    }

    const { token } = await createSession(user._id);
    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    res.status(200).json({
      success: true,
      user: toPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export function createLogoutHandler({
  getDatabaseStatus: readDatabaseStatus = getDatabaseStatus,
  revokeSessionByToken: revokeToken = revokeSessionByToken,
} = {}) {
  return async function logout(req, res, next) {
    try {
      res.clearCookie(SESSION_COOKIE_NAME, getClearSessionCookieOptions());
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE_NAME];
      if (!isValidSessionTokenFormat(token)) {
        res.status(200).json({
          success: true,
          revocationConfirmed: true,
          sessionRevoked: false,
          message: 'No active server session was found.',
        });
        return;
      }

      if (readDatabaseStatus() !== 'connected') {
        res.status(503).json({
          success: false,
          revocationConfirmed: false,
          sessionRevoked: false,
          message: 'Server session revocation could not be confirmed.',
        });
        return;
      }

      const sessionRevoked = await revokeToken(token);
      res.status(200).json({
        success: true,
        revocationConfirmed: true,
        sessionRevoked,
        message: sessionRevoked
          ? 'Logged out successfully.'
          : 'No active server session was found.',
      });
    } catch (err) {
      next(err);
    }
  };
}

export const logout = createLogoutHandler();

export function getCurrentUser(req, res) {
  res.status(200).json({
    success: true,
    user: req.user,
  });
}
