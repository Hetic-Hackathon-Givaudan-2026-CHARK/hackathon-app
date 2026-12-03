// Tableau de bord interne CHARK Intelligence (ADR 0020 et 0021). Il lit un
// instantané des lignes projects_fact, applique les filtres et recalcule les
// KPI avec les formules du contrat (kpi.ts), puis dessine les graphiques en
// SVG (charts.ts). Session interne Givaudan obligatoire.
import './style.css';
import './intelligence.css';
import { fillBrandSlots } from './brand';
import { bars, groupedBars, heatmap, UNIVERSE_COLORS } from './charts';
import {
  applyFilters,
  choicesOf,
  computeKpis,
  type FactRow,
  type Filters,
  FUNNEL_STAGES,
  type FunnelStage,
  type Kpis,
  ratioParts,
  sameKpis,
  type Universe,
  type UnmetReason,
} from './kpi';
import { formatDateTime, STATUS_LABELS, UNIVERSE_LABELS } from './labels';

type Snapshot = {
  source: 'data' | 'app_export' | 'file';
  generatedAt: string;
  basedOn?: { source: 'data' | 'file'; generatedAt: string };
  warning?: string;
  rows: FactRow[];
  kpis?: Partial<Kpis>;
};

type Staff = { id: string; name: string; team: string };

type Child = Node | string | null | undefined | false;

// Crée un élément ; les textes passent par des nœuds texte (les briefs sont
// des données, jamais du HTML)
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'function') {
      element.addEventListener(key, value as EventListener);
    } else if (value === true) {
      element.setAttribute(key, '');
    } else if (value !== false && value !== null && value !== undefined) {
      element.setAttribute(key, String(value));
    }
  }
  element.append(
    ...children.filter((child): child is Node | string => Boolean(child)),
  );
  return element;
}

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(
      response.status,
      data.error ?? `Erreur ${response.status}`,
    );
  }
  return data as T;
}

function notify(message = '') {
  const notice = $('#notice');
  notice.textContent = message;
  notice.hidden = message === '';
}

// --- Libellés ---

const PERCENT = new Intl.NumberFormat('fr-FR', {
  style: 'percent',
  maximumFractionDigits: 0,
});
const DECIMAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

const DAY = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const percent = (value: number | null) =>
  value === null ? '—' : PERCENT.format(value);

function hours(value: number | null): string {
  if (value === null) return '—';
  return value >= 48
    ? `${DECIMAL.format(value / 24)} j`
    : `${DECIMAL.format(value)} h`;
}

const STAGE_LABELS: Record<FunnelStage, string> = {
  initiated: 'Projets initiés',
  compatible_reference: 'Référence compatible',
  recommendation_confirmed: 'Recommandation confirmée',
  sample_requested: 'Échantillon demandé',
  sample_validated: 'Échantillon validé',
};

const REASON_LABELS: Record<UnmetReason, string> = {
  allergen: 'Allergènes',
  certification: 'Certifications',
  application: 'Application',
  status: 'Diffusion restreinte',
  no_match: 'Aucune référence',
};

const SOURCE_LABELS: Record<Snapshot['source'], string> = {
  data: 'pipeline de l’équipe Data',
  app_export: 'export de l’application',
  file: 'fichier livré par l’équipe Data',
};

// « 1 projet », « 3 projets »
const plural = (count: number, one: string, many: string) =>
  `${count} ${count > 1 ? many : one}`;

// Valeurs absentes des lignes synthétiques (contrat Data) : un libellé
// plutôt qu'une case vide
const NO_FAMILY = 'Non précisée';
const familyOf = (row: FactRow) => row.family_requested ?? NO_FAMILY;
const NO_APPLICATION = 'Non précisée';
const applicationOf = (row: FactRow) => row.application ?? NO_APPLICATION;
const UNIVERSES: Universe[] = ['flavor', 'fragrance'];

// --- État ---

