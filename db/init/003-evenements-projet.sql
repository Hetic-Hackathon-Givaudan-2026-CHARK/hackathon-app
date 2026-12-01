-- Événements de projet et confirmation de la recommandation (ADR 0020).
-- Rejouable : joué par PostgreSQL sur une base neuve et par
-- `npm run db:reset -w api`, il s'applique aussi tel quel à une base
-- existante (psql -f db/init/003-evenements-projet.sql).

-- Le produit du client, donné dans la conversation (critère « application »)
ALTER TABLE projects ADD COLUMN IF NOT EXISTS application TEXT;

-- Le client a confirmé que la recommandation correspond à son besoin. Remis à
-- NULL si la référence change ou si les propositions sont relancées.
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS recommendation_confirmed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS project_events (
  id         BIGSERIAL PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN (
    'created', 'propositions_shown', 'no_compatible_reference',
    'recommendation_confirmed', 'sample_requested', 'expert_requested',
    'sample_feedback'
  )),
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload    JSONB NOT NULL DEFAULT '{}'
);

-- Les événements se lisent toujours par projet, dans l'ordre
CREATE INDEX IF NOT EXISTS project_events_project_idx
  ON project_events (project_id, at);
