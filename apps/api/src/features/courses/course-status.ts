import { registerEnumType } from '@nestjs/graphql';

export enum CourseStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

registerEnumType(CourseStatus, { name: 'CourseStatus' });
