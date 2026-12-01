// Versions d'échantillon et avis du client (retour après test).
//
// Politique de la FAQ du service Data : V1 à V3 incluses, 350 € par version
// à partir de la V4 ; une rectification prend environ 3 semaines. Les
// versions sont toujours lues pour un projet déjà filtré par client
// (ADR 0011).
import { db } from './db.js';

export const FREE_VERSIONS = 3;
export const VERSION_FEE_EUR = 350;
export const RECTIFICATION_DAYS = 21;

export const feeFor = (version: number) =>
  version > FREE_VERSIONS ? VERSION_FEE_EUR : 0;

export type SampleVersion = {
  version: number;
  orderedAt: string;
  request?: string;
  score?: number;
  comment?: string;
  decision?: 'validate' | 'modify';
  fee: number;
};

type VersionRow = {
  version: number;
  ordered_at: Date;
  fee: number;
  score: number | null;
  comment: string | null;
  decision: 'validate' | 'modify' | null;
};

// De la plus ancienne à la plus récente. La demande qui a produit une
// version est le commentaire de la version précédente.
export async function loadVersions(
  projectId: string,
): Promise<SampleVersion[]> {
  const { rows } = await db.query<VersionRow>(
    `SELECT version, ordered_at, fee, score, comment, decision
     FROM sample_versions WHERE project_id = $1 ORDER BY version`,
    [projectId],
  );
  return rows.map((row, index) => {
    const previous = rows[index - 1];
    return {
      version: row.version,
      orderedAt: row.ordered_at.toISOString(),
      ...(previous?.decision === 'modify' &&
        previous.comment && { request: previous.comment }),
      ...(row.score !== null && { score: row.score }),
      ...(row.comment && { comment: row.comment }),
      ...(row.decision && { decision: row.decision }),
      fee: row.fee,
    };
  });
}

export type Feedback = {
  score: number;
  comment: string;
  decision: 'validate' | 'modify';
};

// Un avis valide, ou le message d'erreur à renvoyer
export function parseFeedback(body: unknown): Feedback | string {
  const { score, comment, decision } = (body ?? {}) as Record<string, unknown>;
  if (
    !Number.isInteger(score) ||
    (score as number) < 0 ||
    (score as number) > 10
  ) {
    return 'Note attendue : un entier de 0 à 10';
  }
  if (decision !== 'validate' && decision !== 'modify') {
    return 'Décision inconnue (validate ou modify)';
  }
  if (comment !== undefined && typeof comment !== 'string') {
    return 'Commentaire invalide';
  }
  const text = (comment ?? '').trim().slice(0, 1000);
  if (decision === 'modify' && text.length < 5) {
    return 'Dites ce qu’il faut changer pour préparer la version suivante';
  }
  return { score: score as number, comment: text, decision };
}
