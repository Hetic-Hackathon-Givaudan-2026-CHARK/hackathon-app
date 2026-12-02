import { existsSync } from 'node:fs';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { config } from './config.js';
import { dataStatus } from './data.js';
import { db } from './db.js';
import { language } from './i18n.js';
import { internal } from './internal.js';
import { orders } from './orders.js';
import { projects } from './projects.js';
import { questions } from './questions.js';
import { references } from './references.js';
import {
  clientOf,
  closeSession,
  openSession,
  requireSession,
} from './session.js';

// L'application Express, sans écoute de port : index.ts la démarre, les
// tests (api/test) la lancent sur un port libre.
export const app = express();
app.use(express.json());
// ADR 0025 : la langue des textes rédigés par l'API (Accept-Language)
app.use('/api', language);

// --- Routes publiques ---

app.get('/api/health', async (_req, res) => {
  const [{ rows }, data] = await Promise.all([
    db.query('SELECT version()'),
    dataStatus(),
  ]);
  res.json({ status: 'ok', db: rows[0].version, data });
});

app.post('/api/session', async (req, res) => {
  const account = req.body?.account;
  if (typeof account !== 'string' || !(await openSession(account, res))) {
    res.status(400).json({ error: 'Compte inconnu' });
    return;
  }
  res.status(204).end();
});

app.delete('/api/session', async (req, res) => {
  await closeSession(req, res);
  res.status(204).end();
});

// --- Routes métier : session obligatoire (ADR 0011) ---

app.get('/api/me', requireSession, (_req, res) => {
  res.json(clientOf(res));
});

app.use('/api/projects', requireSession, projects);
// ADR 0030 : les questions du pack Data, avant la création du projet
app.use('/api/conversation', requireSession, questions);
// #94 : les références d'un univers, pour partir d'un produit existant
app.use('/api/catalogue', requireSession, references);
app.use('/api/orders', requireSession, orders);

// --- Routes internes CHARK Intelligence : session interne (ADR 0020) ---

app.use('/api/internal', internal);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Route inconnue' });
});

// Tranche verticale (ADR 0014) : une fois le front construit (`npm run build`),
// l'API le sert elle-même, sur le même port. En développement, Vite le sert.
// /intelligence sert intelligence.html : le tableau de bord interne
if (existsSync(config.webDist)) {
  app.use(express.static(config.webDist, { extensions: ['html'] }));
}

// Dernier middleware : JSON illisible → 400, le reste → 500 sans détail
app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(error);
  const status = (error as { status?: number }).status === 400 ? 400 : 500;
  if (status === 500) console.error(error);
  res
    .status(status)
    .json({ error: status === 400 ? 'Requête illisible' : 'Erreur interne' });
});
