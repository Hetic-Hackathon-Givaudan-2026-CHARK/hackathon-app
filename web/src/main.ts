// Parcours du prototype (ADR 0007), aligné sur les wireframes « Maquettes
// Givaudan G10 » : un écran de connexion, puis 5 étapes dans des <section>
// affichées une à une. Pas de framework : l'état tient dans `state`, et chaque
// étape a une fonction qui redessine sa section.
import './style.css';
import {
  api,
  ApiError,
  type Adjustments,
  type Client,
  type Order,
  type Project,
  type ProjectSummary,
  type Proposition,
  type Qualification,
  type Quote,
  type Status,
  type Universe,
} from './api';
import {
  DEFAULT_ADJUSTMENTS,
  EXAMPLES,
  FREE_VERSIONS,
  formatDate,
  formatEuros,
  formatKg,
  levelIndex,
  ORDER_STATUS_LABELS,
  PROFILE_LABELS,
  type Question,
  questionsFor,
  type Setting,
  settingsFor,
  STATUS_LABELS,
  synthesisLines,
  TIMELINE,
  UNIVERSE_LABELS,
  VERSION_FEE_EUR,
} from './labels';

type Step = 1 | 2 | 3 | 4 | 5;

const state = {
  client: null as Client | null,
  project: null as Project | null,
  projects: [] as ProjectSummary[],
  step: 1 as Step,
  // Référence affichée dans le détail de l'écran 2 (pas encore enregistrée)
  viewedId: null as string | null,
};

// --- Petits outils DOM ---

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;

type Child = Node | string | null | undefined | false;

// Crée un élément. Les textes passent par des nœuds texte, jamais par
// innerHTML : un brief ou une réponse du LLM ne peut pas injecter de HTML.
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
  element.append(...nodes(children));
  return element;
}

// Retire les enfants vides (false, null, undefined) avant de les insérer
const nodes = (children: Child[]): (Node | string)[] =>
  children.filter((child): child is Node | string => Boolean(child));

const notice = $('#notice');

function notify(message = '') {
  notice.textContent = message;
  notice.hidden = message === '';
}

// Lance une action réseau : bouton désactivé pendant l'appel, message en cas
// d'erreur, retour à la connexion si la session a expiré.
async function run(
  button: HTMLButtonElement | null,
  busyLabel: string,
  action: () => Promise<void>,
) {
  const label = button?.textContent ?? '';
  if (button) {
    button.disabled = true;
    button.textContent = busyLabel;
    button.classList.add('is-busy');
  }
  notify();
  try {
    await action();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      showLogin('Votre session a expiré. Reconnectez-vous.');
    } else {
      notify(
        error instanceof ApiError
          ? error.message
          : "L'application ne répond pas. Réessayez dans un instant.",
      );
    }
  } finally {
    // Si l'étape a redessiné le bouton entre-temps, on ne le touche plus
    if (button?.classList.contains('is-busy')) {
      button.disabled = false;
      button.textContent = label;
      button.classList.remove('is-busy');
    }
  }
}

const clicked = (event: Event) => event.currentTarget as HTMLButtonElement;

// --- Navigation ---

const sections = [1, 2, 3, 4, 5].map((step) => $(`#step-${step}`));
const progressButtons = [
  ...document.querySelectorAll<HTMLButtonElement>('#progress button'),
];

const isDraft = () => state.project?.status === 'draft';
const selected = (): Proposition | undefined =>
  state.project?.propositions.find(
    (proposition) =>
      proposition.product.id === state.project?.selectedProductId,
  );
const productLabel = (proposition: Proposition) =>
  `${proposition.product.name} ${proposition.product.reference}`;

// Une étape n'est accessible que si le projet en cours le permet
function reachable(step: Step): boolean {
  const project = state.project;
  if (step === 2) return project !== null;
  if (step === 3) return selected() !== undefined;
  if (step === 5) return project !== null && project.status !== 'draft';
  return true;
}

const RENDER: Record<Step, () => void> = {
  1: renderBrief,
  2: renderPropositions,
  3: renderRefine,
  4: renderTracking,
  5: renderNextStep,
};

