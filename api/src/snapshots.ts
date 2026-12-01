// Instantanés des KPI (ADR 0021) : les lignes projects_fact que lit le
// tableau de bord CHARK Intelligence, avec leur date et leur source.
import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { db } from './db.js';
import { exportFacts, type ProjectFact } from './facts.js';
import { pseudonymize, pseudonymizeSynthetic } from './pseudonym.js';

// Version du contrat commun Data ↔ Tech (docs/contrats/analytics-contrat.md)
export const CONTRACT_VERSION = '1.0';

export type Kpis = Record<string, unknown>;

export type KpiSnapshot = {
  source: 'data' | 'app_export' | 'file';
  generatedAt: string;
  basedOn?: { source: 'data' | 'file'; generatedAt: string };
  warning?: string;
  rows: ProjectFact[];
  kpis?: Kpis;
};

// L'enveloppe du pipeline Data, qui est aussi celle du fichier livré
// (docs/contrats/analytics-contrat.md)
export type DataEnvelope = {
  generated_at: string;
  projects_fact: ProjectFact[];
  kpis?: Kpis;
};

const UNIVERSES = new Set(['flavor', 'fragrance']);
const SOURCES = new Set(['synthetic', 'app']);

// Une ligne exploitable : les colonnes dont dépendent les filtres et les KPI
function isFact(row: unknown): row is ProjectFact {
  if (!row || typeof row !== 'object') return false;
  const fact = row as Record<string, unknown>;
  return (
    typeof fact.project_id === 'string' &&
    SOURCES.has(fact.source as string) &&
    UNIVERSES.has(fact.universe as string) &&
    typeof fact.created_at === 'string' &&
    !Number.isNaN(Date.parse(fact.created_at)) &&
    typeof fact.has_compatible_reference === 'boolean'
  );
}

// Cloisonnement (ADR 0020) : aucune ligne venue du service Data ou de
// l'instantané livré n'expose un identifiant CL-… dans l'API interne
function withoutClientIds(row: ProjectFact): ProjectFact {
  const clientId = row.client_id;
  if (typeof clientId !== 'string' || !/^CL-\d+$/.test(clientId)) return row;
  return {
    ...row,
    client_id:
      row.source === 'synthetic'
        ? pseudonymizeSynthetic(clientId)
        : pseudonymize(clientId),
  };
}

export function parseEnvelope(value: unknown): DataEnvelope | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { generated_at, projects_fact, kpis } = value as Record<
    string,
    unknown
  >;
  if (
    typeof generated_at !== 'string' ||
    Number.isNaN(Date.parse(generated_at)) ||
    !Array.isArray(projects_fact)
  ) {
    return undefined;
  }
  return {
    generated_at: new Date(generated_at).toISOString(),
    projects_fact: projects_fact.filter(isFact).map(withoutClientIds),
    ...(typeof kpis === 'object' && kpis !== null
      ? { kpis: kpis as Kpis }
      : {}),
  };
}

// L'instantané livré dans le dépôt par l'équipe Data, s'il existe
export async function deliveredSnapshot(): Promise<DataEnvelope | undefined> {
  try {
    const text = await readFile(config.analyticsSnapshotFile, 'utf8');
    return parseEnvelope(JSON.parse(text));
  } catch {
    return undefined;
  }
}

// Les lignes synthétiques d'une base, plus les projets de l'application
// exportés à l'instant, signalés « hors pipeline »
export async function withFreshExport(
  base:
    | { source: 'data' | 'file'; generatedAt: string; rows: ProjectFact[] }
    | undefined,
  warning: string,
  exported?: ProjectFact[],
): Promise<KpiSnapshot> {
  const app = (exported ?? (await exportFacts())).map((row) => ({
    ...row,
    data_quality_flags: [
      ...row.data_quality_flags,
      'exported_without_pipeline',
    ],
  }));
  const synthetic =
    base?.rows.filter((row) => row.source === 'synthetic') ?? [];
  return {
    source: 'app_export',
    generatedAt: new Date().toISOString(),
    ...(base && {
      basedOn: { source: base.source, generatedAt: base.generatedAt },
    }),
    warning,
    rows: [...synthetic, ...app],
  };
}

type Base = {
  source: 'data' | 'file';
  generatedAt: string;
  rows: ProjectFact[];
};

// --- Instantanés enregistrés (table kpi_snapshots) ---

