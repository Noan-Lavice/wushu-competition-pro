import { z } from 'zod';
import { idSchema, optionalText, paginationSchema } from './common.js';

export const auditQuerySchema = paginationSchema.extend({
  action: optionalText(100),
  entityType: optionalText(60),
  actorUserId: idSchema.optional(),
  competitionId: idSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const loginEventsQuerySchema = paginationSchema.extend({
  username: optionalText(50),
  success: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
});

export type LoginEventsQuery = z.infer<typeof loginEventsQuerySchema>;
