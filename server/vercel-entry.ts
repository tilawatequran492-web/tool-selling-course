import { createApiApp } from './app.ts';

const app = createApiApp();

// Unknown API route JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

export default app;
