import type { NestExpressApplication } from '@nestjs/platform-express';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = fileURLToPath(new URL('../../../public', import.meta.url));

export function serveDemoPage(app: NestExpressApplication): void {
  app.useStaticAssets(PUBLIC_DIR, { index: 'demo.html' });
}
