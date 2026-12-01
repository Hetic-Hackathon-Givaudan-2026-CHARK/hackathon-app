// Événements de projet (ADR 0020) : ce qu'il s'est passé, et quand. Ils
// alimentent l'export des KPI (ADR 0021). Un échec d'écriture est journalisé
// sans faire échouer la requête du client : le parcours passe avant la mesure.
import { db } from './db.js';

export type EventType =
  | 'created'
  | 'propositions_shown'
  | 'no_compatible_reference'
  | 'recommendation_confirmed'
  | 'sample_requested'
  | 'expert_requested'
  | 'sample_feedback';

export async function recordEvent(
  projectId: string,
  type: EventType,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO project_events (project_id, type, payload)
       VALUES ($1, $2, $3::jsonb)`,
      [projectId, type, JSON.stringify(payload)],
    );
  } catch (error) {
    console.error(`Événement ${type} non enregistré :`, error);
  }
}

// « Aucune référence compatible » n'est enregistré qu'une fois par lot de
// propositions et par raison : relire le projet ne le répète pas
export async function recordUnmet(
  projectId: string,
  payload: { unmet_reason: string } & Record<string, unknown>,
): Promise<void> {
  try {
    const { rows } = await db.query(
      `SELECT type, payload->>'unmet_reason' AS reason FROM project_events
       WHERE project_id = $1
         AND type IN ('propositions_shown', 'no_compatible_reference')
       ORDER BY at DESC, id DESC LIMIT 1`,
      [projectId],
    );
    const last = rows[0];
    if (
      last?.type === 'no_compatible_reference' &&
      last.reason === payload.unmet_reason
    ) {
      return;
    }
  } catch (error) {
    console.error('Lecture des événements impossible :', error);
    return;
  }
  await recordEvent(projectId, 'no_compatible_reference', payload);
}
