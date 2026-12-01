import { ArgsType, Field, ObjectType } from '@nestjs/graphql';
import { IsEnum, IsOptional } from 'class-validator';
import { CourseStatus } from './course-status.js';
import { PageArgs } from '~/platform/graphql/pagination/page.args.js';
import { Connection } from '~/platform/graphql/pagination/connection.js';
import { Course } from './course.schema.js';

@ArgsType()
export class CoursesArgs extends PageArgs {
  @Field(() => CourseStatus, { nullable: true })
  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;
}

@ObjectType()
export class CourseConnection extends Connection(Course) {}
