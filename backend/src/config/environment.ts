import { existsSync } from 'fs';
import { resolve } from 'path';
import { config } from 'dotenv';

// Local secrets belong in .env. Set ENV_FILE to use a different local file
// when needed (for example in CI).
const environmentFile = process.env.ENV_FILE ?? '.env';
const environmentPath = resolve(process.cwd(), environmentFile);

if (!existsSync(environmentPath)) {
  throw new Error(`Environment file not found: ${environmentPath}`);
}

const result = config({ path: environmentPath });

if (result.error) {
  throw result.error;
}
