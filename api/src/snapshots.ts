// Instantanés des KPI (ADR 0021) : les lignes projects_fact que lit le
// tableau de bord CHARK Intelligence, avec leur date et leur source.
import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { exportFacts, type ProjectFact } from './facts.js';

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
    projects_fact: projects_fact.filter(isFact),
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
): Promise<KpiSnapshot> {
  const app = (await exportFacts()).map((row) => ({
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

// Ce que lit le tableau de bord à l'ouverture
export async function currentSnapshot(): Promise<KpiSnapshot> {
  const file = await deliveredSnapshot();
  return withFreshExport(
    file && {
      source: 'file',
      generatedAt: file.generated_at,
      rows: file.projects_fact,
    },
    file
      ? 'Projets de l’application exportés à l’instant, sans passage par le pipeline Data ; lignes synthétiques du fichier livré par l’équipe Data.'
      : 'Projets de l’application exportés à l’instant, sans passage par le pipeline Data. L’équipe Data n’a pas encore livré d’instantané.',
  );
}
