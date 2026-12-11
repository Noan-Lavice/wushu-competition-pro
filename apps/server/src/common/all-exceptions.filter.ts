import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@wcp/database';
import type { ApiErrorBody } from '@wcp/types';
import type { Response } from 'express';

const STATUS_LABELS: Record<number, string> = {
  400: 'Requête invalide',
  401: 'Non authentifié',
  403: 'Accès refusé',
  404: 'Introuvable',
  409: 'Conflit',
  423: 'Verrouillé',
  429: 'Trop de requêtes',
  500: 'Erreur interne',
};

/**
 * Format d'erreur unique pour toute l'API. Les erreurs de base de données sont
 * traduites en codes HTTP compréhensibles, sans divulguer le détail SQL.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('API');

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return;
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    if (body.statusCode >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ApiErrorBody {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse();
      const payload = typeof raw === 'string' ? { message: raw } : (raw as Record<string, unknown>);
      const message = Array.isArray(payload.message)
        ? payload.message.join(', ')
        : String(payload.message ?? exception.message);
      return {
        statusCode,
        error: STATUS_LABELS[statusCode] ?? 'Erreur',
        message,
        ...(Array.isArray(payload.issues) ? { issues: payload.issues as ApiErrorBody['issues'] } : {}),
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          return { statusCode: 409, error: STATUS_LABELS[409]!, message: 'Cette valeur existe déjà.' };
        case 'P2003':
          return {
            statusCode: 409,
            error: STATUS_LABELS[409]!,
            message: 'Opération impossible : des données liées existent ou sont manquantes.',
          };
        case 'P2025':
          return { statusCode: 404, error: STATUS_LABELS[404]!, message: 'Élément introuvable.' };
        default:
          break;
      }
      // Règles d'intégrité écrites en SQL (déclencheurs, CHECK).
      if (/restrict_violation|check_violation|23514|23001|P0001/i.test(`${exception.code} ${exception.message}`)) {
        return {
          statusCode: 409,
          error: STATUS_LABELS[409]!,
          message: 'Opération refusée par les règles d’intégrité de la base.',
        };
      }
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: STATUS_LABELS[500]!,
      message: 'Une erreur interne est survenue. Consultez le journal du serveur.',
    };
  }
}