function show(step: Step) {
  state.step = reachable(step) ? step : 1;
  $('#login').hidden = true;
  $('#progress').hidden = false;
  sections.forEach((section, index) => {
    section.hidden = index + 1 !== state.step;
  });
  progressButtons.forEach((button, index) => {
    const n = (index + 1) as Step;
    button.disabled = !reachable(n);
    button.classList.toggle('is-done', n < state.step);
    if (n === state.step) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  remember();
  RENDER[state.step]();
  window.scrollTo({ top: 0 });
}

// Après un rechargement de la page, on revient sur le même projet et la même
// étape (simple confort : l'état de référence reste côté serveur)
function remember() {
  try {
    sessionStorage.setItem(
      'parcours',
      JSON.stringify({ id: state.project?.id, step: state.step }),
    );
  } catch {
    // Stockage indisponible : on s'en passe
  }
}

function recall(): { id?: string; step?: Step } {
  try {
    return JSON.parse(sessionStorage.getItem('parcours') ?? '{}');
  } catch {
    return {};
  }
}

function forget() {
  try {
    sessionStorage.removeItem('parcours');
  } catch {
    // Stockage indisponible : rien à effacer
  }
}

// --- Connexion ---

function showLogin(message = '') {
  state.client = null;
  state.project = null;
  clearInterval(shippingWatcher);
  $('#login').hidden = false;
  $('#progress').hidden = true;
  $('#account').hidden = true;
  sections.forEach((section) => (section.hidden = true));
  notify(message);
}

async function enter() {
  state.client = await api<Client>('GET', '/me');
  state.projects = await api<ProjectSummary[]>('GET', '/projects');
  $('#account-name').textContent =
    `${state.client.name} · ${state.client.company}`;
  $('#account').hidden = false;
}

for (const button of document.querySelectorAll<HTMLButtonElement>(
  '[data-account]',
)) {
  button.addEventListener('click', () =>
    run(null, '', async () => {
      await api('POST', '/session', { account: button.dataset.account });
      await enter();
      state.project = null;
      show(1);
    }),
  );
}

$('#logout').addEventListener('click', () =>
  run(null, '', async () => {
    await api('DELETE', '/session');
    forget();
    showLogin();
  }),
);

progressButtons.forEach((button, index) =>
  button.addEventListener('click', () => show((index + 1) as Step)),
);

// --- Étape 1 : préciser le besoin ---

const briefField = $<HTMLTextAreaElement>('#brief');
const briefSubmit = $<HTMLButtonElement>('#brief-submit');

function renderBrief() {
  // Sur un brouillon, « Modifier mon besoin » relance les propositions du même
  // projet ; sinon on crée un nouveau projet.
  const draft = isDraft() ? state.project : null;
  briefField.value = draft?.brief ?? '';
  briefSubmit.textContent = draft
    ? 'Relancer les propositions →'
    : 'Voir mes propositions →';
  const context = $('#brief-context');
  context.hidden = draft === null;
  context.replaceChildren(
    `Vous modifiez le brief du brouillon « ${draft?.name ?? ''} ». `,
    h(
      'button',
      { type: 'button', class: 'link', click: startNewProject },
      'Démarrer un nouveau projet',
    ),
  );
  $('#brief-examples').replaceChildren(
    ...EXAMPLES.map((example) =>
      h(
        'button',
        {
          type: 'button',
          class: 'chip',
          title: example.brief,
          click: () => {
            briefField.value = example.brief;
            briefField.focus();
          },
        },
        example.label,
      ),
    ),
  );
}

function startNewProject() {
  state.project = null;
  show(1);
  briefField.focus();
}

$<HTMLFormElement>('#brief-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const brief = briefField.value.trim();
  const draft = isDraft() ? state.project : null;
  run(briefSubmit, 'Analyse de votre besoin…', async () => {
    state.project = draft
      ? await api<Project>('POST', `/projects/${draft.id}/propositions`, {
          brief,
        })
      : await api<Project>('POST', '/projects', { brief });
    state.viewedId = null;
    show(2);
  });
});

// --- Étape 2 : visualiser les propositions et comprendre ---

// La carte affichée : celle que le client regarde, sinon la référence déjà
// choisie, sinon la meilleure proposition
function viewed(): Proposition | undefined {
  const propositions = state.project?.propositions ?? [];
  const find = (id?: string | null) =>
    propositions.find((proposition) => proposition.product.id === id);
  return (
    find(state.viewedId) ??
    find(state.project?.selectedProductId) ??
    propositions[0]
  );
}

function renderPropositions() {
  const project = state.project!;
  const editable = isDraft();
  const current = viewed();
  state.viewedId = current?.product.id ?? null;
  const other: Universe =
    project.universe === 'flavor' ? 'fragrance' : 'flavor';

  $('#brief-recap').textContent =
    `Votre brief : ${project.brief} · ${project.propositions.length} références proposées`;

  // L'univers déduit du brief reste visible et corrigeable (ADR 0010)
  $('#universe-line').replaceChildren(
    ...nodes([
      `Parcours ${UNIVERSE_LABELS[project.universe]}. `,
      editable &&
        h(
          'button',
          {
            type: 'button',
            class: 'link',
            click: (event: Event) =>
              run(clicked(event), 'Nouvelle recherche…', async () => {
                state.project = await api<Project>(
                  'POST',
                  `/projects/${project.id}/propositions`,
                  { brief: project.brief, universe: other },
                );
                state.viewedId = null;
                show(2);
              }),
          },
          `Mon projet concerne plutôt les ${UNIVERSE_LABELS[other].toLowerCase()}`,
        ),
    ]),
  );

  $('#proposition-list').replaceChildren(
    ...project.propositions.map((proposition) =>
      pickerItem(proposition, proposition === current),
    ),
  );
  $('#proposition-detail').replaceChildren(
    ...nodes(
      current
        ? propositionDetail(current, editable)
        : [h('p', { class: 'hint' }, 'Aucune proposition pour ce brief.')],
    ),
  );

  $('#edit-brief').hidden = !editable;
  const next = $<HTMLButtonElement>('#to-refine');
  next.disabled = !current || (!editable && !selected());
  next.textContent = editable
    ? 'Affiner cette proposition →'
    : 'Voir le profil affiné →';
}

function pickerItem(proposition: Proposition, active: boolean) {
  return h(
    'li',
    {},
    h(
      'button',
      {
        type: 'button',
        class: active ? 'pick is-active' : 'pick',
        'aria-pressed': String(active),
        click: () => {
          state.viewedId = proposition.product.id;
          renderPropositions();
        },
      },
      h('strong', { class: 'pick-name' }, productLabel(proposition)),
      h('span', { class: 'pick-score' }, `${proposition.matchScore} % Match`),
      h('span', { class: 'pick-summary' }, proposition.summary),
      h(
        'span',
        { class: 'pick-cta' },
        active ? 'Sélectionnée' : 'Voir le détail →',
      ),
    ),
  );
}

function propositionDetail(
  proposition: Proposition,
  editable: boolean,
): Child[] {
  const { product } = proposition;
  const chosen = state.project?.selectedProductId === product.id;
  const eyebrow = editable
    ? 'Référence sélectionnée'
    : chosen
      ? 'Référence retenue pour votre projet'
      : 'Autre proposition';
  return [
    h('p', { class: 'eyebrow' }, eyebrow),
    h('h2', { class: 'detail-name' }, productLabel(proposition)),
    h(
      'p',
      { class: 'detail-score' },
      `${proposition.matchScore} % Match avec votre brief`,
    ),
    h(
      'ul',
      { class: 'tags' },
      ...(product.badges ?? []).map((badge) => h('li', {}, badge)),
    ),
    h('h3', {}, PROFILE_LABELS[product.universe]),
    h(
      'p',
      { class: 'highlight' },
      proposition.profileHighlight || product.profile,
    ),
    factSheet(product),
    proposition.glossary?.length
      ? h(
          'div',
          { class: 'plain' },
          ...proposition.glossary.map((entry) =>
            h(
              'div',
              {},
              h('p', { class: 'plain-term' }, `En clair : ${entry.term}`),
              h('p', { class: 'hint' }, entry.plain),
            ),
          ),
        )
      : null,
    h('h3', {}, 'Pourquoi cette référence ?'),
    h('p', { class: 'reason' }, proposition.reason),
  ];
}

// Les chiffres de la fiche catalogue (jeu de données Data) : de quoi décider
// sans écrire au service client
function factSheet(product: Proposition['product']) {
  const facts = [
    product.application && ['Applications', product.application],
    product.naturalness && ['Naturalité', product.naturalness],
    product.priceEurKg !== undefined && [
      'Prix indicatif',
      `${product.priceEurKg} €/kg, hors transport`,
    ],
    product.moqKg !== undefined && ['Commande minimale', `${product.moqKg} kg`],
    product.leadTimeDays !== undefined && [
      'Fabrication',
      `${product.leadTimeDays} jours ouvrés`,
    ],
    product.markets?.length && ['Marchés', product.markets.join(', ')],
    product.statusNote && ['À savoir', product.statusNote],
  ].filter((fact): fact is [string, string] => Boolean(fact));
  if (facts.length === 0) return null;
  return h(
    'dl',
    { class: 'facts' },
    ...facts.flatMap(([term, value]) => [
      h('dt', {}, term),
      h('dd', {}, value),
    ]),
  );
}

$('#edit-brief').addEventListener('click', () => show(1));

$<HTMLButtonElement>('#to-refine').addEventListener('click', (event) =>
  run(clicked(event), 'Un instant…', async () => {
    // Le choix n'est enregistré qu'ici, au passage à l'affinage
    const id = state.viewedId;
    if (isDraft() && id && id !== state.project!.selectedProductId) {
      state.project = await api<Project>(
        'PATCH',
        `/projects/${state.project!.id}`,
        { selectedProductId: id },
      );
    }
    show(3);
  }),
);

// --- Étape 3 : affiner après les propositions ---

let adjustments: Required<Adjustments> = { ...DEFAULT_ADJUSTMENTS };
// Réponses aux 4 questions (ADR 0016), enregistrées avec les réglages
let answers: Qualification = {};
let saveTimer: number | undefined;

const adjustable = () =>
  state.project?.status === 'draft' ||
  state.project?.status === 'brief_validated';

function renderRefine() {
  const project = state.project!;
  const proposition = selected()!;
  const editable = adjustable();
  adjustments = { ...DEFAULT_ADJUSTMENTS, ...project.adjustments };
  answers = { ...project.qualification };

  $('#refine-lead').textContent =
    `Base sélectionnée : ${productLabel(proposition)} · ${project.name}`;
  $('#refine-hint').textContent = editable
    ? 'Trois réglages indépendants, trois niveaux chacun.'
    : 'La suite du projet est lancée : ces réglages sont figés.';
  $('#questions').replaceChildren(
    ...questionsFor(project.universe).map((question) =>
      questionField(question, editable),
    ),
  );
  $('#sliders').replaceChildren(
    ...settingsFor(project.universe).map((setting) =>
      slider(setting, editable),
    ),
  );
  $('#save-state').textContent = '';
  renderSynthesis();

  $('#validate-brief').textContent = isDraft()
    ? 'Valider mon brief et suivre →'
    : 'Voir le suivi →';
}

function slider(setting: Setting, editable: boolean) {
  const index = levelIndex(setting, adjustments[setting.key]);
  const id = `slider-${setting.key}`;
  return h(
    'div',
    { class: 'slider' },
    h(
      'div',
      { class: 'slider-head' },
      h('label', { for: id }, setting.title),
      h(
        'output',
        { for: id, id: `out-${setting.key}` },
        setting.levels[index].label,
      ),
    ),
    h('input', {
      type: 'range',
      id,
      name: setting.key,
      min: '0',
      max: '2',
      step: '1',
      value: String(index),
      disabled: !editable,
      'aria-valuetext': setting.levels[index].label,
      style: `--fill: ${index * 50}%`,
    }),
    h(
      'div',
      { class: 'slider-ends', 'aria-hidden': 'true' },
      h('span', {}, setting.ends[0]),
      h('span', {}, setting.ends[1]),
    ),
  );
}

// Une question : des réponses en pastilles, une seule à la fois (boutons radio)
function questionField(question: Question, editable: boolean) {
  const helpId = `help-${question.key}`;
  return h(
    'fieldset',
    { class: 'question', 'aria-describedby': helpId },
    h('legend', {}, question.title),
    h('p', { id: helpId, class: 'hint' }, question.help),
    h(
      'div',
      { class: 'chips' },
      ...question.options.map((option) =>
        h(
          'label',
          { class: 'answer' },
          h('input', {
            type: 'radio',
            name: question.key,
            value: option.value,
            checked: answers[question.key] === option.value,
            disabled: !editable,
          }),
          h('span', {}, option.label),
        ),
      ),
    ),
  );
}

const unanswered = () =>
  questionsFor(state.project!.universe).filter(
    (question) => answers[question.key] === undefined,
  );

// La synthèse se calcule dans le navigateur, à chaque mouvement de curseur
function renderSynthesis() {
  $('#synthesis-base').textContent = `Base : ${productLabel(selected()!)}`;
  $('#synthesis-lines').replaceChildren(
    ...synthesisLines(state.project!.universe, adjustments, answers).map(
      (line) => h('li', {}, line),
    ),
  );
}

async function saveAdjustments() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  state.project = await api<Project>(
    'PATCH',
    `/projects/${state.project!.id}`,
    { adjustments, qualification: answers },
  );
  $('#save-state').textContent = 'Préférences enregistrées.';
}

