import { registerEnumType } from '@nestjs/graphql';

export enum Role {
  ADMIN = 'admin',
  INSTRUCTOR = 'instructor',
  LEARNER = 'learner',
}

registerEnumType(Role, { name: 'Role' });