const state = {
  snapshot: null as Snapshot | null,
  filters: {} as Filters,
  preset: 'all' as 'all' | '30' | '90' | '365' | 'custom',
  showAll: false,
};

const iso = (date: Date) => date.toISOString().slice(0, 10);

function presetPeriod(preset: string): Filters['period'] {
  if (preset === 'all' || preset === 'custom') return null;
  const to = new Date();
  const from = new Date(to.getTime() - (Number(preset) - 1) * 86_400_000);
  return { from: iso(from), to: iso(to) };
}

// --- Connexion ---

function showLogin(message = '') {
  $('#login').hidden = false;
  $('#dashboard').hidden = true;
  $('#account').hidden = true;
  notify(message);
}

async function enter() {
  try {
    const staff = await call<Staff>('GET', '/internal/me');
    $('#staff-name').textContent = `${staff.name} · ${staff.team}`;
    $('#account').hidden = false;
    $('#login').hidden = true;
    $('#dashboard').hidden = false;
    notify();
    await load();
  } catch (error) {
    if (error instanceof HttpError && error.status === 403) {
      showLogin(
        'Vous êtes connecté avec un compte client : ce tableau de bord est réservé au compte interne Givaudan.',
      );
    } else if (error instanceof HttpError && error.status === 401) {
      showLogin();
    } else {
      // Une erreur imprévue (réseau, ou rendu du tableau de bord) : la garder
      // visible dans la console du navigateur
      console.error(error);
      showLogin('L’application ne répond pas. Réessayez dans un instant.');
    }
  }
}

// #99 : l'emblème Givaudan à la place du rond provisoire
fillBrandSlots();

$('#staff-login').addEventListener('click', async () => {
  try {
    await call('POST', '/internal/session', { account: 'givaudan' });
    await enter();
  } catch {
    notify('Connexion impossible. Réessayez dans un instant.');
  }
});

$('#logout').addEventListener('click', async () => {
  await call('DELETE', '/session').catch(() => undefined);
  state.snapshot = null;
  showLogin();
});

// --- Données ---

async function load() {
  state.snapshot = await call<Snapshot>('GET', '/internal/kpi');
  render();
}

// « Actualiser » (ADR 0021) : l'API exporte les projets, appelle le
// pipeline Data et enregistre l'instantané ; les parcours de démo récents y
// apparaissent. Les filtres en cours sont gardés.
async function refresh(button: HTMLButtonElement) {
  button.disabled = true;
  button.textContent = 'Actualisation…';
  try {
    state.snapshot = await call<Snapshot>('POST', '/internal/kpi/refresh');
    notify(
      state.snapshot.source === 'data'
        ? 'Instantané actualisé par le pipeline Data.'
        : 'Instantané actualisé sans le pipeline Data : voir l’encadré de l’instantané.',
    );
    render();
  } catch (error) {
    notify(
      error instanceof HttpError
        ? error.message
        : 'Actualisation impossible. Réessayez dans un instant.',
    );
    button.disabled = false;
    button.textContent = 'Actualiser';
  }
}

// --- Rendu ---

function render() {
  const snapshot = state.snapshot;
  if (!snapshot) return;
  const rows = applyFilters(snapshot.rows, state.filters);
  const kpis = computeKpis(rows);
  const sections: Child[] = [
    head(snapshot),
    filtersBar(snapshot.rows),
    cards(rows, kpis),
    funnelPanel(rows),
    heatmapPanel(rows),
    familiesPanel(rows),
    briefsPanel(rows),
    coherence(snapshot),
  ];
  $('#dashboard').replaceChildren(
    ...sections.filter((section): section is Node => Boolean(section)),
  );
}

