// « Suivi des commandes » du tableau de bord (#89) : ce qui y figure, sans
// doublon avec « Mes projets », et le tag de chaque carte
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  type AlertKind,
  alertsFor,
  alertTag,
  pendingCount,
} from '../src/alerts.ts';
import type { Order, ProjectSummary, Status } from '../src/api.ts';
import { setLang } from '../src/i18n/index.ts';

setLang('fr');
const NOW = Date.parse('2026-12-02T12:00:00Z');

const project = (status: Status, id = status): ProjectSummary => ({
  id,
  name: `Projet ${status}`,
  status,
  updatedAt: '2026-12-01T10:00:00Z',
  universe: 'flavor',
  productName: 'Mangue Passion',
  version: 1,
});

const order = (fields: Partial<Order>): Order => ({
  id: 'ORD-1',
  product: {
    id: 'PR-001',
    reference: 'FLV-201',
    name: 'Mangue Passion',
    universe: 'flavor',
  },
  market: 'France',
  status: 'producing',
  orderedAt: '2026-11-01',
  productId: 'PR-001',
  quantityKg: 100,
  unitPriceEurKg: 48,
  discountPct: 0,
  amountEur: 4800,
  moqKg: 5,
  estimatedDelivery: '2027-02-15',
  ...fields,
});

describe('suivi des commandes', () => {
  test('un brief validé n’a pas de carte : il est déjà dans « Mes projets »', () => {
    assert.deepEqual(alertsFor([project('brief_validated')], [], NOW), []);
    assert.deepEqual(alertsFor([project('draft')], [], NOW), []);
  });

  test('une demande à un expert a sa carte, qui ouvre son suivi', () => {
    const [alert] = alertsFor([project('expert_requested', 'P1')], [], NOW);
    assert.equal(alert.kind, 'expert');
    assert.equal(alert.projectId, 'P1');
  });

  test('échantillons et version validée gardent leur carte', () => {
    const kinds = alertsFor(
      [project('shipped'), project('testing'), project('validated')],
      [],
      NOW,
    ).map(({ kind }) => kind);
    assert.deepEqual(kinds.sort(), ['ready', 'sample', 'sample']);
  });

  test('toute commande en cours a sa carte, même livrée dans plusieurs mois ; une commande livrée ou annulée, non', () => {
    const alerts = alertsFor(
      [],
      [
        order({ id: 'ORD-LOIN' }),
        order({ id: 'ORD-LIVREE', status: 'delivered' }),
        order({ id: 'ORD-ANNULEE', status: 'cancelled' }),
      ],
      NOW,
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].kind, 'order');
    assert.match(alerts[0].title, /ORD-LOIN/);
  });

  test('une commande en retard passe en tête, en alerte', () => {
    const alerts = alertsFor(
      [project('testing')],
      [order({ id: 'ORD-RETARD', estimatedDelivery: '2026-11-20' })],
      NOW,
    );
    assert.equal(alerts[0].tone, 'warning');
    assert.equal(alerts[0].kind, 'order');
  });

  test('une référence commandée régulièrement propose un réassort', () => {
    const alerts = alertsFor(
      [],
      [
        order({
          id: 'A',
          status: 'delivered',
          orderedAt: '2026-09-01',
          reorderable: true,
        }),
        order({
          id: 'B',
          status: 'delivered',
          orderedAt: '2026-10-11',
          reorderable: true,
        }),
      ],
      NOW,
    );
    assert.deepEqual(
      alerts.map(({ kind }) => kind),
      ['reorder'],
    );
  });

  test('chaque type de carte a son tag', () => {
    const kinds: AlertKind[] = [
      'order',
      'reorder',
      'sample',
      'ready',
      'expert',
    ];
    const tags = kinds.map(alertTag);
    assert.ok(tags.every((tag) => tag.trim().length > 0));
    assert.equal(new Set(tags).size, kinds.length);
    assert.equal(alertTag('order'), 'Commande en cours');
  });

  test('le compteur ne compte que ce qui demande une action ou signale un écart', () => {
    const alerts = alertsFor(
      [project('expert_requested'), project('testing')],
      [],
      NOW,
    );
    assert.equal(pendingCount(alerts), 1);
  });
});