$('#sliders').addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  const setting = settingsFor(state.project!.universe).find(
    (candidate) => candidate.key === input.name,
  );
  if (!setting) return;
  const index = Number(input.value);
  const level = setting.levels[index];
  adjustments = { ...adjustments, [setting.key]: level.value };
  input.setAttribute('aria-valuetext', level.label);
  input.style.setProperty('--fill', `${index * 50}%`);
  $(`#out-${setting.key}`).textContent = level.label;
  renderSynthesis();
  scheduleSave();
});

// Enregistrement par PATCH, regroupé pendant que le curseur bouge
function scheduleSave() {
  $('#save-state').textContent = 'Enregistrement…';
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => run(null, '', saveAdjustments), 400);
}

$('#questions').addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  if (input.type !== 'radio') return;
  answers = { ...answers, [input.name]: input.value };
  renderSynthesis();
  scheduleSave();
});

$('#back-to-propositions').addEventListener('click', () => show(2));

$<HTMLButtonElement>('#validate-brief').addEventListener('click', (event) =>
  run(clicked(event), 'Validation…', async () => {
    if (adjustable()) {
      // ADR 0016 : pas de brief validé sans les 4 réponses
      const missing = unanswered();
      if (missing.length > 0) {
        notify(
          `Encore ${missing.length} question${missing.length > 1 ? 's' : ''} sur votre projet : « ${missing[0].title} »`,
        );
        $<HTMLInputElement>(`input[name="${missing[0].key}"]`).focus();
        return;
      }
      clearTimeout(saveTimer);
      saveTimer = undefined;
      state.project = await api<Project>(
        'PATCH',
        `/projects/${state.project!.id}`,
        {
          adjustments,
          qualification: answers,
          ...(isDraft() && { status: 'brief_validated' }),
        },
      );
    }
    show(4);
  }),
);

