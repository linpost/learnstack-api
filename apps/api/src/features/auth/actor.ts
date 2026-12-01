import type { Types } from 'mongoose';
import type { Role } from '~/features/users/role.js';

export interface Actor {
  userId: Types.ObjectId;
  orgId: Types.ObjectId;
  role: Role;
}

declare module 'express' {
  interface Request {
    actor?: Actor;
  }
}
