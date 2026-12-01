-- Schéma du prototype (ADR 0007, 0010 et 0011).
-- Joué au premier démarrage de PostgreSQL. Pour le rejouer sans supprimer
-- db/data/ : npm run db:reset -w api

CREATE TABLE clients (
  id            TEXT PRIMARY KEY CHECK (id ~ '^CL-[0-9]+$'),
  company       TEXT NOT NULL,
  segment       TEXT,
  country       TEXT,
  industry      TEXT,
  language      TEXT,
  account_level TEXT,
  -- Comptes de démo (ADR 0011) : NULL pour les clients sans accès au prototype
  account       TEXT UNIQUE,
  contact_name  TEXT,
  CHECK ((account IS NULL) = (contact_name IS NULL))
);

CREATE TABLE products (
  id          TEXT PRIMARY KEY CHECK (id ~ '^PR-[0-9]+$'),
  reference   TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  -- ADR 0010 : parfums (fragrance) et arômes (flavor) ne se mélangent jamais
  universe    TEXT NOT NULL CHECK (universe IN ('fragrance', 'flavor')),
  family      TEXT,
  profile     TEXT,
  -- Applications recommandées, séparées par des virgules
  application TEXT,
  intensity   TEXT,
  naturalness TEXT,
  certifications TEXT[] NOT NULL DEFAULT '{}',
  allergens   TEXT,
  stability   TEXT,
  dosage      TEXT,
  price_eur_kg   NUMERIC,
  moq_kg         NUMERIC,
  lead_time_days INTEGER,
  markets     TEXT[] NOT NULL DEFAULT '{}',
  -- approved : disponible ; restricted : diffusion restreinte ;
  -- development : en développement (échantillons seulement)
  status      TEXT NOT NULL CHECK (status IN ('approved', 'restricted', 'development')),
  -- Précision du statut tirée du catalogue (« revue réglementaire en cours… »)
  status_note TEXT,
  badges      TEXT[] NOT NULL DEFAULT '{}',
  UNIQUE (id, universe)
);

CREATE TABLE projects (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id           TEXT NOT NULL REFERENCES clients (id),
  name                TEXT NOT NULL,
  universe            TEXT NOT NULL CHECK (universe IN ('fragrance', 'flavor')),
  brief               TEXT NOT NULL,
  -- [{ productId, matchScore, summary, profileHighlight, glossary, reason }]
  propositions        JSONB NOT NULL DEFAULT '[]',
  selected_product_id TEXT,
  -- { temperature, sweetness, naturalness } : les réglages de l'écran 3
  adjustments         JSONB,
  -- { market, volume, launch, constraint } : les 4 questions de l'écran 3 (ADR 0016)
  qualification       JSONB,
  -- Conditions de l'échantillon commandé : offert ou facturé (ADR 0016)
  sample_terms        TEXT CHECK (sample_terms IN ('free', 'paid')),
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'brief_validated', 'sample_preparing',
    'shipped', 'testing', 'validated', 'ordered', 'expert_requested'
  )),
  estimated_delivery  DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- La référence choisie est forcément dans l'univers du projet
  FOREIGN KEY (selected_product_id, universe) REFERENCES products (id, universe)
);

-- Toutes les lectures filtrent par client (ADR 0011), du plus récent au plus ancien
CREATE INDEX projects_client_idx ON projects (client_id, updated_at DESC);

-- Versions d'échantillon d'un projet (V1, V2…) et l'avis du client sur
-- chacune. Toujours lues à travers projects.client_id (ADR 0011).
CREATE TABLE sample_versions (
  project_id  UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  version     INTEGER NOT NULL CHECK (version >= 1),
  ordered_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 0 € jusqu'à la V3, 350 € ensuite (FAQ du service Data)
  fee         INTEGER NOT NULL DEFAULT 0,
  score       SMALLINT CHECK (score BETWEEN 0 AND 10),
  comment     TEXT,
  decision    TEXT CHECK (decision IN ('validate', 'modify')),
  answered_at TIMESTAMPTZ,
  PRIMARY KEY (project_id, version),
  CHECK ((score IS NULL) = (decision IS NULL))
);

-- Commandes et réassorts (ADR 0017). Montants calculés par l'API à partir de
-- la fiche produit et de la FAQ Data ; jamais envoyés par le front.
CREATE SEQUENCE order_number;

CREATE TABLE orders (
  id                 TEXT PRIMARY KEY,
  client_id          TEXT NOT NULL REFERENCES clients (id),
  product_id         TEXT NOT NULL REFERENCES products (id),
  -- Projet de l'application dont la commande est issue (NULL : réassort ou
  -- commande reprise du jeu Data)
  project_id         UUID REFERENCES projects (id),
  quantity_kg        NUMERIC NOT NULL CHECK (quantity_kg > 0),
  unit_price_eur_kg  NUMERIC NOT NULL,
  discount_pct       INTEGER NOT NULL CHECK (discount_pct IN (0, 5, 10)),
  amount_eur         NUMERIC NOT NULL,
  market             TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN (
    'confirmed', 'preparing', 'producing', 'shipped', 'delivered', 'cancelled'
  )),
  ordered_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  estimated_delivery DATE
);

CREATE INDEX orders_client_idx ON orders (client_id, ordered_at DESC);

CREATE TABLE sessions (
  -- SHA-256 du jeton du cookie `sid` : le jeton en clair n'est jamais stocké
  token_hash TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '12 hours'
);