// --- Étape 4 : suivre sa demande ---

function panelCopy(project: Project): { title: string; text: string } {
  const delivery = project.estimatedDelivery
    ? `Livraison estimée le ${formatDate(project.estimatedDelivery)}.`
    : '';
  const version = currentVersion(project);
  const label = version ? ` V${version.version}` : '';
  switch (project.status) {
    case 'draft':
      return {
        title: 'Brouillon',
        text: 'Le suivi commence quand le brief est validé.',
      };
    case 'brief_validated':
      return {
        title: 'Brief validé · À vous de choisir la suite',
        text: 'La préparation de votre échantillon démarrera après votre commande.',
      };
    case 'sample_preparing':
      return {
        title: `Échantillon${label} en préparation`,
        text: delivery || 'Nous préparons votre échantillon avec vos réglages.',
      };
    case 'shipped':
      return {
        title: `Échantillon${label} expédié`,
        text: `${delivery} Testez-le dans votre produit, puis donnez votre avis ci-dessous.`.trim(),
      };
    case 'testing':
      return {
        title: `Test en cours${label}`,
        text: "Testez l'échantillon dans votre produit, puis donnez votre avis ci-dessous.",
      };
    case 'ordered':
      return {
        title: `Version${label} commandée`,
        text: 'Votre commande est enregistrée : suivez-la dans « Mes commandes ».',
      };
    case 'validated':
      return {
        title: `Version${label} validée`,
        text: 'Prochaine étape : la commande, avec la quantité minimale et le prix indiqués sur la fiche.',
      };
    case 'expert_requested':
      return {
        title: 'Brief validé · Expert demandé',
        text: 'Un expert Givaudan reprend votre brief et vous recontacte.',
      };
  }
}

// La frise : brief validé → échantillon en préparation → expédié → test en
// cours → version validée
function timeline(status: Status) {
  const reached =
    status === 'draft'
      ? -1
      : TIMELINE.findIndex(
          (step) =>
            step.status ===
            (status === 'expert_requested' ? 'brief_validated' : status),
        );
  const stepState = (index: number, waiting: string) => {
    if (index < reached || (index === 0 && reached === 0)) return 'Terminé';
    return index === reached ? 'En cours' : waiting;
  };
  return h(
    'ol',
    { class: 'timeline' },
    ...TIMELINE.map((step, index) =>
      h(
        'li',
        {
          class: index <= reached ? 'is-done' : '',
          'aria-current': index === reached ? 'step' : null,
        },
        h(
          'span',
          { class: 'timeline-num', 'aria-hidden': 'true' },
          String(index + 1),
        ),
        h('strong', {}, step.label),
        h('span', { class: 'hint' }, stepState(index, step.waiting)),
      ),
    ),
  );
}

