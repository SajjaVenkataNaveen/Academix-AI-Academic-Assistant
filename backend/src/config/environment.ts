import { existsSync } from 'fs';
import { resolve } from 'path';
import { config } from 'dotenv';

// Local secrets belong in .env. Set ENV_FILE to use a different local file
// when needed (for example in CI).
const environmentFile = process.env.ENV_FILE ?? '.env';
const environmentPath = resolve(process.cwd(), environmentFile);

if (existsSync(environmentPath)) {
  const result = config({ path: environmentPath });

  if (result.error) {
    throw result.error;
  }
}

const requiredEnvironmentVariables = [
  'DATABASE_URL',
  'JWT_SECRET',
  'GEMINI_API_KEY',
  'FRONTEND_URLS',
];

const missingEnvironmentVariables = requiredEnvironmentVariables.filter(
  (name) => !process.env[name]?.trim(),
);

if (missingEnvironmentVariables.length > 0) {
  throw new Error(
    `Missing required environment variable(s): ${missingEnvironmentVariables.join(', ')}`,
  );
}
