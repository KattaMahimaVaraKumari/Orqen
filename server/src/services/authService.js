import crypto from 'node:crypto';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import Session from '../models/session.model.js';

export const SESSION_COOKIE_NAME = 'orqen_session';
export const SESSION_TTL_DAYS = 7;
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_TOKEN_BYTE_LENGTH = 32;
const SESSION_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;
let dummyPasswordHashPromise = null;

export class AuthValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AuthValidationError';
    this.statusCode = statusCode;
  }
}

export function getSessionCookieOptions({
  secure = process.env.NODE_ENV === 'production',
  maxAge = SESSION_TTL_MS,
} = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge,
  };
}

export function getClearSessionCookieOptions({
  secure = process.env.NODE_ENV === 'production',
} = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
  };
}

export function validateName(name) {
  if (typeof name !== 'string' || !name.trim()) {
    throw new AuthValidationError('Name is required.');
  }
  const trimmed = name.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new AuthValidationError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`);
  }
  return trimmed;
}

export function normalizeEmail(email) {
  if (typeof email !== 'string' || !email.trim()) {
    throw new AuthValidationError('Email is required.');
  }
  const normalized = email.trim().toLowerCase();
  if (normalized.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(normalized)) {
    throw new AuthValidationError('Enter a valid email address.');
  }
  return normalized;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new AuthValidationError('Password is required.');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new AuthValidationError(`Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`);
  }
  return password;
}

export function toPublicUser(userDoc) {
  if (!userDoc) return null;
  return {
    id: userDoc._id.toString(),
    name: userDoc.name,
    email: userDoc.email,
    createdAt: userDoc.createdAt,
    updatedAt: userDoc.updatedAt,
  };
}

export async function hashPassword(password) {
  validatePassword(password);
  return argon2.hash(password, {
    type: argon2.argon2id,
  });
}

export async function verifyPassword(passwordHash, password) {
  if (typeof passwordHash !== 'string' || !passwordHash.startsWith('$argon2id$')) {
    return false;
  }
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password) {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = argon2.hash('orqen-dummy-timing-guard-value', {
      type: argon2.argon2id,
    }).catch((err) => {
      dummyPasswordHashPromise = null;
      throw err;
    });
  }
  const dummyHash = await dummyPasswordHashPromise;
  await verifyPassword(dummyHash, password);
  return false;
}

export function isValidSessionTokenFormat(token) {
  return typeof token === 'string' && SESSION_TOKEN_PATTERN.test(token);
}

export function generateSessionToken() {
  return crypto.randomBytes(SESSION_TOKEN_BYTE_LENGTH).toString('hex');
}

export function hashSessionToken(token) {
  if (!isValidSessionTokenFormat(token)) {
    throw new AuthValidationError('Invalid session token.');
  }
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(
  userId,
  {
    now = new Date(),
    ttlMs = SESSION_TTL_MS,
  } = {}
) {
  if (!mongoose.isValidObjectId(userId)) {
    throw new AuthValidationError('Valid user ID is required.');
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new AuthValidationError('Valid session start date is required.');
  }
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new AuthValidationError('Session TTL must be positive.');
  }

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(now.getTime() + ttlMs);

  const session = await Session.create({
    _id: tokenHash,
    user: userId,
    expiresAt,
  });

  return {
    token,
    session: {
      id: session._id,
      userId: session.user.toString(),
      expiresAt: session.expiresAt,
    },
  };
}

export async function findSessionByToken(token, { now = new Date() } = {}) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new AuthValidationError('Valid lookup date is required.');
  }
  if (!isValidSessionTokenFormat(token)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const session = await Session.findOne({
    _id: tokenHash,
    expiresAt: { $gt: now },
  }).populate('user');

  if (!session || !session.user) {
    return null;
  }

  return {
    sessionId: session._id,
    expiresAt: session.expiresAt,
    user: toPublicUser(session.user),
  };
}

export async function revokeSessionByToken(token) {
  if (!isValidSessionTokenFormat(token)) {
    return false;
  }
  const tokenHash = hashSessionToken(token);
  const result = await Session.deleteOne({ _id: tokenHash });
  return result.deletedCount > 0;
}

export async function revokeSessionById(sessionId) {
  if (!isValidSessionTokenFormat(sessionId)) {
    return false;
  }
  const result = await Session.deleteOne({ _id: sessionId });
  return result.deletedCount > 0;
}

export async function revokeAllUserSessions(userId) {
  if (!mongoose.isValidObjectId(userId)) {
    throw new AuthValidationError('Valid user ID is required.');
  }
  const result = await Session.deleteMany({ user: userId });
  return result.deletedCount;
}
