import express from 'express';
import { createApp } from './app.ts';

const development = process.argv.includes('--dev');
const app = createApp({ development });

if (development) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true } });
  app.use(vite.middlewares);
} else {
  app.use(express.static('dist'));
}
const port = Number(process.env.PORT ?? 4173);
const server = app.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address === 'object') console.log(`Saans listening on port ${address.port}`);
});
