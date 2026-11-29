import { inject } from 'vitest';

process.env.MONGODB_URI = inject('mongoUri');
