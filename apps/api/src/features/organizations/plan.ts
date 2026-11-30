import { registerEnumType } from '@nestjs/graphql';

export enum Plan {
  FREE = 'free',
  PRO = 'pro',
}

registerEnumType(Plan, { name: 'Plan' });
