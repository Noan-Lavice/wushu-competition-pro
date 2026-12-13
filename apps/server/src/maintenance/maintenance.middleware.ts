import type { NextFunction, Request, Response } from 'express';
import type { MaintenanceService } from './maintenance.service.js';

/** Routes encore servies pendant une restauration (état du serveur). */
const ALLOWED = ['/api/system/health', '/api/system/time', '/api/system/maintenance'];

/**
 * Pendant une restauration, l'API répond 503 (code MAINTENANCE) : les appareils
 * gardent leurs saisies en file et réessaient plus tard. Les requêtes en cours
 * sont comptées pour que la restauration attende leur fin.
 */
export function maintenanceMiddleware(maintenance: MaintenanceService) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.startsWith('/api/')) return next();
    if (maintenance.active && !ALLOWED.includes(req.path)) {
      res.status(503).setHeader('Retry-After', '15').json({
        statusCode: 503,
        code: 'MAINTENANCE',
        message: `Serveur en maintenance : ${maintenance.status().reason ?? 'opération en cours'}. Réessayez dans quelques instants.`,
      });
      return;
    }
    maintenance.requestStarted();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      maintenance.requestFinished();
    };
    res.on('finish', finish);
    res.on('close', finish);
    next();
  };
}