// Ce qui est simulé se dit à l'écran, pas seulement dans le README : le
// prototype n'a ni logistique ni file d'attente d'experts.
function simulationNote(status: Status): string | null {
  switch (status) {
    case 'sample_preparing':
    case 'shipped':
    case 'testing':
      return "Démonstration : la préparation et l'expédition sont simulées, aucun colis ne part.";
    case 'expert_requested':
      return "Démonstration : la demande est enregistrée, mais aucun expert n'est prévenu.";
    default:
      return null;
  }
}

function statusPanel(project: Project) {
  const { title, text } = panelCopy(project);
  const note = simulationNote(project.status);
  const awaitingFeedback =
    project.status === 'shipped' || project.status === 'testing';
  return h(
    'div',
    { class: 'box box-soft status-panel' },
    h('h2', {}, title),
    h('p', { class: 'hint' }, text),
    timeline(project.status),
    note ? h('p', { class: 'hint simulation-note' }, note) : null,
    versionHistory(project),
    awaitingFeedback ? feedbackForm(project) : null,
  );
}

const currentVersion = (project: Project) => project.versions?.at(-1);

const DECISION_LABELS = { validate: 'Validée', modify: 'À modifier' };

// L'historique des versions : ce qui a été demandé, la note et le retour
function versionHistory(project: Project) {
  const versions = project.versions ?? [];
  if (versions.length === 0) return null;
  return h(
    'div',
    { class: 'versions' },
    h('h3', {}, 'Vos versions d’échantillon'),
    h(
      'ol',
      {},
      ...versions.map((version) =>
        h(
          'li',
          {},
          h(
            'p',
            { class: 'version-head' },
            h('strong', {}, `V${version.version}`),
            ` · commandée le ${formatDate(version.orderedAt)}`,
            version.score !== undefined ? ` · ${version.score}/10` : '',
            ' · ',
            version.decision
              ? DECISION_LABELS[version.decision]
              : 'En attente de votre avis',
            version.fee > 0 ? ` · ${version.fee} €` : '',
          ),
          version.request
            ? h('p', { class: 'hint' }, `Demandé : ${version.request}`)
            : null,
          version.comment
            ? h('p', { class: 'hint' }, `Votre retour : « ${version.comment} »`)
            : null,
        ),
      ),
    ),
  );
}

// L'avis sur la version reçue : une note sur 10, un commentaire, puis
// valider ou demander la version suivante (V1 à V3 incluses, 350 € ensuite)
function feedbackForm(project: Project) {
  const version = currentVersion(project);
  if (!version) return null;
  const next = version.version + 1;
  const fee =
    next > FREE_VERSIONS ? `${VERSION_FEE_EUR} €` : 'incluse, sans frais';
  const send = (decision: 'validate' | 'modify') => (event: Event) =>
    run(clicked(event), 'Envoi…', async () => {
      const form = (event.currentTarget as HTMLElement).closest('form')!;
      const score = form.querySelector<HTMLInputElement>(
        'input[name="score"]:checked',
      );
      if (!score) {
        notify('Choisissez une note de 0 à 10.');
        return;
      }
      const comment = form.querySelector<HTMLTextAreaElement>('textarea')!;
      state.project = await api<Project>(
        'POST',
        `/projects/${project.id}/feedback`,
        { score: Number(score.value), comment: comment.value, decision },
      );
      RENDER[state.step]();
      if (decision === 'modify') watchShipping();
    });
  return h(
    'form',
    { class: 'feedback', submit: (event: Event) => event.preventDefault() },
    h('h3', {}, `Votre avis sur la V${version.version}`),
    h(
      'fieldset',
      { class: 'question' },
      h('legend', {}, 'Votre note sur 10'),
      h(
        'div',
        { class: 'chips' },
        ...Array.from({ length: 11 }, (_, score) =>
          h(
            'label',
            { class: 'answer' },
            h('input', { type: 'radio', name: 'score', value: String(score) }),
            h('span', {}, String(score)),
          ),
        ),
      ),
    ),
    h('label', { class: 'label', for: 'feedback-comment' }, 'Votre retour'),
    h(
      'div',
      { class: 'field' },
      h('textarea', {
        id: 'feedback-comment',
        rows: '3',
        maxlength: '1000',
        placeholder:
          'Ce qui vous plaît, ce qu’il faut changer (obligatoire pour une nouvelle version)…',
      }),
    ),
    h(
      'div',
      { class: 'feedback-actions' },
      h(
        'button',
        { type: 'button', class: 'secondary', click: send('modify') },
        `Demander une V${next} (${fee})`,
      ),
      h(
        'button',
        { type: 'button', class: 'primary', click: send('validate') },
        `Valider la V${version.version}`,
      ),
    ),
  );
}

// Le bouton principal de la barre d'actions dépend du projet ouvert
let trackingAction: () => void = () => undefined;

