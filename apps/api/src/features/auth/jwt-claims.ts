import z from 'zod';
import { Role } from '~/features/users/role.js';

const OBJECT_ID = /^[0-9a-f]{24}$/;

export const jwtClaimsSchema = z.object({
  sub: z.string().regex(OBJECT_ID),
  orgId: z.string().regex(OBJECT_ID),
  role: z.enum(Role),
});

export type JwtClaims = z.infer<typeof jwtClaimsSchema>;
