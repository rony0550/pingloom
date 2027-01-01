import 'dotenv/config';
import { createApiApp } from './app.ts';
import { env } from './config/env.ts';
import { logStructured } from './utils/logger.ts';

const app = createApiApp({ envConfig: env });
const port = env.API_PORT;

app.listen(port, '0.0.0.0', () => {
  logStructured('info', 'Standalone API server listening', {
    port,
    environment: env.NODE_ENV,
  });
});
