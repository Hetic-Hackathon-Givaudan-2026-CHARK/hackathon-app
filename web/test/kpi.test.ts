// Tests des formules du contrat commun (docs/contrats/analytics-contrat.md)
// et de la cohérence des filtres avec les cas de l'équipe Data
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import {
  applyFilters,
  choicesOf,
  computeKpis,
  type FactRow,
  type Filters,
  type Kpis,
  median,
  rate,
  sameKpis,
} from '../src/kpi.ts';

const row = (fields: Partial<FactRow>): FactRow => ({
  project_id: 'P',
  source: 'app',
  is_synthetic: false,
  client_id: 'app-000000000000',
  created_at: '2026-10-01T09:00:00Z',
  universe: 'flavor',
  application: 'Boisson protéinée',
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
  ...fields,
});

// 6 projets : 2 succès autonomes, 1 confirmé après l'échantillon, 1 avec
// expert, 1 sans référence compatible, 1 exclu
const ROWS: FactRow[] = [
  row({
    project_id: 'A',
    recommendation_confirmed_at: '2026-10-01T10:00:00Z',
    sample_requested_at: '2026-10-01T10:05:00Z',
    time_to_sample_hours: 1,
    sample_feedback_decision: 'validate',
    sample_feedback_score: 9,
    status: 'validated',
  }),
  row({
    project_id: 'B',
    universe: 'fragrance',
    application: 'Savon ou gel douche',
    family_requested: 'Floral',
    recommendation_confirmed_at: '2026-10-02T10:00:00Z',
    sample_requested_at: '2026-10-02T10:00:00Z',
    time_to_sample_hours: 3,
    sample_feedback_decision: 'modify',
    sample_feedback_score: 5,
    status: 'testing',
  }),
  row({
    project_id: 'C',
    recommendation_confirmed_at: '2026-10-03T12:00:00Z',
    sample_requested_at: '2026-10-03T11:00:00Z',
    time_to_sample_hours: 6,
    status: 'shipped',
  }),
  row({
    project_id: 'D',
    recommendation_confirmed_at: '2026-10-04T10:00:00Z',
    sample_requested_at: '2026-10-04T11:00:00Z',
    expert_requested: true,
    time_to_sample_hours: 10,
    status: 'sample_preparing',
  }),
  row({
    project_id: 'E',
    universe: 'fragrance',
    application: 'Bougie ou parfum d’ambiance',
    family_requested: 'Boisé',
    has_compatible_reference: false,
    unmet_reason: 'allergen',
    expert_requested: true,
    status: 'expert_requested',
    created_at: '2026-11-05T09:00:00Z',
  }),
  row({
    project_id: 'X',
    excluded_from_kpi: true,
    recommendation_confirmed_at: '2026-10-01T10:00:00Z',
    sample_requested_at: '2026-10-01T10:05:00Z',
  }),
];