function head(snapshot: Snapshot) {
  const synthetic = snapshot.rows.filter(
    (row) => row.source === 'synthetic',
  ).length;
  const app = snapshot.rows.length - synthetic;
  const button = h(
    'button',
    { type: 'button', class: 'primary' },
    'Actualiser',
  );
  button.addEventListener('click', () => refresh(button));
  return h(
    'div',
    { class: 'dash-head' },
    h(
      'div',
      {},
      h('h1', {}, 'CHARK Intelligence'),
      h(
        'p',
        { class: 'lead' },
        'L’autonomie des clients et les besoins que le catalogue ne couvre pas encore.',
      ),
    ),
    h(
      'div',
      { class: 'snapshot card soft' },
      h(
        'p',
        {},
        h(
          'strong',
          {},
          `Instantané du ${formatDateTime(snapshot.generatedAt)}`,
        ),
      ),
      h('p', { class: 'small' }, `Source : ${SOURCE_LABELS[snapshot.source]}`),
      snapshot.basedOn
        ? h(
            'p',
            { class: 'small muted' },
            `Lignes synthétiques : ${SOURCE_LABELS[snapshot.basedOn.source]}, du ${formatDateTime(snapshot.basedOn.generatedAt)}`,
          )
        : null,
      h(
        'p',
        { class: 'small muted' },
        `${plural(synthetic, 'ligne synthétique', 'lignes synthétiques')} (jeu généré par l’équipe Data) · ${plural(app, 'projet', 'projets')} de l’application`,
      ),
      snapshot.warning
        ? h('p', { class: 'small warning' }, snapshot.warning)
        : null,
      button,
    ),
  );
}

