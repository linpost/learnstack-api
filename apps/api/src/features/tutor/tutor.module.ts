import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { minutes, ThrottlerModule } from '@nestjs/throttler';
import { CoursesModule } from '~/features/courses/courses.module.js';
import { LessonsModule } from '~/features/lessons/lessons.module.js';
import { LlmModule } from '~/platform/llm/llm.module.js';
import { TutorController } from './tutor.controller.js';
import { TutorService } from './tutor.service.js';
import { EnrollmentsModule } from '~/features/enrollments/enrollments.module.js';
import { TutorTools } from './tools/tutor-tools.js';
import {
  TutorSession,
  TutorSessionSchema,
} from './sessions/tutor-session.schema.js';
import { TutorSessionsRepository } from './sessions/tutor-sessions.repository.js';
import { AppConfig } from '~/platform/config/app-config.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TutorSession.name, schema: TutorSessionSchema },
    ]),
    ThrottlerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => [
        { ttl: minutes(1), limit: config.get('TUTOR_RATE_LIMIT_PER_MINUTE') },
      ],
    }),
    LessonsModule,
    CoursesModule,
    LlmModule,
    EnrollmentsModule,
  ],
  controllers: [TutorController],
  providers: [TutorService, TutorTools, TutorSessionsRepository],
})
export class TutorModule {}
