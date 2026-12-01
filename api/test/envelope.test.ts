// Cloisonnement des lignes reçues du service Data (ADR 0020 et 0021) :
// l'API interne n'expose jamais un identifiant client CL-…
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { parseEnvelope } from '../src/snapshots.ts';

const SNAPSHOT = new URL(
  '../../docs/contrats/analytics-snapshot.json',
  import.meta.url,
);

describe('enveloppe du service Data', () => {
  test('les identifiants CL-… deviennent des pseudonymes syn-… ou app-…', () => {
    const envelope = parseEnvelope({
      generated_at: '2026-12-01T09:00:00Z',
      projects_fact: [
        { ...base, project_id: 'S1', source: 'synthetic', client_id: 'CL-002' },
        { ...base, project_id: 'S2', source: 'synthetic', client_id: 'CL-002' },
        { ...base, project_id: 'S3', source: 'synthetic', client_id: 'CL-003' },
        { ...base, project_id: 'A1', source: 'app', client_id: 'CL-002' },
        {
          ...base,
          project_id: 'A2',
          source: 'app',
          client_id: 'app-0123456789ab',
        },
      ],
    });
    assert.ok(envelope);
    const ids = Object.fromEntries(
      envelope.projects_fact.map((row) => [row.project_id, row.client_id]),
    );
    assert.match(ids.S1, /^syn-[0-9a-f]{12}$/);
    // Même client synthétique, même pseudonyme ; clients différents, pseudonymes différents
    assert.equal(ids.S1, ids.S2);
    assert.notEqual(ids.S1, ids.S3);
    assert.match(ids.A1, /^app-[0-9a-f]{12}$/);
    // Un pseudonyme synthétique ne recoupe jamais celui d'un projet de l'application
    assert.notEqual(ids.S1.slice(4), ids.A1.slice(4));
    assert.equal(ids.A2, 'app-0123456789ab');
    assert.doesNotMatch(JSON.stringify(envelope), /CL-\d+/);
  });

  test('l’instantané livré par l’équipe Data ne fuit aucun identifiant CL-…', () => {
    const envelope = parseEnvelope(JSON.parse(readFileSync(SNAPSHOT, 'utf8')));
    assert.ok(envelope && envelope.projects_fact.length > 0);
    assert.doesNotMatch(JSON.stringify(envelope.projects_fact), /CL-\d+/);
  });
});

const base = {
  is_synthetic: true,
  created_at: '2026-10-01T09:00:00Z',
  universe: 'flavor',
  application: 'yaourt',
  family_requested: 'Gourmand',
  status: 'draft',
  brief: 'Un brief',
  has_compatible_reference: true,
  unmet_reason: null,
  recommendation_confirmed_at: null,
  sample_requested_at: null,
  expert_requested: false,
  time_to_sample_hours: null,
  sample_feedback_decision: null,
  sample_feedback_score: null,
  data_quality_flags: [],
  excluded_from_kpi: false,
};
