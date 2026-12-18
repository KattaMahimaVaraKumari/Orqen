import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import RateLimitWindow from '../models/rateLimitWindow.model.js';
import { isDemoMode } from '../config/demoMode.js';

export function createRateLimiter({
  windowMs,
  maxRequests,
  scope,
  message = 'Too many requests. Please try again later.',
  now = () => Date.now(),
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
}) {
  const requestsByKey = new Map();

  const consumeMemoryLimit = (req, res, next, currentTime) => {
    const key = keyGenerator(req);
    let entry = requestsByKey.get(key);

    if (!entry || currentTime >= entry.resetAt) {
      entry = { count: 0, resetAt: currentTime + windowMs };
      requestsByKey.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000))));
      res.status(429).json({ success: false, message });
      return;
    }

    if (requestsByKey.size > 10000) {
      for (const [requestKey, requestEntry] of requestsByKey) {
        if (currentTime >= requestEntry.resetAt) requestsByKey.delete(requestKey);
      }
    }

    next();
  };

  const consumePersistentLimit = async (req, res, next, currentTime) => {
    if (mongoose.connection.readyState !== 1) {
      res.status(503).json({
        success: false,
        message: 'Request protection is temporarily unavailable.',
      });
      return;
    }
    const windowStart = Math.floor(currentTime / windowMs) * windowMs;
    const windowEnd = windowStart + windowMs;
    const bucketId = createHash('sha256')
      .update(`${scope}:${keyGenerator(req)}:${windowStart}`)
      .digest('hex');
    let entry;
    try {
      entry = await RateLimitWindow.findOneAndUpdate(
        { _id: bucketId },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date(windowEnd + windowMs) },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      entry = await RateLimitWindow.findOneAndUpdate(
        { _id: bucketId },
        { $inc: { count: 1 } },
        { new: true }
      );
      if (!entry) throw error;
    }

    if (entry.count > maxRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((windowEnd - currentTime) / 1000))));
      res.status(429).json({ success: false, message });
      return;
    }
    next();
  };

  return (req, res, next) => {
    const currentTime = now();
    const mustUsePersistentStore = isDemoMode() || process.env.NODE_ENV === 'production';
    if (mustUsePersistentStore || mongoose.connection.readyState === 1) {
      consumePersistentLimit(req, res, next, currentTime).catch(next);
      return;
    }
    consumeMemoryLimit(req, res, next, currentTime);
  };
}

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const userOrIpKeyGenerator = (req) => (
  req.user?.id
    ? `user:${req.user.id}`
    : req.ip || req.socket?.remoteAddress || 'unknown'
);

export const aiGenerationRateLimit = createRateLimiter({
  scope: 'ai-generation',
  windowMs: FIFTEEN_MINUTES_MS,
  maxRequests: 5,
  keyGenerator: userOrIpKeyGenerator,
  message: 'AI generation limit reached. Please try again in 15 minutes.',
});

export const workflowWriteRateLimit = createRateLimiter({
  scope: 'workflow-write',
  windowMs: FIFTEEN_MINUTES_MS,
  maxRequests: 60,
  keyGenerator: userOrIpKeyGenerator,
  message: 'Workflow change limit reached. Please try again in 15 minutes.',
});

export const runCreationRateLimit = createRateLimiter({
  scope: 'run-create',
  windowMs: FIFTEEN_MINUTES_MS,
  maxRequests: 30,
  keyGenerator: userOrIpKeyGenerator,
  message: 'Run limit reached. Please try again in 15 minutes.',
});

export const authSignupRateLimit = createRateLimiter({
  scope: 'auth-signup',
  windowMs: FIFTEEN_MINUTES_MS,
  maxRequests: 5,
  message: 'Too many signup attempts. Please try again later.',
});

export const authLoginRateLimit = createRateLimiter({
  scope: 'auth-login',
  windowMs: FIFTEEN_MINUTES_MS,
  maxRequests: 10,
  message: 'Too many login attempts. Please try again later.',
});
