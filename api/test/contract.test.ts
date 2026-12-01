// Contrat du service Data (ADR 0008 et 0022) : la copie de son /openapi.json,
// docs/contrats/data-api.openapi.json, décrit bien les champs que l'API lit.
// Après chaque nouvelle copie, ce test dit si l'API doit suivre.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { FUNNEL_STAGES } from '../../web/src/kpi.ts';

type Schema = {
  $ref?: string;
  type?: string;
  required?: string[];
  enum?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  anyOf?: Schema[];
};
type Operation = {
  requestBody?: { content: Record<string, { schema: Schema }> };
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
};

const contract: {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
} = JSON.parse(
  readFileSync(
    new URL('../../docs/contrats/data-api.openapi.json', import.meta.url),
    'utf8',
  ),
);

// Le schéma nommé derrière une référence, ou le schéma lui-même
const resolve = (schema: Schema | undefined): Schema => {
  assert.ok(schema, 'schéma absent du contrat');
  if (!schema.$ref) return schema;
  const name = schema.$ref.replace('#/components/schemas/', '');
  const target = contract.components.schemas[name];
  assert.ok(target, `schéma ${name} absent du contrat`);
  return target;
};
const json = (body?: { content?: Record<string, { schema: Schema }> }) =>
  resolve(body?.content?.['application/json']?.schema);
const requires = (schema: Schema, fields: string[]) => {
  for (const field of fields) {
    assert.ok(schema.required?.includes(field), `champ ${field} non garanti`);
  }
};

describe('contrat du service Data', () => {
  test('POST /search accepte le corps envoyé par data.ts', () => {
    const request = json(contract.paths['/search'].post.requestBody);
    assert.ok(request.properties?.question && request.properties.top_k);
    for (const domain of ['dairy_aroma', 'fragrance', 'all']) {
      assert.ok(request.properties.domain.enum?.includes(domain), domain);
    }
  });

  test('chaque source de /search porte les champs lus par data.ts', () => {
    const response = json(contract.paths['/search'].post.responses['200']);
    const source = resolve(response.items);
    requires(source, ['document_type', 'text']);
    // product_id, client_id et reference sont des clés libres de metadata :
    // le contrat ne les type pas (vérifiées sur le service le 2026-12-01)
    assert.equal(source.properties?.metadata.type, 'object');
  });

  test('POST /analytics/refresh : l’envoi et la réponse de snapshots.ts', () => {
    const route = contract.paths['/analytics/refresh'].post;
    const sent = resolve(json(route.requestBody).anyOf?.[0]);
    for (const field of ['contract_version', 'exported_at', 'projects_fact']) {
      assert.ok(sent.properties?.[field], `champ ${field} non accepté`);
    }
    const result = json(route.responses['200']);
    requires(result, [
      'contract_version',
      'generated_at',
      'projects_fact',
      'kpis',
    ]);
  });

  test('projects_fact et kpis suivent le contrat commun', () => {
    const { schemas } = contract.components;
    requires(schemas.ProjectFact, [
      'project_id',
      'source',
      'is_synthetic',
      'client_id',
      'created_at',
      'universe',
      'application',
      'family_requested',
      'status',
      'brief',
      'has_compatible_reference',
      'unmet_reason',
      'recommendation_confirmed_at',
      'sample_requested_at',
      'expert_requested',
      'time_to_sample_hours',
      'sample_feedback_decision',
      'sample_feedback_score',
      'data_quality_flags',
      'excluded_from_kpi',
    ]);
    requires(schemas.ContractKpis, [
      'north_star',
      'proposal_to_sample',
      'median_time_to_sample_hours',
      'no_compatible_reference_rate',
      'sample_validation_rate',
      'funnel',
      'unmet_heatmap',
      'families_requested',
    ]);
    // Les étapes de l'entonnoir sont celles du tableau de bord (kpi.ts)
    assert.deepEqual(schemas.FunnelStage.properties?.stage.enum, [
      ...FUNNEL_STAGES,
    ]);
  });
});
