-- Instantanés des KPI du tableau de bord CHARK Intelligence (ADR 0021).
-- Rejouable, comme 003 et 004 : base neuve, `npm run db:reset -w api` ou base
-- existante (psql -f db/init/005-instantanes-kpi.sql).
CREATE TABLE IF NOT EXISTS kpi_snapshots (
  id           BIGSERIAL PRIMARY KEY,
  -- Moment de l'actualisation dans l'application
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- data : réponse du pipeline Pandas de l'équipe Data ;
  -- app_export : service Data injoignable, lignes synthétiques de `based_on`
  -- et projets de l'application exportés à l'instant
  source       TEXT NOT NULL CHECK (source IN ('data', 'app_export')),
  -- Date du calcul annoncée par le pipeline (ou de l'export, en repli)
  generated_at TIMESTAMPTZ NOT NULL,
  -- En repli : { source, generatedAt } de l'instantané d'origine
  based_on     JSONB,
  warning      TEXT,
  -- { rows: projects_fact[], kpis? }
  payload      JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS kpi_snapshots_recent_idx
  ON kpi_snapshots (created_at DESC);
