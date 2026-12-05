import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_NAME: z.string().default('lib_token'),
  APP_ORIGIN: z.string().default('http://localhost:3000'),
  SUPER_ADMIN_NAME: z.string().min(2).default('Nour Ibrahim'),
  SUPER_ADMIN_EMAIL: z.string().email().default('nour@readingnook.local'),
  SUPER_ADMIN_PASSWORD: z.string().min(8).default('AdminPass123'),
  UPLOAD_MAX_MB: z.coerce.number().positive().default(2),
  JOBS_CRON: z.string().default('0 * * * *'),
  JOBS_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
