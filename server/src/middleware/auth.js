import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/env.js';

/**
 * Verify JWT Bearer token on protected routes and attach req.user.
 */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required. Please sign in.' });
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.user = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role || 'engineer',
    };
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token. Please sign in again.' });
  }
}

/**
 * Enforce role-based access control on restricted endpoints.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions.' });
    }
    return next();
  };
}