describe('formules du contrat', () => {
  const kpis = computeKpis(ROWS);

  test('north_star : confirmée avant l’échantillon, sans expert, sur les projets initiés', () => {
    // A et B sur 5 projets non exclus (C confirmé après, D avec expert)
    assert.equal(kpis.north_star, 2 / 5);
  });

  test('proposal_to_sample : échantillons sur projets avec référence compatible', () => {
    assert.equal(kpis.proposal_to_sample, 4 / 4);
  });

  test('median_time_to_sample_hours : médiane des valeurs renseignées', () => {
    // 1, 3, 6, 10 → (3 + 6) / 2
    assert.equal(kpis.median_time_to_sample_hours, 4.5);
    assert.equal(median([7, 1, 3]), 3);
  });

  test('no_compatible_reference_rate', () => {
    assert.equal(kpis.no_compatible_reference_rate, 1 / 5);
  });

  test('sample_validation_rate : KPI distinct, sur les projets avec un avis', () => {
    assert.equal(kpis.sample_validation_rate, 1 / 2);
  });

  test('funnel : cumulatif, chaque étape exige la précédente', () => {
    assert.deepEqual(kpis.funnel, [
      { stage: 'initiated', count: 5 },
      { stage: 'compatible_reference', count: 4 },
      { stage: 'recommendation_confirmed', count: 4 },
      { stage: 'sample_requested', count: 4 },
      { stage: 'sample_validated', count: 1 },
    ]);
    // Un échantillon demandé sans confirmation (projet ancien) ou sans
    // référence compatible ne compte plus aux étapes suivantes
    const legacy = computeKpis([
      row({
        project_id: 'L',
        sample_requested_at: '2026-10-01T10:00:00Z',
        sample_feedback_decision: 'validate',
      }),
      row({
        project_id: 'N',
        has_compatible_reference: false,
        recommendation_confirmed_at: '2026-10-01T10:00:00Z',
        sample_requested_at: '2026-10-01T11:00:00Z',
      }),
    ]);
    assert.deepEqual(legacy.funnel, [
      { stage: 'initiated', count: 2 },
      { stage: 'compatible_reference', count: 1 },
      { stage: 'recommendation_confirmed', count: 0 },
      { stage: 'sample_requested', count: 0 },
      { stage: 'sample_validated', count: 0 },
    ]);
  });

  test('unmet_heatmap et families_requested sont séparés par univers', () => {
    assert.deepEqual(kpis.unmet_heatmap, [
      {
        universe: 'fragrance',
        application: 'Bougie ou parfum d’ambiance',
        family_requested: 'Boisé',
        count: 1,
      },
    ]);
    const flavorGourmand = kpis.families_requested.find(
      (item) =>
        item.universe === 'flavor' && item.family_requested === 'Gourmand',
    );
    assert.equal(flavorGourmand?.count, 3);
    assert.ok(
      kpis.families_requested.every((item) =>
        ['flavor', 'fragrance'].includes(item.universe),
      ),
    );
  });

  test('un dénominateur nul donne null, jamais 0', () => {
    assert.equal(rate(0, 0), null);
    const empty = computeKpis([]);
    assert.equal(empty.north_star, null);
    assert.equal(empty.proposal_to_sample, null);
    assert.equal(empty.median_time_to_sample_hours, null);
    assert.equal(empty.no_compatible_reference_rate, null);
    assert.equal(empty.sample_validation_rate, null);
    const noFeedback = computeKpis([row({})]);
    assert.equal(noFeedback.sample_validation_rate, null);
    assert.equal(noFeedback.north_star, 0);
  });

  test('les lignes exclues ne comptent nulle part', () => {
    assert.equal(computeKpis([ROWS[5]]).north_star, null);
  });
});

describe('filtres', () => {
  test('période : les deux jours de borne sont inclus', () => {
    const october = applyFilters(ROWS, {
      period: { from: '2026-10-01', to: '2026-10-31' },
    });
    assert.deepEqual(
      october.map((item) => item.project_id),
      ['A', 'B', 'C', 'D', 'X'],
    );
    const oneDay = applyFilters(ROWS, {
      period: { from: '2026-11-05', to: '2026-11-05' },
    });
    assert.deepEqual(
      oneDay.map((item) => item.project_id),
      ['E'],
    );
  });

  test('univers, application, famille et statut se combinent', () => {
    const filters: Filters = { universe: 'fragrance', status: 'testing' };
    assert.deepEqual(
      applyFilters(ROWS, filters).map((item) => item.project_id),
      ['B'],
    );
    assert.equal(
      computeKpis(applyFilters(ROWS, { universe: 'fragrance' })).north_star,
      1 / 2,
    );
    assert.equal(
      applyFilters(ROWS, {
        application: 'Savon ou gel douche',
        family: 'Floral',
      }).length,
      1,
    );
  });

  test('sameKpis ignore l’ordre des tableaux et des clés', () => {
    const kpis = computeKpis(ROWS);
    const shuffled: Partial<Kpis> = {
      ...kpis,
      families_requested: [...kpis.families_requested]
        .reverse()
        .map(({ count, family_requested, universe }) => ({
          count,
          family_requested,
          universe,
        })),
    };
    assert.deepEqual(sameKpis(kpis, shuffled), []);
    assert.deepEqual(sameKpis(kpis, { ...kpis, north_star: 0.9 }), [
      'north_star',
    ]);
  });
});