// Un menu déroulant de filtre ; « Tous » enlève le filtre
function select(
  label: string,
  values: string[],
  current: string | null | undefined,
  onChange: (value: string | null) => void,
  display: (value: string) => string = (value) => value,
) {
  const id = `filter-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const field = h(
    'select',
    { id },
    h('option', { value: '' }, 'Tous'),
    ...values.map((value) =>
      h('option', { value, selected: value === current }, display(value)),
    ),
  );
  field.addEventListener('change', () => onChange(field.value || null));
  return h('div', { class: 'filter' }, h('label', { for: id }, label), field);
}

function filtersBar(all: FactRow[]) {
  const filters = state.filters;
  // Les choix d'application et de famille suivent l'univers choisi
  const scope = filters.universe
    ? all.filter((row) => row.universe === filters.universe)
    : all;
  const update = (patch: Partial<Filters>) => {
    state.filters = { ...state.filters, ...patch };
    render();
  };

  const period = h(
    'select',
    { id: 'filter-period' },
    ...[
      ['all', 'Toute la période'],
      ['30', '30 derniers jours'],
      ['90', '90 derniers jours'],
      ['365', '12 derniers mois'],
      ['custom', 'Dates précises…'],
    ].map(([value, text]) =>
      h('option', { value, selected: value === state.preset }, text),
    ),
  );
  period.addEventListener('change', () => {
    state.preset = period.value as typeof state.preset;
    update({
      period:
        state.preset === 'custom'
          ? (state.filters.period ?? { from: null, to: null })
          : presetPeriod(state.preset),
    });
  });

  const dateField = (key: 'from' | 'to', label: string) => {
    const input = h('input', {
      type: 'date',
      id: `filter-${key}`,
      value: state.filters.period?.[key] ?? '',
    });
    input.addEventListener('change', () =>
      update({
        period: { ...state.filters.period, [key]: input.value || null },
      }),
    );
    return h(
      'div',
      { class: 'filter' },
      h('label', { for: input.id }, label),
      input,
    );
  };

  const universes = h(
    'div',
    { class: 'segmented', role: 'group', 'aria-label': 'Univers' },
    ...([null, ...UNIVERSES] as (Universe | null)[]).map((universe) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String((filters.universe ?? null) === universe),
          click: () =>
            update({
              universe,
              // Une application ou une famille de l'autre univers n'a plus de sens
              application: null,
              family: null,
            }),
        },
        universe ? UNIVERSE_LABELS[universe] : 'Tous les univers',
      ),
    ),
  );

  return h(
    'div',
    { class: 'filters card' },
    h(
      'div',
      { class: 'filter' },
      h('label', { for: 'filter-period' }, 'Période'),
      period,
    ),
    state.preset === 'custom' ? dateField('from', 'Du') : null,
    state.preset === 'custom' ? dateField('to', 'Au') : null,
    h(
      'div',
      { class: 'filter' },
      h('span', { class: 'filter-label' }, 'Univers'),
      universes,
    ),
    select(
      'Application',
      choicesOf(scope, 'application'),
      filters.application,
      (application) => update({ application }),
    ),
    select(
      'Famille',
      choicesOf(scope, 'family_requested'),
      filters.family,
      (family) => update({ family }),
    ),
    select(
      'Statut',
      choicesOf(scope, 'status'),
      filters.status,
      (status) => update({ status }),
      (status) => STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status,
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'link-accent',
        click: () => {
          state.filters = {};
          state.preset = 'all';
          render();
        },
      },
      'Effacer les filtres',
    ),
  );
}

type RateKey =
  | 'north_star'
  | 'proposal_to_sample'
  | 'no_compatible_reference_rate'
  | 'sample_validation_rate';

// Une carte de KPI ; sans filtre d'univers, la valeur de chaque univers
// est donnée à part (jamais mélangée dans une série)
function card(options: {
  title: string;
  value: string;
  detail: string;
  help: string;
  split?: string;
  distinct?: boolean;
}) {
  return h(
    'article',
    { class: options.distinct ? 'card kpi kpi-distinct' : 'card kpi' },
    h('h2', {}, options.title),
    h('p', { class: 'kpi-value' }, options.value),
    h('p', { class: 'small' }, options.detail),
    options.split ? h('p', { class: 'small muted' }, options.split) : null,
    h('p', { class: 'small muted' }, options.help),
  );
}

function cards(rows: FactRow[], kpis: Kpis) {
  const parts = ratioParts(rows);
  const perUniverse = (format: (kpis: Kpis) => string) =>
    state.filters.universe
      ? undefined
      : UNIVERSES.map(
          (universe) =>
            `${UNIVERSE_LABELS[universe]} ${format(
              computeKpis(rows.filter((row) => row.universe === universe)),
            )}`,
        ).join(' · ');
  const rateCard = (
    key: RateKey,
    title: string,
    of: [string, string],
    help: string,
    distinct = false,
  ) =>
    card({
      title,
      value: percent(kpis[key]),
      detail: `${parts[key][0]} sur ${plural(parts[key][1], ...of)}`,
      split: perUniverse((item) => percent(item[key])),
      help,
      distinct,
    });

  return h(
    'div',
    { class: 'kpi-grid' },
    rateCard(
      'north_star',
      'North Star',
      ['projet initié', 'projets initiés'],
      'Recommandation confirmée avant la demande d’échantillon, sans assistance humaine, sur les projets initiés.',
    ),
    rateCard(
      'proposal_to_sample',
      'Proposition → échantillon',
      [
        'projet avec une référence compatible',
        'projets avec une référence compatible',
      ],
      'Échantillons demandés sur les projets qui avaient une référence compatible.',
    ),
    card({
      title: 'Temps médian avant échantillon',
      value: hours(kpis.median_time_to_sample_hours),
      detail: plural(
        parts.median_time_to_sample_hours[0],
        'projet avec une demande d’échantillon',
        'projets avec une demande d’échantillon',
      ),
      split: perUniverse((item) => hours(item.median_time_to_sample_hours)),
      help: 'Du début du projet à la demande d’échantillon (médiane).',
    }),
    rateCard(
      'no_compatible_reference_rate',
      'Briefs sans référence compatible',
      ['projet initié', 'projets initiés'],
      'Aucune référence proposée ne respecte l’application, les allergènes, les certifications ou le statut.',
    ),
    rateCard(
      'sample_validation_rate',
      'Validation de l’échantillon physique',
      ['projet avec un avis', 'projets avec un avis'],
      'KPI distinct de la North Star : avis « valider » sur la première version, parmi les projets qui ont donné un avis.',
      true,
    ),
  );
}

function panel(title: string, intro: string, ...content: Child[]) {
  return h(
    'section',
    { class: 'card panel' },
    h('h2', {}, title),
    h('p', { class: 'small muted' }, intro),
    ...content,
  );
}

function legend(universes: Universe[]) {
  return h(
    'ul',
    { class: 'chart-legend' },
    ...universes.map((universe) =>
      h(
        'li',
        {},
        h('span', {
          class: 'swatch',
          style: `background: ${UNIVERSE_COLORS[universe]}`,
          'aria-hidden': 'true',
        }),
        UNIVERSE_LABELS[universe],
      ),
    ),
  );
}

const shownUniverses = () =>
  state.filters.universe ? [state.filters.universe] : UNIVERSES;

function funnelPanel(rows: FactRow[]) {
  const universes = shownUniverses();
  const series = universes.map((universe) => {
    const funnel = computeKpis(
      rows.filter((row) => row.universe === universe),
    ).funnel;
    return {
      label: UNIVERSE_LABELS[universe],
      color: UNIVERSE_COLORS[universe],
      values: FUNNEL_STAGES.map(
        (stage) => funnel.find((item) => item.stage === stage)?.count ?? 0,
      ),
    };
  });
  return panel(
    'Entonnoir',
    'Entonnoir cumulatif : chaque étape ne garde que les projets passés par la précédente. Une barre par univers.',
    legend(universes),
    h(
      'div',
      { class: 'chart-scroll' },
      groupedBars({
        width: 600,
        labelWidth: 190,
        categories: FUNNEL_STAGES.map((stage) => STAGE_LABELS[stage]),
        series,
        label: `Entonnoir : ${series
          .map(
            (item) =>
              `${item.label}, ${FUNNEL_STAGES.map((stage, index) => `${STAGE_LABELS[stage]} ${item.values[index]}`).join(', ')}`,
          )
          .join(' ; ')}`,
      }),
    ),
  );
}

function heatmapPanel(rows: FactRow[]) {
  const unmet = rows.filter(
    (row) => !row.excluded_from_kpi && !row.has_compatible_reference,
  );
  return panel(
    'Besoins non couverts',
    'Projets sans référence compatible, par application et famille demandée, pour chaque univers.',
    ...shownUniverses().map((universe) => {
      const cells = unmet.filter((row) => row.universe === universe);
      if (cells.length === 0) {
        return h(
          'div',
          { class: 'chart-block' },
          h('h3', {}, UNIVERSE_LABELS[universe]),
          h(
            'p',
            { class: 'small muted' },
            'Aucun besoin non couvert sur cette sélection.',
          ),
        );
      }
      const applications = [...new Set(cells.map(applicationOf))].sort();
      const families = [...new Set(cells.map(familyOf))].sort();
      const count = (application: string, family: string) =>
        cells.filter(
          (row) =>
            applicationOf(row) === application && familyOf(row) === family,
        ).length;
      return h(
        'div',
        { class: 'chart-block' },
        h('h3', {}, UNIVERSE_LABELS[universe]),
        h(
          'div',
          { class: 'chart-scroll' },
          heatmap({
            rows: applications,
            columns: families,
            value: count,
            color: UNIVERSE_COLORS[universe],
            label: `Besoins non couverts, ${UNIVERSE_LABELS[universe]}`,
            describe: (application, family, value) =>
              `${UNIVERSE_LABELS[universe]} · ${application} × ${family} : ${value} projet${value > 1 ? 's' : ''} sans référence compatible`,
          }),
        ),
      );
    }),
  );
}

function familiesPanel(rows: FactRow[]) {
  const kept = rows.filter((row) => !row.excluded_from_kpi);
  return panel(
    'Familles recherchées',
    'Nombre de projets par famille demandée, pour chaque univers.',
    h(
      'div',
      { class: 'chart-columns' },
      ...shownUniverses().map((universe) => {
        const counts = new Map<string, number>();
        for (const row of kept.filter((item) => item.universe === universe)) {
          counts.set(familyOf(row), (counts.get(familyOf(row)) ?? 0) + 1);
        }
        const items = [...counts.entries()]
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
        return h(
          'div',
          { class: 'chart-block' },
          h('h3', {}, UNIVERSE_LABELS[universe]),
          items.length > 0
            ? h(
                'div',
                { class: 'chart-scroll' },
                bars({
                  items,
                  color: UNIVERSE_COLORS[universe],
                  label: `Familles recherchées, ${UNIVERSE_LABELS[universe]}`,
                }),
              )
            : h(
                'p',
                { class: 'small muted' },
                'Aucun projet sur cette sélection.',
              ),
        );
      }),
    ),
  );
}

function briefsPanel(rows: FactRow[]) {
  const unmet = rows
    .filter((row) => !row.has_compatible_reference)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const shown = state.showAll ? unmet : unmet.slice(0, 20);
  return panel(
    'Briefs sans référence compatible',
    'Les besoins que le catalogue ne couvre pas : de quoi orienter les experts et le développement produit.',
    unmet.length === 0
      ? h(
          'p',
          { class: 'small muted' },
          'Aucun brief non couvert sur cette sélection.',
        )
      : h(
          'div',
          { class: 'table-scroll' },
          h(
            'table',
            { class: 'briefs' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                ...[
                  'Date',
                  'Univers',
                  'Application',
                  'Famille',
                  'Brief',
                  'Raison',
                  'Source',
                  'Statut',
                ].map((column) => h('th', { scope: 'col' }, column)),
              ),
            ),
            h(
              'tbody',
              {},
              ...shown.map((row) =>
                h(
                  'tr',
                  {},
                  h('td', {}, DAY.format(new Date(row.created_at))),
                  h('td', {}, UNIVERSE_LABELS[row.universe]),
                  h('td', {}, applicationOf(row)),
                  h('td', {}, familyOf(row)),
                  h(
                    'td',
                    { class: 'brief-cell' },
                    row.brief ??
                      h('span', { class: 'muted' }, 'Brief non renseigné'),
                  ),
                  h(
                    'td',
                    {},
                    row.unmet_reason ? REASON_LABELS[row.unmet_reason] : '—',
                  ),
                  h(
                    'td',
                    {},
                    h(
                      'span',
                      {
                        class: row.is_synthetic
                          ? 'badge-source is-synthetic'
                          : 'badge-source is-app',
                      },
                      row.is_synthetic ? 'synthétique' : 'application',
                    ),
                  ),
                  h(
                    'td',
                    {},
                    STATUS_LABELS[row.status as keyof typeof STATUS_LABELS] ??
                      row.status ??
                      '—',
                    row.expert_requested && row.status !== 'expert_requested'
                      ? ' · expert demandé'
                      : '',
                  ),
                ),
              ),
            ),
          ),
        ),
    unmet.length > shown.length
      ? h(
          'button',
          {
            type: 'button',
            class: 'link-accent',
            click: () => {
              state.showAll = true;
              render();
            },
          },
          `Afficher les ${unmet.length} briefs`,
        )
      : null,
  );
}

// Sans filtre, les KPI recalculés ici doivent être ceux du pipeline Data
function coherence(snapshot: Snapshot) {
  if (!snapshot.kpis) return null;
  const differences = sameKpis(computeKpis(snapshot.rows), snapshot.kpis);
  return h(
    'p',
    { class: differences.length === 0 ? 'coherence is-ok' : 'coherence is-ko' },
    differences.length === 0
      ? '✓ Sans filtre, les KPI recalculés ici sont ceux du pipeline Data.'
      : `✕ Écart avec les KPI du pipeline Data sur : ${differences.join(', ')}.`,
  );
}

void enter();
