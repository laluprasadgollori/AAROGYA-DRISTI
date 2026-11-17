import dotenv from 'dotenv';
import { envSchema } from './envSchema.js';

dotenv.config();

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const issues = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid environment configuration:\n${issues}\nCheck server/.env.example.`);
}

export const env = result.data;
