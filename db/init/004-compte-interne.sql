-- Compte interne Givaudan pour le tableau de bord CHARK Intelligence
-- (ADR 0020). Rejouable, comme 003 : base neuve, `npm run db:reset -w api`
-- ou base existante (psql -f db/init/004-compte-interne.sql).

-- Les membres de l'équipe Givaudan : distincts des clients, ils n'ont aucun
-- client_id et ne passent jamais par les routes client
CREATE TABLE IF NOT EXISTS staff (
  id      TEXT PRIMARY KEY CHECK (id ~ '^GV-[0-9]+$'),
  -- Compte de démonstration, sans mot de passe (comme ADR 0011)
  account TEXT NOT NULL UNIQUE,
  name    TEXT NOT NULL,
  team    TEXT NOT NULL
);

INSERT INTO staff (id, account, name, team)
VALUES ('GV-001', 'givaudan', 'Équipe CHARK Intelligence', 'Givaudan · pilotage commercial')
ON CONFLICT (id) DO NOTHING;

-- Une session porte soit un client, soit un membre de l'équipe, jamais les deux
ALTER TABLE sessions ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS staff_id TEXT REFERENCES staff (id) ON DELETE CASCADE;
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_one_owner;
ALTER TABLE sessions
  ADD CONSTRAINT sessions_one_owner CHECK ((client_id IS NULL) <> (staff_id IS NULL));
