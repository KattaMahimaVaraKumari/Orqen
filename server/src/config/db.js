import mongoose from 'mongoose';

/**
 * Connect to MongoDB with graceful offline fallback.
 * The server continues running even if MongoDB is temporarily unavailable.
 */
export async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/orqen';

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2500, // Timeout fast if offline, don't hang server boot
    });
    console.log(`[Database] MongoDB connected successfully: ${conn.connection.host}`);
    return true;
  } catch (err) {
    console.warn(`[Database] MongoDB connection warning: ${err.message}`);
    console.warn('[Database] Server is running in detached database mode. Will retry on next DB request.');
    return false;
  }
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
