import {z} from 'zod';

export const installerInboxQuerySchema=z.object({
  tab:z.enum(['waiting','active','closed']).optional(),
  query:z.string().trim().max(160).optional(),
  cursor:z.string().uuid().optional(),
}).strict();
