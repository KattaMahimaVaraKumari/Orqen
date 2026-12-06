import mongoose from 'mongoose';
import {
  assertDemoDatabaseName,
  DemoModeConfigurationError,
  isDemoMode,
} from './demoMode.js';

export const DB_RECONNECT_INITIAL_DELAY_MS = 1000;
export const DB_RECONNECT_MAX_DELAY_MS = 30000;

let connectionAttempt = null;
let reconnectLoop = null;

/**
 * Connect to MongoDB with graceful offline fallback.
 * The server continues running even if MongoDB is temporarily unavailable.
 */
export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    assertDemoDatabaseName(mongoose.connection.name);
    return true;
  }
  if (connectionAttempt) return connectionAttempt;

  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/orqen';
  if (isDemoMode() && !process.env.DEMO_DATABASE_NAME?.trim()) {
    throw new DemoModeConfigurationError(
      'DEMO_MODE requires DEMO_DATABASE_NAME to identify a dedicated demo database.'
    );
  }

  connectionAttempt = (async () => {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 2500, // Timeout fast if offline, don't hang server boot
      });
      try {
        assertDemoDatabaseName(conn.connection.name);
      } catch (error) {
        try {
          await mongoose.disconnect();
        } catch {
          throw new DemoModeConfigurationError(
            'Demo database validation failed; server startup was stopped.'
          );
        }
        throw error;
      }
      console.log(`[Database] MongoDB connected successfully: ${conn.connection.host}`);
      return true;
    } catch (err) {
      if (err instanceof DemoModeConfigurationError) throw err;
      console.warn(`[Database] MongoDB connection warning: ${err.message}`);
      console.warn('[Database] Server is running in detached database mode. Will retry in the background.');
      return false;
    } finally {
      connectionAttempt = null;
    }
  })();

  return connectionAttempt;
}

export function startDatabaseReconnect({
  onConnected = async () => {},
  connect = connectDB,
  connection = mongoose.connection,
  logger = console,
  initialDelayMs = DB_RECONNECT_INITIAL_DELAY_MS,
  maxDelayMs = DB_RECONNECT_MAX_DELAY_MS,
} = {}) {
  if (reconnectLoop) return reconnectLoop.stop;

  let stopped = false;
  let timeout = null;
  let attemptInProgress = false;
  let attempts = 0;
  let connectionIsAvailable = connection.readyState === 1;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timeout) clearTimeout(timeout);
    timeout = null;
    connection.removeListener('disconnected', handleDisconnected);
    if (reconnectLoop?.stop === stop) reconnectLoop = null;
  };

  const schedule = (delay) => {
    if (stopped || connectionIsAvailable || timeout || attemptInProgress) return;
    timeout = setTimeout(attemptConnection, delay);
    timeout.unref();
  };

  const handleDisconnected = () => {
    connectionIsAvailable = false;
    attempts = 0;
    schedule(initialDelayMs);
  };

  const scheduleRetry = () => {
    if (stopped || connectionIsAvailable) return;
    const delay = Math.min(initialDelayMs * (2 ** attempts), maxDelayMs);
    attempts += 1;
    schedule(delay);
  };

  const attemptConnection = async () => {
    timeout = null;
    if (stopped || attemptInProgress) return;
    if (connection.readyState === 1) {
      if (!connectionIsAvailable) {
        attemptInProgress = true;
        connectionIsAvailable = true;
        attempts = 0;
        try {
          await onConnected();
        } catch (err) {
          logger.error(`[Database] Reconnection initialization failed: ${err.message}`);
        } finally {
          attemptInProgress = false;
          if (!connectionIsAvailable) scheduleRetry();
        }
      }
      return;
    }

    attemptInProgress = true;
    try {
      const connected = await connect();
      if (stopped) return;
      if (connected) {
        connectionIsAvailable = true;
        attempts = 0;
        try {
          await onConnected();
        } catch (err) {
          logger.error(`[Database] Reconnection initialization failed: ${err.message}`);
        }
        return;
      }
    } catch (err) {
      logger.error(`[Database] Reconnection attempt failed: ${err.message}`);
    } finally {
      attemptInProgress = false;
      if (!connectionIsAvailable) scheduleRetry();
    }
  };

  reconnectLoop = { stop };
  connection.on('disconnected', handleDisconnected);
  if (!connectionIsAvailable) schedule(initialDelayMs);
  return stop;
}

/**
 * Get human-readable connection status for health monitoring
 */
export function getDatabaseStatus() {
  const state = mongoose.connection.readyState;
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[state] || 'unknown';
}