function renderTracking() {
  const project = state.project;
  const proposition = selected();
  $('#tracking-lead').textContent = project
    ? [project.name, proposition && productLabel(proposition)]
        .filter(Boolean)
        .join(' · ')
    : 'Retrouvez ici tous vos projets enregistrés.';

  $('#tracking').replaceChildren(
    project
      ? statusPanel(project)
      : h(
          'div',
          { class: 'box box-soft' },
          h(
            'p',
            {},
            'Aucun projet ouvert. Choisissez un projet enregistré ou démarrez-en un nouveau.',
          ),
        ),
  );

  const action = $<HTMLButtonElement>('#tracking-action');
  if (!project) {
    action.textContent = 'Démarrer un projet →';
    trackingAction = startNewProject;
  } else if (project.status === 'draft') {
    action.textContent = 'Reprendre ce brouillon →';
    trackingAction = () => show(proposition ? 3 : 2);
  } else {
    action.textContent =
      project.status === 'brief_validated'
        ? 'Choisir la prochaine étape →'
        : 'Voir ma demande →';
    trackingAction = () => show(5);
  }
  $('#back-to-refine').hidden = !proposition;

  renderProjectList();
  // La liste est relue à chaque affichage : elle ne contient que les projets
  // du client de la session, le filtrage est fait par l'API.
  api<ProjectSummary[]>('GET', '/projects')
    .then((projects) => {
      state.projects = projects;
      renderProjectList();
    })
    .catch(() => undefined);
  refreshOrders();
}

// --- Commandes et réassorts (ADR 0017) ---

let orders: Order[] = [];

function refreshOrders() {
  api<Order[]>('GET', '/orders')
    .then((list) => {
      orders = list;
      renderOrderList();
    })
    .catch(() => undefined);
}

function renderOrderList() {
  const rows = orders.map((order) =>
    h(
      'tr',
      {},
      h(
        'th',
        { scope: 'row' },
        h(
          'span',
          { class: 'project-name' },
          `${order.product.name} ${order.product.reference} · ${formatKg(order.quantityKg)}`,
        ),
        h(
          'span',
          { class: 'updated' },
          `${order.id} · ${formatEuros(order.amountEur)} · commandée le ${formatDate(order.orderedAt)}`,
        ),
      ),
      h(
        'td',
        { class: 'hint' },
        ORDER_STATUS_LABELS[order.status],
        order.estimatedDelivery && order.status !== 'delivered'
          ? ` · livraison estimée le ${formatDate(order.estimatedDelivery)}`
          : '',
      ),
      h(
        'td',
        {},
        order.reorderable
          ? h(
              'button',
              {
                type: 'button',
                class: 'link-strong',
                'aria-label': `Commander à nouveau ${order.product.name}`,
                click: () => openReorder(order),
              },
              'Commander à nouveau →',
            )
          : null,
      ),
    ),
  );
  $('#order-list').replaceChildren(
    ...(rows.length > 0
      ? rows
      : [
          h(
            'tr',
            {},
            h(
              'td',
              { colspan: '3', class: 'hint' },
              'Aucune commande pour le moment.',
            ),
          ),
        ]),
  );
}

