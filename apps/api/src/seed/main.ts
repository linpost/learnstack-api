import { NestFactory } from '@nestjs/core';
import { AppModule } from '~/app.module.js';
import { SEED_PASSWORD } from './seed-data.js';
import { seed } from './seed.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
try {
  const organizations = await seed(app);
  console.table(
    organizations.flatMap(({ slug, members }) =>
      members.map(({ email, role }) => ({ orgSlug: slug, email, role })),
    ),
  );
  console.log(`Password for every account: ${SEED_PASSWORD}`);
  for (const { slug, firstLessonId } of organizations) {
    console.log(`First lesson in ${slug}: ${firstLessonId}`);
  }
} finally {
  await app.close();
}
