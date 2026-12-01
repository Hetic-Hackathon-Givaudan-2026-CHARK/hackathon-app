// Comptes de démo et session côté serveur (ADR 0011) : un jeton aléatoire dans
// un cookie HttpOnly, dont seul le SHA-256 est stocké dans la table sessions.
//
// Une session porte soit un client, soit un membre de l'équipe Givaudan
// (ADR 0020). Les routes client refusent une session interne (403), les
// routes internes refusent une session client (403).
import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { db } from './db.js';

export type Client = { id: string; name: string; company: string };
export type StaffMember = { id: string; name: string; team: string };

const COOKIE = 'sid';
const MAX_AGE_SECONDS = 12 * 60 * 60;
// En production (HTTPS, ADR 0024), COOKIE_SECURE=1 ajoute l'attribut Secure ;
// docker compose en local reste en HTTP, sans lui
const COOKIE_ATTRIBUTES = `HttpOnly; SameSite=Lax; Path=/${
  config.cookieSecure ? '; Secure' : ''
}`;

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

function readToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === COOKIE && value.length > 0) return value.join('=');
  }
  return undefined;
}

async function createSession(
  owner: { clientId: string } | { staffId: string },
  res: Response,
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE expires_at < now()');
  await db.query(
    `INSERT INTO sessions (token_hash, client_id, staff_id, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [
      hash(token),
      'clientId' in owner ? owner.clientId : null,
      'staffId' in owner ? owner.staffId : null,
      MAX_AGE_SECONDS,
    ],
  );
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; ${COOKIE_ATTRIBUTES}; Max-Age=${MAX_AGE_SECONDS}`,
  );
}

// Renvoie false si le compte de démo n'existe pas
export async function openSession(
  account: string,
  res: Response,
): Promise<boolean> {
  const { rows } = await db.query('SELECT id FROM clients WHERE account = $1', [
    account,
  ]);
  if (rows.length === 0) return false;
  await createSession({ clientId: rows[0].id }, res);
  return true;
}

// Compte interne Givaudan (table staff) : jamais un client
export async function openStaffSession(
  account: string,
  res: Response,
): Promise<boolean> {
  const { rows } = await db.query('SELECT id FROM staff WHERE account = $1', [
    account,
  ]);
  if (rows.length === 0) return false;
  await createSession({ staffId: rows[0].id }, res);
  return true;
}

export async function closeSession(req: Request, res: Response): Promise<void> {
  const token = readToken(req);
  if (token) {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  }
  res.setHeader('Set-Cookie', `${COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`);
}

// Qui porte la session ? Un client, un membre de l'équipe, ou personne
async function owner(
  req: Request,
): Promise<{ client?: Client; staff?: StaffMember } | undefined> {
  const token = readToken(req);
  if (!token) return undefined;
  const { rows } = await db.query(
    `SELECT c.id AS client_id, c.contact_name AS client_name, c.company,
            st.id AS staff_id, st.name AS staff_name, st.team
     FROM sessions s
     LEFT JOIN clients c ON c.id = s.client_id
     LEFT JOIN staff st ON st.id = s.staff_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hash(token)],
  );
  const row = rows[0];
  if (!row) return undefined;
  if (row.client_id) {
    return {
      client: {
        id: row.client_id,
        name: row.client_name,
        company: row.company,
      },
    };
  }
  if (row.staff_id) {
    return {
      staff: { id: row.staff_id, name: row.staff_name, team: row.team },
    };
  }
  return undefined;
}

// Toutes les routes client passent par ici : le client vient de la session,
// jamais d'une valeur envoyée par le front. Une session interne n'y voit
// aucune donnée client.
export async function requireSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const who = await owner(req);
  if (!who) {
    res.status(401).json({ error: 'Pas de session' });
    return;
  }
  if (!who.client) {
    res.status(403).json({ error: 'Route réservée aux comptes clients' });
    return;
  }
  res.locals.client = who.client satisfies Client;
  next();
}

// Les routes /api/internal/* : session interne Givaudan obligatoire
export async function requireInternal(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const who = await owner(req);
  if (!who) {
    res.status(401).json({ error: 'Pas de session' });
    return;
  }
  if (!who.staff) {
    res.status(403).json({ error: 'Route réservée à l’équipe Givaudan' });
    return;
  }
  res.locals.staff = who.staff satisfies StaffMember;
  next();
}

export const clientOf = (res: Response): Client => res.locals.client;
export const staffOf = (res: Response): StaffMember => res.locals.staff;
