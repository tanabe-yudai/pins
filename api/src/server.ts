import app from './app';
import { env } from './config/env';
import { initializeOIDC } from './services/oidc';

initializeOIDC().catch(console.error);

app.listen(env.port, () => {
  console.log(`API server listening on port ${env.port}`);
});
