import { isDemoMode } from '../config/demoMode.js';

export function rejectDemoDestructiveOperation(req, res, next) {
  if (!isDemoMode()) {
    next();
    return;
  }
  res.status(403).json({
    success: false,
    message: 'This destructive operation is disabled in the shared demo workspace.',
  });
}