// Réassort : même référence, même quantité, même pays, devis recalculé
function openReorder(order: Order) {
  const panel = $('#order-panel');
  panel.replaceChildren(
    orderForm({
      title: `Réassort : ${order.product.name} ${order.product.reference}`,
      productId: order.product.id,
      quantityKg: order.quantityKg,
      markets: [order.market],
      onDone: () => {
        refreshOrders();
      },
      onCancel: () => panel.replaceChildren(),
    }),
  );
  panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Le formulaire de commande : quantité et pays, devis recalculé par l'API à
// chaque changement, puis confirmation. Le navigateur n'envoie aucun prix.
function orderForm(options: {
  title: string;
  productId: string;
  quantityKg: number;
  markets: string[];
  market?: string;
  projectId?: string;
  onDone: (order: Order) => void;
  onCancel?: () => void;
}) {
  const quantity = h('input', {
    type: 'number',
    id: 'order-quantity',
    min: '0',
    step: 'any',
    inputmode: 'decimal',
    value: String(options.quantityKg),
  });
  const market = h(
    'select',
    { id: 'order-market' },
    ...options.markets.map((name) =>
      h(
        'option',
        {
          value: name,
          selected: name === (options.market ?? options.markets[0]),
        },
        name,
      ),
    ),
  );
  const quoteBox = h('div', { class: 'quote', 'aria-live': 'polite' });
  const confirm = h(
    'button',
    { type: 'button', class: 'primary', disabled: true },
    'Passer la commande',
  );
  const request = () => ({
    productId: options.productId,
    quantityKg: Number(quantity.value),
    market: market.value,
    ...(options.projectId && { projectId: options.projectId }),
  });

  let timer: number | undefined;
  const refresh = () => {
    clearTimeout(timer);
    confirm.disabled = true;
    timer = window.setTimeout(async () => {
      try {
        const quote = await api<Quote>('POST', '/orders/quote', request());
        quoteBox.replaceChildren(
          h(
            'p',
            { class: 'quote-amount' },
            `${formatEuros(quote.amountEur)} hors transport`,
          ),
          h(
            'p',
            { class: 'hint' },
            `${formatKg(quote.quantityKg)} × ${formatEuros(quote.unitPriceEurKg)}/kg`,
            quote.discountPct > 0
              ? ` · remise volume de ${quote.discountPct} %`
              : ' · remise de 5 % dès 500 kg, 10 % dès 1 000 kg',
            ` · minimum ${formatKg(quote.moqKg)}`,
          ),
          h(
            'p',
            { class: 'hint' },
            `Livraison estimée le ${formatDate(quote.estimatedDelivery)} (fabrication et transport).`,
          ),
        );
        confirm.disabled = false;
      } catch (error) {
        quoteBox.replaceChildren(
          h(
            'p',
            { class: 'quote-error' },
            error instanceof ApiError ? error.message : 'Devis indisponible.',
          ),
        );
      }
    }, 300);
  };
  quantity.addEventListener('input', refresh);
  market.addEventListener('change', refresh);

  const form = h(
    'form',
    {
      class: 'box order-form',
      submit: (event: Event) => event.preventDefault(),
    },
    h('h3', {}, options.title),
    h(
      'div',
      { class: 'order-fields' },
      h(
        'div',
        {},
        h('label', { class: 'label', for: 'order-quantity' }, 'Quantité (kg)'),
        quantity,
      ),
      h(
        'div',
        {},
        h('label', { class: 'label', for: 'order-market' }, 'Livraison en'),
        market,
      ),
    ),
    quoteBox,
    h(
      'p',
      { class: 'hint simulation-note' },
      "Démonstration : la commande est enregistrée sans paiement ni ERP ; l'adresse de livraison est confirmée par le service client sous 48 h ouvrées.",
    ),
    h(
      'div',
      { class: 'feedback-actions' },
      options.onCancel
        ? h(
            'button',
            { type: 'button', class: 'secondary', click: options.onCancel },
            'Annuler',
          )
        : null,
      confirm,
    ),
  );
  confirm.addEventListener('click', (event) =>
    run(clicked(event), 'Commande…', async () => {
      const order = await api<Order>('POST', '/orders', request());
      form.replaceChildren(
        h('h3', {}, `Commande ${order.id} confirmée`),
        h(
          'p',
          {},
          `${order.product.name} ${order.product.reference} · ${formatKg(order.quantityKg)} · ${formatEuros(order.amountEur)} hors transport`,
        ),
        h(
          'p',
          { class: 'hint' },
          `Livraison estimée le ${formatDate(order.estimatedDelivery)}. Suivez-la dans « Mes commandes ».`,
        ),
      );
      options.onDone(order);
    }),
  );
  refresh();
  return form;
}

function renderProjectList() {
  const rows = state.projects.map((summary) => {
    const open = summary.id === state.project?.id;
    return h(
      'tr',
      { class: open ? 'is-open' : '' },
      h(
        'th',
        { scope: 'row' },
        h('span', { class: 'project-name' }, summary.name),
        h(
          'span',
          { class: 'updated' },
          `Mis à jour le ${formatDate(summary.updatedAt)}`,
        ),
      ),
      h('td', { class: 'hint' }, STATUS_LABELS[summary.status]),
      h(
        'td',
        {},
        open
          ? h('strong', {}, 'Projet ouvert')
          : h(
              'button',
              {
                type: 'button',
                class: 'link-strong',
                'aria-label': `Ouvrir ${summary.name}`,
                click: () => openProject(summary.id),
              },
              'Ouvrir →',
            ),
      ),
    );
  });
  $('#project-list').replaceChildren(
    ...(rows.length > 0
      ? rows
      : [
          h(
            'tr',
            {},
            h(
              'td',
              { colspan: '3', class: 'hint' },
              'Aucun projet enregistré pour le moment.',
            ),
          ),
        ]),
  );
}

function openProject(id: string) {
  run(null, '', async () => {
    state.project = await api<Project>('GET', `/projects/${id}`);
    state.viewedId = null;
    show(isDraft() ? (selected() ? 3 : 2) : 4);
  });
}

$('#tracking-action').addEventListener('click', () => trackingAction());
$('#back-to-refine').addEventListener('click', () => show(3));
$('#new-project').addEventListener('click', startNewProject);

// --- Étape 5 : recevoir un échantillon ou contacter un expert ---

function chooseNextStep(choice: 'sample' | 'expert', busyLabel: string) {
  return (event: Event) =>
    run(clicked(event), busyLabel, async () => {
      state.project = await api<Project>(
        'POST',
        `/projects/${state.project!.id}/next-step`,
        { choice },
      );
      renderNextStep();
      if (choice === 'sample') watchShipping();
    });
}

function renderNextStep() {
  const project = state.project!;
  const proposition = selected();

  const recap = h(
    'div',
    { class: 'box box-soft recap' },
    h('strong', {}, project.name),
    h(
      'p',
      { class: 'hint' },
      [
        proposition && productLabel(proposition),
        STATUS_LABELS[project.status],
        project.adjustments && "Préférences définies à l'étape d'affinage",
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  );

  // ADR 0016 : l'API décide de l'offre à partir des 4 réponses de l'écran 3
  const offer = project.sampleOffer;
  const offerCopy = !offer
    ? {
        note: 'Répondez aux 4 questions sur votre projet pour connaître votre offre',
        button: 'Répondre aux questions',
      }
    : offer.decision === 'free'
      ? {
          note: 'Échantillon offert · Sans engagement',
          button: 'Commander mon échantillon offert',
        }
      : offer.decision === 'paid'
        ? {
            note: 'Échantillon facturé · Déduit de votre première commande',
            button: 'Commander mon échantillon',
          }
        : {
            note: 'Un expert doit intervenir avant tout envoi',
            button: 'Échantillon indisponible en ligne',
          };
  const sampleCard = h(
    'article',
    { class: 'box choice' },
    h('p', { class: 'eyebrow' }, '01 / Tester'),
    h('h2', {}, 'Recevoir mon échantillon'),
    h(
      'p',
      { class: 'hint' },
      'Évaluez la proposition dans votre application et partagez votre retour depuis le suivi.',
    ),
    offer
      ? h(
          'ul',
          { class: 'offer-reasons hint' },
          ...offer.reasons.map((reason) => h('li', {}, reason)),
        )
      : null,
    h('p', { class: 'choice-note' }, offerCopy.note),
    h(
      'button',
      {
        type: 'button',
        class: 'primary wide',
        disabled: offer?.decision === 'expert',
        click: offer
          ? chooseNextStep('sample', 'Commande en cours…')
          : () => show(3),
      },
      offerCopy.button,
    ),
  );

  const restricted = proposition?.product.status === 'restricted';
  const expertFirst = offer?.decision === 'expert';
  const expertCard = h(
    'article',
    { class: 'box choice' },
    h('p', { class: 'eyebrow' }, '02 / Être accompagné'),
    h('h2', {}, 'Échanger avec un expert'),
    h(
      'p',
      { class: 'hint' },
      expertFirst
        ? 'Recommandé pour ce projet : un spécialiste vérifie la référence pour votre marché et vous propose une alternative si besoin.'
        : restricted
          ? 'Cette référence est en diffusion restreinte : un spécialiste confirme son éligibilité et vous aide à préciser le profil.'
          : 'Un spécialiste vous aide à préciser le profil et à comprendre les contraintes techniques.',
    ),
    h(
      'p',
      { class: 'choice-note' },
      'Votre brief et vos réponses seront joints à la demande',
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'primary wide',
        click: chooseNextStep('expert', 'Demande en cours…'),
      },
      "Demander l'avis d'un expert Givaudan",
    ),
  );

  const lead = $('#next-lead');
  const footnote = $('#next-footnote');
  if (project.status === 'brief_validated') {
    lead.textContent = 'Choisissez le parcours le plus adapté à votre projet.';
    footnote.hidden = false;
    $('#next-step').replaceChildren(
      recap,
      h('div', { class: 'choices' }, sampleCard, expertCard),
    );
  } else if (project.status === 'expert_requested') {
    // Commander l'échantillon reste possible après avoir demandé un expert
    lead.textContent = 'Votre demande est transmise à un expert Givaudan.';
    footnote.hidden = false;
    $('#next-step').replaceChildren(
      recap,
      statusPanel(project),
      h('div', { class: 'choices' }, sampleCard),
    );
  } else if (project.status === 'ordered') {
    lead.textContent =
      'Votre commande est passée : suivez-la dans « Mes commandes ».';
    footnote.hidden = true;
    $('#next-step').replaceChildren(recap, statusPanel(project));
  } else if (project.status === 'validated') {
    lead.textContent = `Version V${currentVersion(project)?.version ?? 1} validée : votre échantillon est prêt à devenir une commande.`;
    footnote.hidden = true;
    const product = proposition?.product;
    const markets = product?.markets ?? [];
    const target = project.qualification?.market;
    $('#next-step').replaceChildren(
      ...nodes([
        recap,
        product && markets.length > 0
          ? orderForm({
              title: `Commander ${product.name} ${product.reference}`,
              productId: product.id,
              quantityKg: Math.max(product.moqKg ?? 0, 1),
              markets,
              market: target && markets.includes(target) ? target : undefined,
              projectId: project.id,
              // Le projet passe à « Commandé » : on le relit pour la frise
              onDone: () => {
                api<Project>('GET', `/projects/${project.id}`)
                  .then((fresh) => {
                    if (state.project?.id === fresh.id) state.project = fresh;
                  })
                  .catch(() => undefined);
              },
            })
          : null,
        statusPanel(project),
      ]),
    );
  } else {
    lead.textContent =
      project.sampleTerms === 'paid'
        ? 'Votre échantillon est commandé : son prix sera déduit de votre première commande.'
        : project.sampleTerms === 'free'
          ? 'Votre échantillon offert est commandé.'
          : 'Votre échantillon est commandé.';
    footnote.hidden = true;
    $('#next-step').replaceChildren(recap, statusPanel(project));
  }
}

$('#back-to-tracking').addEventListener('click', () => show(4));

// SIMULATION DE DÉMO : le prototype n'a pas de logistique. Après « Commander
// mon échantillon », l'API fait passer le projet à « expédié » au bout
// de quelques secondes (simulateShipping dans api/src/projects.ts). Ici, on
// relit le projet toutes les 2 s, 30 s au plus, pour que la frise avance sous
// les yeux du client. Un vrai suivi viendrait du système de commande.
let shippingWatcher: number | undefined;

function watchShipping() {
  clearInterval(shippingWatcher);
  let tries = 0;
  shippingWatcher = window.setInterval(async () => {
    const project = state.project;
    if (!project || project.status !== 'sample_preparing' || ++tries > 15) {
      clearInterval(shippingWatcher);
      return;
    }
    const fresh = await api<Project>('GET', `/projects/${project.id}`).catch(
      () => null,
    );
    if (
      fresh &&
      fresh.id === state.project?.id &&
      fresh.status !== project.status
    ) {
      state.project = fresh;
      if (state.step === 4 || state.step === 5) RENDER[state.step]();
    }
  }, 2000);
}

// --- Démarrage : session déjà ouverte ? ---

enter()
  .then(async () => {
    const { id, step } = recall();
    if (id) {
      state.project = await api<Project>('GET', `/projects/${id}`).catch(
        () => null,
      );
    }
    show(state.project && step ? step : 1);
  })
  .catch(() => showLogin());
