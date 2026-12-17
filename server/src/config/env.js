import crypto from 'node:crypto';

let devEphemeralJwtSecret = null;

/**
 * Validate required environment variables at startup.
 * Fails fast in production if critical secrets are missing.
 */
export function validateEnv() {
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI must be set in production.');
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
      throw new Error('JWT_SECRET must be set (min 16 characters) in production.');
    }
  }
}

/**
 * Return JWT signing secret without hardcoding an insecure production fallback.
 */
export function getJwtSecret() {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is missing in production.');
  }
  if (!devEphemeralJwtSecret) {
    devEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return devEphemeralJwtSecret;
}