async function latestStored(): Promise<KpiSnapshot | undefined> {
  const { rows } = await db.query(
    `SELECT source, generated_at, based_on, warning, payload
     FROM kpi_snapshots ORDER BY created_at DESC, id DESC LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return undefined;
  return {
    source: row.source,
    generatedAt: row.generated_at.toISOString(),
    ...(row.based_on && { basedOn: row.based_on }),
    ...(row.warning && { warning: row.warning }),
    rows: row.payload.rows,
    ...(row.payload.kpis && { kpis: row.payload.kpis }),
  };
}

async function store(snapshot: KpiSnapshot): Promise<void> {
  await db.query(
    `INSERT INTO kpi_snapshots
       (source, generated_at, based_on, warning, payload)
     VALUES ($1, $2, $3::jsonb, $4, $5::jsonb)`,
    [
      snapshot.source,
      snapshot.generatedAt,
      snapshot.basedOn ? JSON.stringify(snapshot.basedOn) : null,
      snapshot.warning ?? null,
      JSON.stringify({
        rows: snapshot.rows,
        ...(snapshot.kpis && { kpis: snapshot.kpis }),
      }),
    ],
  );
}

// D'où viennent les lignes synthétiques quand le service Data ne répond
// pas : le dernier instantané en base, sinon le fichier livré
async function syntheticBase(): Promise<Base | undefined> {
  const stored = await latestStored();
  if (stored?.source === 'data') {
    return {
      source: 'data',
      generatedAt: stored.generatedAt,
      rows: stored.rows,
    };
  }
  if (stored?.source === 'app_export' && stored.basedOn) {
    return { ...stored.basedOn, rows: stored.rows };
  }
  const file = await deliveredSnapshot();
  return (
    file && {
      source: 'file',
      generatedAt: file.generated_at,
      rows: file.projects_fact,
    }
  );
}

const BASE_LABELS: Record<Base['source'], string> = {
  data: 'dernier instantané du pipeline Data',
  file: 'fichier livré par l’équipe Data',
};

function fallbackWarning(reason: string, base: Base | undefined): string {
  return `${reason} : ${
    base
      ? `lignes synthétiques du ${BASE_LABELS[base.source]}`
      : 'aucune ligne synthétique disponible'
  }, projets de l’application exportés à l’instant, sans passage par le pipeline.`;
}

// --- Le pipeline Pandas de l'équipe Data ---

async function callPipeline(rows: ProjectFact[]): Promise<DataEnvelope> {
  const response = await fetch(`${config.dataApiUrl}/analytics/refresh`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      // Sans cet en-tête, ngrok renvoie sa page d'avertissement (ADR 0008)
      'ngrok-skip-browser-warning': 'true',
    },
    body: JSON.stringify({
      contract_version: CONTRACT_VERSION,
      exported_at: new Date().toISOString(),
      projects_fact: rows,
    }),
    signal: AbortSignal.timeout(config.dataAnalyticsTimeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const envelope = parseEnvelope(await response.json());
  if (!envelope) throw new Error('réponse hors contrat');
  return envelope;
}

function reasonOf(error: unknown): string {
  const name = (error as Error).name;
  if (name === 'TimeoutError' || name === 'AbortError') {
    return 'Service Data trop lent (délai dépassé)';
  }
  const message = (error as Error).message;
  if (message === 'HTTP 404') {
    return 'Service Data sans route /analytics/refresh (HTTP 404)';
  }
  if (message.startsWith('HTTP') || message === 'réponse hors contrat') {
    return `Service Data en erreur (${message})`;
  }
  return 'Service Data injoignable';
}

// « Actualiser » : export, pipeline Data, instantané enregistré ; sinon le
// repli de l'ADR 0021, enregistré lui aussi
export async function refreshSnapshot(): Promise<KpiSnapshot> {
  const exported = await exportFacts();
  let reason = 'Service Data non configuré (DATA_API_URL vide)';
  if (config.dataApiUrl) {
    try {
      const envelope = await callPipeline(exported);
      const snapshot: KpiSnapshot = {
        source: 'data',
        generatedAt: envelope.generated_at,
        rows: envelope.projects_fact,
        ...(envelope.kpis && { kpis: envelope.kpis }),
      };
      await store(snapshot);
      return snapshot;
    } catch (error) {
      reason = reasonOf(error);
      console.warn(`Actualisation des KPI : ${reason}`);
    }
  }
  const base = await syntheticBase();
  const snapshot = await withFreshExport(
    base,
    fallbackWarning(reason, base),
    exported,
  );
  await store(snapshot);
  return snapshot;
}

// Ce que lit le tableau de bord à l'ouverture : le dernier instantané ; sans
// instantané, le fichier livré et l'export du moment, sans l'enregistrer
export async function currentSnapshot(): Promise<KpiSnapshot> {
  const stored = await latestStored();
  if (stored) return stored;
  const file = await deliveredSnapshot();
  const base: Base | undefined = file && {
    source: 'file',
    generatedAt: file.generated_at,
    rows: file.projects_fact,
  };
  return withFreshExport(
    base,
    fallbackWarning('Pas encore d’actualisation par le pipeline Data', base),
  );
}
