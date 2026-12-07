// Entrada das Vercel Functions: o mesmo tratador do servidor local,
// sem servir arquivos (a CDN do Vercel entrega a pasta public/).
import { createHandler, optionsFromEnv } from './server.js';

export default createHandler({ ...optionsFromEnv(process.env), trustProxy: true, serveStatic: false });
