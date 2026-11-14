import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (process.env.VERCEL) {
    let validBackend = false;
    try {
      const backend = new URL(env.VITE_API_BASE_URL);
      validBackend = backend.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(backend.hostname);
    } catch { /* Require a hosted backend URL for Vercel builds. */ }
    if (!validBackend) throw new Error('Set VITE_API_BASE_URL in Vercel to the HTTPS URL of your deployed backend before building.');
  }
  return { plugins: [react()], server: { port: 5173 } };
});