// Les cas de l'équipe Data : mêmes KPI attendus après les mêmes filtres
// (ADR 0021). Sauté tant que le fichier n'est pas livré.
const CASES = new URL('../../docs/contrats/filter_cases.json', import.meta.url);
const SNAPSHOT = new URL(
  '../../docs/contrats/analytics-snapshot.json',
  import.meta.url,
);

describe('cas de filtres de l’équipe Data', () => {
  const delivered = existsSync(CASES);
  test(
    'filter_cases.json',
    {
      skip: delivered
        ? false
        : 'docs/contrats/filter_cases.json pas encore livré par l’équipe Data',
    },
    () => {
      const file = JSON.parse(readFileSync(CASES, 'utf8'));
      const rows: FactRow[] =
        file.rows ?? JSON.parse(readFileSync(SNAPSHOT, 'utf8')).projects_fact;
      assert.ok(Array.isArray(file.cases) && file.cases.length > 0);
      for (const item of file.cases) {
        const kpis = computeKpis(applyFilters(rows, item.filters ?? {}));
        assert.deepEqual(
          sameKpis(kpis, item.expected),
          [],
          `Cas « ${item.name} » : KPI différents`,
        );
      }
    },
  );

  // L'instantané livré porte aussi les KPI calculés par Pandas, entonnoir et
  // carte de chaleur compris : le tableau de bord doit retrouver les mêmes.
  test(
    'analytics-snapshot.json : mêmes KPI que le pipeline, sans filtre',
    {
      skip: existsSync(SNAPSHOT)
        ? false
        : 'docs/contrats/analytics-snapshot.json pas encore livré',
    },
    () => {
      const snapshot = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
      assert.equal(snapshot.contract_version, '1.0');
      assert.deepEqual(
        sameKpis(computeKpis(snapshot.projects_fact), snapshot.kpis),
        [],
      );
    },
  );

  // #56 : des lignes synthétiques ont une application, un statut ou un brief
  // absents (le contrat Data le permet). Les choix des filtres du tableau de
  // bord ne doivent ni planter ni proposer une valeur vide.
  test(
    'analytics-snapshot.json : choix des filtres malgré les valeurs absentes',
    {
      skip: existsSync(SNAPSHOT)
        ? false
        : 'docs/contrats/analytics-snapshot.json pas encore livré',
    },
    () => {
      const rows: FactRow[] = JSON.parse(
        readFileSync(SNAPSHOT, 'utf8'),
      ).projects_fact;
      assert.ok(
        rows.some((item) => item.application === null),
        'l’instantané livré contient une application absente',
      );
      for (const field of [
        'application',
        'family_requested',
        'status',
      ] as const) {
        const choices = choicesOf(rows, field);
        assert.ok(choices.length > 0, field);
        assert.ok(
          choices.every(
            (choice) => typeof choice === 'string' && choice !== '',
          ),
          field,
        );
        assert.deepEqual(
          choices,
          [...new Set(choices)].sort((a, b) => a.localeCompare(b, 'fr')),
          `${field} : sans doublon, trié`,
        );
      }
    },
  );
});

describe('choix des filtres', () => {
  test('valeurs distinctes et triées, sans valeur absente ni vide', () => {
    const rows = [
      row({ application: 'Produit laitier' }),
      row({ application: null }),
      row({ application: 'Biscuit ou confiserie' }),
      row({ application: '' }),
      row({ application: 'Produit laitier' }),
    ];
    assert.deepEqual(choicesOf(rows, 'application'), [
      'Biscuit ou confiserie',
      'Produit laitier',
    ]);
    assert.deepEqual(choicesOf([row({ status: null })], 'status'), []);
  });
});
