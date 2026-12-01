import { ObjectType } from '@nestjs/graphql';
import { Connection } from '~/platform/graphql/pagination/connection.js';
import { Enrollment } from './enrollment.schema.js';

@ObjectType()
export class EnrollmentConnection extends Connection(Enrollment) {}
