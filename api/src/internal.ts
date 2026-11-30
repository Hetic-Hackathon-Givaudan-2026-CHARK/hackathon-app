// Routes internes du tableau de bord CHARK Intelligence (ADR 0020 et 0021).
// Session interne Givaudan obligatoire : une session client reçoit 403.
import { Router } from 'express';
import { openStaffSession, requireInternal, staffOf } from './session.js';
import { currentSnapshot, refreshSnapshot } from './snapshots.js';

export const internal = Router();

// Seule route interne sans session : l'ouverture de la session
internal.post('/session', async (req, res) => {
  const account = req.body?.account;
  if (typeof account !== 'string' || !(await openStaffSession(account, res))) {
    res.status(400).json({ error: 'Compte interne inconnu' });
    return;
  }
  res.status(204).end();
});

internal.use(requireInternal);

internal.get('/me', (_req, res) => {
  res.json(staffOf(res));
});

internal.get('/kpi', async (_req, res) => {
  res.json(await currentSnapshot());
});

// « Actualiser » : le pipeline Pandas de l'équipe Data, ou le repli (ADR 0021)
internal.post('/kpi/refresh', async (_req, res) => {
  res.json(await refreshSnapshot());
});
