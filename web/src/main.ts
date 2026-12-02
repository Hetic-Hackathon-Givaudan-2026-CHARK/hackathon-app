// Parcours du prototype haute fidélité « The flavour that takes shape »
// (ADR 0018) : un écran de connexion, 6 étapes (univers, idée, propositions,
// affinage, échantillon, suivi) et le tableau de bord. Pas de framework :
// l'état tient dans `state`, et chaque vue a une fonction qui la redessine.
import './style.css';
import { type Alert, alertsFor, isLate, pendingCount } from './alerts';
import { icon, type IconName } from './icons';
import { type SensoryPanel, sensoryPanel } from './radar';
import {
  api,
  ApiError,
  type Adjustments,
  type Client,
  type Compatibility,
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
  formatDate,
  formatDateTime,
  formatEuros,
  formatKg,
  FREE_VERSIONS,
  levelIndex,
  ORDER_STATUS_LABELS,
  PRODUCT_STATUS_TAGS,
  PRODUCT_TYPES,
  PROFILE_LABELS,
  qualificationLabel,
  type Question,
  questionsFor,
  sceneNotes,
  type Setting,
  settingsFor,
  STATUS_LABELS,
  synthesisLines,
  TIMELINE,
  UNIVERSE_CARDS,
  UNIVERSE_LABELS,
  understand,
  UNMET_TEXT,
  VERSION_FEE_EUR,
} from './labels';

type Step =
  | 'univers'
  | 'idee'
  | 'propositions'
  | 'affinage'
  | 'echantillon'
  | 'suivi'
  | 'tableau';

const STEPS: Step[] = [
  'univers',
  'idee',
  'propositions',
  'affinage',
  'echantillon',
  'suivi',
];

type Message = { from: 'ai' | 'user'; text: string };

// La conversation de l'étape « Votre idée » : le brief, puis le type de
// produit, puis les 4 questions de qualification (ADR 0016), dans cet ordre
const QUALIFICATION_ORDER: (keyof Qualification)[] = [
  'constraint',
  'market',
  'volume',
  'launch',
];
const LAST_STAGE = 1 + QUALIFICATION_ORDER.length;

type Chat = {
  messages: Message[];
  // 0 : brief attendu ; 1 : type de produit ; 2 à 5 : qualification ;
  // 6 : terminé
  stage: number;
  brief: string;
  productType: string;
  answers: Qualification;
  // La phrase d'introduction des questions n'est dite qu'une fois
  introduced: boolean;
  // Brouillon dont on relance les propositions (sinon : nouveau projet)
  projectId: string | null;
};

const newChat = (projectId: string | null = null): Chat => ({
  messages: [],
  stage: 0,
  brief: '',
  productType: '',
  answers: {},
  introduced: false,
  projectId,
});

// Les trois entrées de la barre latérale qui ouvrent le tableau de bord
type Section = 'dashboard' | 'projects' | 'orders';

// Préférences gardées dans le navigateur (ADR 0025) : un simple confort, la
// page fonctionne sans
const SIDEBAR_KEY = 'gv-sidebar';
const THEME_KEY = 'gv-theme';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Stockage indisponible : le choix vaut pour cette page
  }
}

const state = {
  client: null as Client | null,
  project: null as Project | null,
  projects: [] as ProjectSummary[],
  orders: [] as Order[],
  step: 'univers' as Step,
  section: 'dashboard' as Section,
  // Barre latérale : repliée en rail, ouverte en tiroir (téléphone), panneau
  // des réglages ouvert
  menu: {
    rail: stored(SIDEBAR_KEY) === 'rail',
    drawer: false,
    settings: false,
  },
  universe: null as Universe | null,
  // Référence affichée aux propositions (pas encore enregistrée)
  viewedId: null as string | null,
  chat: newChat(),
  draft: '',
  // Le petit assistant de l'écran des propositions
  side: { open: true, log: [] as Message[], text: '' },
  // La carte « Enregistrer mon projet » de l'écran échantillon
  saveMode: 'idle' as 'idle' | 'editing' | 'saved',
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
// d'erreur, retour à la connexion si la session a expiré. Un bouton à icône
// garde son icône : seul son état occupé (aria-busy) change.
async function run(
  target: HTMLButtonElement | null,
  busyLabel: string,
  action: () => Promise<void>,
) {
  const content = target ? [...target.childNodes] : [];
  if (target) {
    target.disabled = true;
    if (!target.classList.contains('icon-only')) {
      target.textContent = busyLabel;
    }
    target.setAttribute('aria-busy', 'true');
    target.classList.add('is-busy');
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
    // Si la vue a redessiné le bouton entre-temps, on ne le touche plus
    if (target?.classList.contains('is-busy')) {
      target.disabled = false;
      target.replaceChildren(...content);
      target.removeAttribute('aria-busy');
      target.classList.remove('is-busy');
    }
  }
}

const clicked = (event: Event) => event.currentTarget as HTMLButtonElement;

const view = (step: Step) => $(`#view-${step}`);

function button(
  label: string,
  onClick: (event: Event) => void,
  className = 'primary',
  extra: Record<string, unknown> = {},
) {
  return h(
    'button',
    { type: 'button', class: className, click: onClick, ...extra },
    label,
  );
}

const back = (label: string, step: Step) =>
  button(label, () => show(step), 'link-accent');

// Bouton d'envoi d'une conversation : une flèche vers le haut, sans texte,
// nommée pour les lecteurs d'écran (maquette V2, #69)
const sendButton = (
  onClick: (event: Event) => void,
  extra: Record<string, unknown> = {},
) =>
  h(
    'button',
    {
      type: 'button',
      class: 'send icon-only',
      'aria-label': 'Envoyer',
      click: onClick,
      ...extra,
    },
    icon('arrowUp'),
  );

// Au toucher, il n'y a pas de survol : l'infobulle reste visible 2 s (#67)
function showTip(target: HTMLElement) {
  target.classList.add('show-tip');
  setTimeout(() => target.classList.remove('show-tip'), 2000);
}

// --- Projet en cours ---

const isDraft = () => state.project?.status === 'draft';
const adjustable = () =>
  state.project?.status === 'draft' ||
  state.project?.status === 'brief_validated';
const selected = (): Proposition | undefined =>
  state.project?.propositions.find(
    (proposition) =>
      proposition.product.id === state.project?.selectedProductId,
  );
const productLabel = (proposition: Proposition) =>
  `${proposition.product.name} ${proposition.product.reference}`;
const currentVersion = (project: Project) => project.versions?.at(-1);
const universe = (): Universe =>
  state.project?.universe ?? state.universe ?? 'flavor';
// ADR 0020 : aucune référence proposée ne respecte le besoin
const isUnmet = () =>
  state.project?.compatibility?.hasCompatibleReference === false;

// --- Navigation ---

// Une étape n'est accessible que si le projet en cours le permet
function reachable(step: Step): boolean {
  const project = state.project;
  switch (step) {
    case 'idee':
      return state.universe !== null || project !== null;
    case 'propositions':
      return project !== null;
    case 'affinage':
      return selected() !== undefined;
    case 'echantillon':
      return project !== null && project.status !== 'draft';
    case 'suivi':
      return (
        project !== null &&
        !['draft', 'brief_validated'].includes(project.status)
      );
    default:
      return true;
  }
}

const RENDER: Record<Step, () => void> = {
  univers: renderUnivers,
  idee: renderIdee,
  propositions: renderPropositions,
  affinage: renderAffinage,
  echantillon: renderEchantillon,
  suivi: renderSuivi,
  tableau: renderTableau,
};

const progressButtons = [
  ...document.querySelectorAll<HTMLButtonElement>('#progress button'),
];

function show(step: Step) {
  state.step = reachable(step) ? step : 'univers';
  $('#login').hidden = true;
  for (const name of Object.keys(RENDER) as Step[]) {
    view(name).hidden = name !== state.step;
  }
  $('#progress').hidden = state.step === 'tableau';
  const index = STEPS.indexOf(state.step);
  progressButtons.forEach((item) => {
    const step = item.dataset.step as Step;
    const position = STEPS.indexOf(step);
    item.disabled = !reachable(step);
    item.classList.toggle('is-done', position < index);
    item.classList.toggle('is-current', position === index);
    if (position === index) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  remember();
  RENDER[state.step]();
  window.scrollTo({ top: 0 });
  // Un choix dans le tiroir le referme ; la page active change de surlignage
  state.menu.drawer = false;
  state.menu.settings = false;
  renderSidebar();
  // Le compteur « à suivre » et les conversations suivent chaque étape
  if (state.client && state.step !== 'tableau') refreshLists();
}

progressButtons.forEach((item) =>
  item.addEventListener('click', () => show(item.dataset.step as Step)),
);

// Après un rechargement de la page, on revient sur le même projet et la même
// étape (simple confort : l'état de référence reste côté serveur)
function remember() {
  try {
    sessionStorage.setItem(
      'parcours',
      JSON.stringify({
        id: state.project?.id,
        step: state.step,
        universe: state.universe,
      }),
    );
  } catch {
    // Stockage indisponible : on s'en passe
  }
}

function recall(): { id?: string; step?: Step; universe?: Universe } {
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

async function openProject(id: string) {
  state.project = await api<Project>('GET', `/projects/${id}`);
  state.universe = state.project.universe;
  state.viewedId = null;
  state.chat = newChat();
  state.side = { open: true, log: [], text: '' };
  state.saveMode = 'idle';
  const status = state.project.status;
  if (status === 'draft') show(selected() ? 'affinage' : 'propositions');
  else if (status === 'brief_validated' || status === 'expert_requested')
    show('echantillon');
  else show('suivi');
}

// --- Connexion ---

function showLogin(message = '') {
  state.client = null;
  state.project = null;
  state.projects = [];
  state.orders = [];
  clearInterval(shippingWatcher);
  $('#login').hidden = false;
  $('#progress').hidden = true;
  for (const name of Object.keys(RENDER) as Step[]) view(name).hidden = true;
  state.menu.drawer = false;
  state.menu.settings = false;
  renderSidebar();
  notify(message);
}

async function enter() {
  state.client = await api<Client>('GET', '/me');
  renderSidebar();
  refreshLists();
}

for (const item of document.querySelectorAll<HTMLButtonElement>(
  '[data-account]',
)) {
  item.addEventListener('click', () =>
    run(null, '', async () => {
      await api('POST', '/session', { account: item.dataset.account });
      await enter();
      state.project = null;
      state.universe = null;
      state.chat = newChat();
      show('univers');
    }),
  );
}

// --- Barre latérale (ADR 0025, #65, #70) et thème (#68) ---

const phone = matchMedia('(max-width: 767px)');
// Sur tablette, la barre reste en rail d'icônes, comme dans la maquette V2
const tablet = matchMedia('(min-width: 768px) and (max-width: 1023px)');

function newProject() {
  state.project = null;
  state.universe = null;
  state.chat = newChat();
  show('univers');
}

function goSection(section: Section) {
  state.section = section;
  show('tableau');
}

function talkToExpert() {
  if (reachable('echantillon')) show('echantillon');
  // ADR 0020 : un besoin non couvert va à l'expert dès le brouillon
  else if (isDraft() && isUnmet()) run(null, '', askExpert);
  else
    notify(
      'Validez d’abord votre brief : l’expert reçoit alors votre demande complète, sans rien réexpliquer.',
    );
}

function logout() {
  run(null, '', async () => {
    await api('DELETE', '/session');
    forget();
    showLogin();
  });
}

function isDark(): boolean {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === 'dark' || chosen === 'light') return chosen === 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

// Changer de thème ne redessine que la barre : le client reste à son étape,
// avec sa saisie en cours (#68)
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store(THEME_KEY, next);
  renderSidebar();
}

function toggleRail() {
  state.menu.rail = !state.menu.rail;
  store(SIDEBAR_KEY, state.menu.rail ? 'rail' : 'open');
  renderSidebar();
}

function openDrawer() {
  state.menu.drawer = true;
  renderSidebar();
  $<HTMLButtonElement>('#sidebar [data-key="close"]').focus();
}

function closeDrawer() {
  if (!state.menu.drawer) return;
  state.menu.drawer = false;
  state.menu.settings = false;
  renderSidebar();
  $('#menu-open').focus();
}

// L'entrée surlignée, une seule à la fois : la partie du tableau de bord
// affichée, sinon la conversation du projet ouvert, sinon aucune
function activeEntry(): string | null {
  if (state.step === 'tableau') return state.section;
  return state.project ? `project:${state.project.id}` : null;
}

function renderSidebar() {
  const aside = $('#sidebar');
  const client = state.client;
  document.body.classList.toggle('has-sidebar', client !== null);
  $('#mobilebar').hidden = client === null;
  aside.hidden = client === null;
  if (!client) {
    $('#sidebar-backdrop').hidden = true;
    $('#workspace').inert = false;
    return;
  }
  const { drawer, settings } = state.menu;
  const rail = !drawer && !phone.matches && (state.menu.rail || tablet.matches);
  aside.classList.toggle('is-rail', rail);
  aside.classList.toggle('is-open', drawer);
  document.body.classList.toggle('sidebar-rail', rail);
  $('#sidebar-backdrop').hidden = !drawer;
  // Tiroir ouvert : le reste de la page ne reçoit ni clic ni focus
  $('#workspace').inert = drawer;
  $('#menu-open').setAttribute('aria-expanded', String(drawer));

  // Le focus reste sur le même bouton quand la barre est redessinée
  const focused = aside.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).dataset.key
    : undefined;
  const active = activeEntry();
  const pending = pendingCount(alertsFor(state.projects, state.orders));

  const entry = (
    key: string,
    name: IconName,
    label: string,
    onClick: () => void,
    extra: Record<string, unknown> = {},
    after: Child = null,
  ) =>
    h(
      'button',
      {
        type: 'button',
        class:
          active === key ? 'sb-item tip-right is-active' : 'sb-item tip-right',
        'data-key': key,
        'data-tip': label,
        'aria-current': active === key ? 'page' : false,
        click: onClick,
        ...extra,
      },
      icon(name),
      h('span', { class: 'sb-label' }, label),
      after,
    );

  aside.replaceChildren(
    h(
      'div',
      { class: 'sb-head' },
      // En rail, le logo déplie la barre ; sinon il ramène au tableau de bord
      h(
        'button',
        {
          type: 'button',
          class: 'sb-brand tip-right',
          'data-key': 'brand',
          'data-tip': rail ? 'Déplier le menu' : 'Tableau de bord',
          'aria-label': rail
            ? 'Givaudan : déplier le menu'
            : 'Givaudan : tableau de bord',
          click: () =>
            rail && !tablet.matches ? toggleRail() : goSection('dashboard'),
        },
        h('span', { class: 'brand-dot', 'aria-hidden': 'true' }),
        h('strong', { class: 'sb-label' }, 'Givaudan'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'sb-icon sb-collapse',
          'data-key': 'collapse',
          'aria-label': 'Replier le menu',
          click: toggleRail,
        },
        icon('panel'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'sb-icon sb-close',
          'data-key': 'close',
          'aria-label': 'Fermer le menu',
          click: closeDrawer,
        },
        icon('close'),
      ),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'primary sb-new tip-right',
        'data-key': 'new',
        'data-tip': 'Nouveau projet',
        click: newProject,
      },
      icon('plus'),
      h('span', { class: 'sb-label' }, 'Nouveau projet'),
    ),
    h(
      'div',
      { class: 'sb-scroll' },
      h(
        'nav',
        { class: 'sb-nav', 'aria-label': 'Sections' },
        entry(
          'dashboard',
          'dashboard',
          'Tableau de bord',
          () => goSection('dashboard'),
          {},
          pending > 0
            ? h(
                'span',
                { class: 'badge', 'aria-label': `${pending} à suivre` },
                String(pending),
              )
            : null,
        ),
        entry('projects', 'bookmark', 'Projets enregistrés', () =>
          goSection('projects'),
        ),
        entry('orders', 'cart', 'Commandes', () => goSection('orders')),
        entry('expert', 'headphones', 'Parler à un expert', talkToExpert),
      ),
      // #70 : un projet est une conversation, nommée par son nom court
      state.projects.length > 0
        ? h(
            'div',
            { class: 'sb-convs' },
            h(
              'p',
              { class: 'sb-caption', id: 'sb-convs-title' },
              'Conversations',
            ),
            h(
              'ul',
              { 'aria-labelledby': 'sb-convs-title' },
              ...state.projects.map((project) =>
                h(
                  'li',
                  {},
                  entry(
                    `project:${project.id}`,
                    'message',
                    project.name,
                    () => run(null, '', () => openProject(project.id)),
                    { title: project.name },
                  ),
                ),
              ),
            ),
          )
        : null,
    ),
    h(
      'div',
      { class: 'sb-foot' },
      isDark()
        ? entry('theme', 'sun', 'Mode clair', toggleTheme)
        : entry('theme', 'moon', 'Mode sombre', toggleTheme),
      entry(
        'settings',
        'settings',
        'Réglages',
        () => {
          state.menu.settings = !state.menu.settings;
          renderSidebar();
        },
        { 'aria-expanded': String(settings), 'aria-controls': 'sb-settings' },
      ),
      settings
        ? h(
            'div',
            { class: 'sb-settings', id: 'sb-settings' },
            // #64 : le choix de la langue viendra ici
            h(
              'button',
              {
                type: 'button',
                class: 'sb-item',
                'data-key': 'logout',
                click: logout,
              },
              'Changer de compte',
            ),
          )
        : null,
      h(
        'div',
        { class: 'sb-profile' },
        h(
          'span',
          { class: 'sb-avatar', 'aria-hidden': 'true' },
          client.name.charAt(0).toUpperCase(),
        ),
        h(
          'span',
          { class: 'sb-label sb-who' },
          h('strong', {}, client.name),
          h('span', {}, client.company),
        ),
      ),
    ),
  );
  if (focused) {
    aside.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
  }
}

$('#menu-open').append(icon('menu'));
$('#menu-open').addEventListener('click', openDrawer);
$('#sidebar-backdrop').addEventListener('click', closeDrawer);
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.menu.settings) {
    state.menu.settings = false;
    renderSidebar();
    $<HTMLButtonElement>('#sidebar [data-key="settings"]').focus();
  } else {
    closeDrawer();
  }
});
// Rotation d'écran, fenêtre redimensionnée, thème du système changé
for (const query of [
  phone,
  tablet,
  matchMedia('(prefers-color-scheme: dark)'),
]) {
  query.addEventListener('change', () => {
    if (phone.matches === false) state.menu.drawer = false;
    renderSidebar();
  });
}

// --- 1. Univers ---

function renderUnivers() {
  view('univers').replaceChildren(
    h(
      'div',
      { class: 'view-head center' },
      h('h1', {}, 'Que souhaitez-vous créer ?'),
      h(
        'p',
        { class: 'lead' },
        'Choisissez l’univers de votre produit pour que nous vous guidions au mieux.',
      ),
    ),
    h(
      'div',
      { class: 'universes' },
      ...UNIVERSE_CARDS.map((card) =>
        h(
          'button',
          {
            type: 'button',
            class: 'universe',
            'aria-label': `${card.division} : ${card.text}`,
            click: () => {
              state.universe = card.universe;
              state.project = null;
              state.chat = newChat();
              state.draft = '';
              show('idee');
            },
          },
          h('img', { src: card.image, alt: '' }),
          h('span', { class: 'universe-shade', 'aria-hidden': 'true' }),
          h(
            'span',
            { class: 'universe-body' },
            h('span', { class: 'universe-eyebrow' }, card.eyebrow),
            h('span', { class: 'universe-title' }, card.division),
            h('span', { class: 'universe-text' }, card.text),
            h('span', { class: 'universe-cta' }, 'Commencer'),
          ),
        ),
      ),
    ),
  );
}

// --- 2. Votre idée : l'assistant en conversation ---

type ChatQuestion = {
  text: string;
  options: { value: string; label: string }[];
  free: boolean;
};

// La question posée à chaque étape de la conversation
function chatQuestion(stage: number): ChatQuestion | null {
  const u = universe();
  if (stage === 1) {
    return {
      text:
        u === 'flavor'
          ? 'Dans quel produit utiliserez-vous cet arôme ?'
          : 'Dans quel produit utiliserez-vous ce parfum ?',
      options: PRODUCT_TYPES[u].map((label) => ({ value: label, label })),
      free: true,
    };
  }
  const key = QUALIFICATION_ORDER[stage - 2];
  const question = questionsFor(u).find((item) => item.key === key);
  if (!question) return null;
  return {
    text: `${question.title} ${question.help}`,
    options: question.options,
    free: false,
  };
}

// La conversation d'un projet rouvert depuis la barre latérale (#70),
// retracée à partir de ce qui est enregistré : le brief, le type de produit et
// les réponses aux 4 questions, posées dans le même ordre
function transcript(project: Project): Message[] {
  const messages: Message[] = [{ from: 'user', text: project.brief }];
  const exchange = (stage: number, answer: string | undefined) => {
    const question = chatQuestion(stage);
    if (question && answer) {
      messages.push(
        { from: 'ai', text: question.text },
        { from: 'user', text: answer },
      );
    }
  };
  exchange(1, project.application);
  QUALIFICATION_ORDER.forEach((key, index) => {
    const value = project.qualification?.[key];
    exchange(
      index + 2,
      qualificationLabel(project.universe, key, value) ?? value,
    );
  });
  return messages;
}

// Une étape est sautée quand la phrase du client y a déjà répondu
function answered(chat: Chat, stage: number): boolean {
  if (stage === 1) return chat.productType !== '';
  return chat.answers[QUALIFICATION_ORDER[stage - 2]] !== undefined;
}

// Retient ce qu'une phrase libre dit déjà (sans écraser une réponse donnée)
// et renvoie ce qui vient d'être compris, pour le redire au client
function absorb(chat: Chat, text: string): string[] {
  const u = universe();
  const found = understand(u, text);
  const noted: string[] = [];
  if (!chat.productType && found.productType) {
    chat.productType = found.productType;
    noted.push(found.productType.toLowerCase());
  }
  for (const key of QUALIFICATION_ORDER) {
    const value = found.answers[key];
    if (value === undefined || chat.answers[key] !== undefined) continue;
    chat.answers = { ...chat.answers, [key]: value };
    const label = qualificationLabel(u, key, value);
    // Un pays garde sa majuscule
    if (label) noted.push(key === 'market' ? label : label.toLowerCase());
  }
  return noted;
}

// Passe à la première question sans réponse, en redisant d'abord ce qui a
// été compris de la dernière phrase
function advance(noted: string[] = []) {
  const chat = state.chat;
  // Première réponse de l'assistant : il salue l'idée
  const greeting =
    chat.stage === 0
      ? universe() === 'flavor'
        ? 'Bonne idée ! '
        : 'Très bien. '
      : '';
  let next = chat.stage + 1;
  while (next <= LAST_STAGE && answered(chat, next)) next += 1;
  chat.stage = next;
  const heard =
    noted.length > 0 ? `J’ai bien noté : ${noted.join(', ')}. ` : '';
  if (next > LAST_STAGE) {
    chat.messages.push({
      from: 'ai',
      text: `${greeting}${heard}Parfait, j’ai tout ce qu’il me faut. Je cherche les 3 références les plus proches de votre idée. Vous pourrez corriger chaque réponse à l’étape Affinage.`,
    });
    return;
  }
  const question = chatQuestion(next);
  if (!question) return;
  let intro = '';
  if (next >= 2 && !chat.introduced) {
    chat.introduced = true;
    const left = QUALIFICATION_ORDER.filter(
      (key) => chat.answers[key] === undefined,
    ).length;
    intro =
      left > 1
        ? `Encore ${left} questions courtes pour préparer le bon échantillon. `
        : 'Une dernière question pour préparer le bon échantillon. ';
  }
  chat.messages.push({
    from: 'ai',
    text: `${greeting}${heard}${intro}${question.text}`,
  });
}

function chatAnswer(value: string, label: string) {
  const chat = state.chat;
  chat.messages.push({ from: 'user', text: label });
  let noted: string[] = [];
  if (chat.stage === 1) {
    chat.productType = value;
    // Une réponse libre peut contenir d'autres réponses (« un skyr, en
    // Belgique »)
    noted = absorb(chat, label);
  } else {
    const key = QUALIFICATION_ORDER[chat.stage - 2];
    chat.answers = { ...chat.answers, [key]: value };
  }
  advance(noted);
  renderIdee();
}

function chatSend(text: string) {
  const chat = state.chat;
  const value = text.trim();
  if (!value) return;
  state.draft = '';
  if (chat.stage === 0) {
    if (value.length < 10) {
      notify('Décrivez votre idée en une phrase (10 caractères au moins).');
      return;
    }
    notify();
    chat.brief = value;
    chat.messages.push({ from: 'user', text: value });
    advance(absorb(chat, value));
    renderIdee();
    return;
  }
  const question = chatQuestion(chat.stage);
  if (!question) return;
  if (question.free) {
    chatAnswer(value, value);
    return;
  }
  // Une réponse tapée qui correspond à une réponse proposée est acceptée
  const match = question.options.find((option) =>
    option.label.toLowerCase().startsWith(value.toLowerCase()),
  );
  if (match) {
    chatAnswer(match.value, match.label);
  } else {
    chat.messages.push(
      { from: 'user', text: value },
      {
        from: 'ai',
        text: 'Choisissez l’une des réponses proposées : elles m’aident à préparer le bon échantillon.',
      },
    );
    renderIdee();
  }
}

// Le brief envoyé au classement : la phrase du client et son produit
function composedBrief(chat: Chat): string {
  // Le produit n'est ajouté que si la phrase ne le dit pas déjà
  const type = chat.productType.toLowerCase();
  const product =
    type && type !== 'autre' && !chat.brief.toLowerCase().includes(type)
      ? ` Produit : ${type}.`
      : '';
  return `${chat.brief}${product}`;
}

function finishChat(event: Event) {
  const chat = state.chat;
  run(clicked(event), 'Analyse de votre besoin…', async () => {
    // Le produit de la conversation sert au critère « application » (ADR 0020)
    const application =
      chat.productType && chat.productType !== 'Autre'
        ? chat.productType
        : undefined;
    const body = {
      brief: composedBrief(chat),
      universe: universe(),
      ...(application && { application }),
    };
    let project: Project;
    if (chat.projectId) {
      project = await api<Project>(
        'POST',
        `/projects/${chat.projectId}/propositions`,
        body,
      );
      project = await api<Project>('PATCH', `/projects/${project.id}`, {
        qualification: chat.answers,
      });
    } else {
      // Les réponses partent avec le brief : la compatibilité et le radar les
      // connaissent dès la création
      project = await api<Project>('POST', '/projects', {
        ...body,
        qualification: chat.answers,
      });
    }
    state.project = project;
    state.viewedId = null;
    state.side = { open: true, log: [], text: '' };
    state.saveMode = 'idle';
    show('propositions');
  });
}

function bubble(message: Message) {
  return message.from === 'user'
    ? h('div', { class: 'bubble user' }, message.text)
    : h(
        'div',
        { class: 'bubble-row' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, 'IA'),
        h('div', { class: 'bubble ai' }, message.text),
      );
}

function renderIdee() {
  const chat = state.chat;
  const u = universe();
  const resumed = state.project !== null && chat.messages.length === 0;
  const empty = chat.messages.length === 0 && !resumed;
  const question = chat.stage >= 1 ? chatQuestion(chat.stage) : null;
  const done = chat.stage > LAST_STAGE;

  const input = h('input', {
    type: 'text',
    id: 'chat-input',
    value: state.draft,
    disabled: done || resumed,
    placeholder:
      chat.stage === 0
        ? EXAMPLES[u][0].brief
        : done
          ? 'C’est prêt : voyez vos propositions ci-dessus'
          : question?.free
            ? 'Votre réponse…'
            : 'Choisissez une réponse ci-dessus, ou tapez-la',
    input: (event: Event) => {
      state.draft = (event.target as HTMLInputElement).value;
    },
    keydown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') chatSend(input.value);
    },
  });

  // Piste 06 de l'énoncé : repartir de l'historique du client (« retrouver
  // un parfum proche de celui lancé il y a trois ans »). Commandes et projets
  // sont déjà filtrés par l'API pour ce client.
  const known = [
    ...new Set([
      ...state.orders
        .filter((order) => order.product.universe === u)
        .map((order) => `${order.product.name} ${order.product.reference}`),
      ...state.projects
        .filter((project) => project.universe === u && project.productName)
        .map((project) => project.productName!),
    ]),
  ]
    // « Mangue Passion » seul est déjà couvert par « Mangue Passion FLV-201 »
    .filter(
      (name, _, all) =>
        !all.some((other) => other !== name && other.startsWith(`${name} `)),
    )
    .slice(0, 4);
  const startWith = (start: string) => {
    state.draft = start;
    renderIdee();
    const field = $<HTMLInputElement>('#chat-input');
    field.focus();
    field.setSelectionRange(start.length, start.length);
  };

  const starters: [string, string][] = [
    ['Partir d’un produit existant', 'Je cherche quelque chose de proche de '],
    [
      'Laisser l’assistant trouver les notes',
      u === 'flavor' ? 'Je veux un arôme pour ' : 'Je veux un parfum pour ',
    ],
    [
      'Découvrir de nouveaux ingrédients',
      'Je veux découvrir de nouveaux ingrédients pour ',
    ],
  ];

  view('idee').replaceChildren(
    h(
      'div',
      { class: 'narrow' },
      h(
        'div',
        { class: 'subbar' },
        back('← Retour', 'univers'),
        h(
          'span',
          { class: 'subbar-right' },
          h('span', { class: 'muted small' }, `Parcours ${UNIVERSE_LABELS[u]}`),
          chat.messages.length > 0
            ? button(
                'Nouvelle conversation',
                () => {
                  state.chat = newChat(isDraft() ? state.project!.id : null);
                  renderIdee();
                },
                'pill',
              )
            : null,
        ),
      ),
      empty
        ? h(
            'div',
            { class: 'chat-welcome' },
            h(
              'h1',
              {},
              'Je suis l’assistant Givaudan,',
              h('br'),
              'je suis là pour vous guider !',
            ),
            h(
              'div',
              { class: 'starters' },
              ...starters.map(([label, start]) =>
                button(label, () => startWith(start), 'starter'),
              ),
            ),
            known.length > 0
              ? h(
                  'div',
                  { class: 'inspiration history' },
                  h('p', {}, 'Repartir d’une de vos références'),
                  h(
                    'div',
                    { class: 'chips' },
                    ...known.map((name) =>
                      button(
                        name,
                        () =>
                          startWith(
                            `Je cherche quelque chose de proche de ${name}, pour `,
                          ),
                        'chip',
                        { 'aria-label': `Partir de ${name}` },
                      ),
                    ),
                  ),
                )
              : null,
          )
        : null,
      resumed
        ? h(
            'div',
            { class: 'messages' },
            ...transcript(state.project!).map(bubble),
            bubble({
              from: 'ai',
              text: isDraft()
                ? 'Votre brouillon est ouvert. Retrouvez ses propositions, ou démarrez une nouvelle conversation pour les relancer.'
                : 'Ce projet est déjà lancé : retrouvez-le dans le suivi.',
            }),
            h(
              'div',
              { class: 'chat-options' },
              isDraft()
                ? button(
                    'Nouvelle conversation',
                    () => {
                      state.chat = newChat(state.project!.id);
                      renderIdee();
                    },
                    'option',
                  )
                : null,
              button(
                isDraft() ? 'Voir les propositions →' : 'Voir ma demande →',
                () => show(isDraft() ? 'propositions' : 'echantillon'),
              ),
            ),
          )
        : null,
      chat.messages.length > 0
        ? h(
            'div',
            { class: 'messages', 'aria-live': 'polite' },
            ...chat.messages.map(bubble),
            question && !done
              ? h(
                  'div',
                  { class: 'chat-options' },
                  ...question.options.map((option) =>
                    button(
                      option.label,
                      () => chatAnswer(option.value, option.label),
                      'option',
                    ),
                  ),
                )
              : null,
            done
              ? h(
                  'div',
                  { class: 'chat-options' },
                  button('Voir mes propositions →', finishChat),
                )
              : null,
          )
        : null,
      h(
        'div',
        { class: 'composer' },
        // Ajout d'un brief PDF, pas encore disponible (#67) : aria-disabled
        // plutôt que disabled, sinon ni le survol ni le focus n'affichent
        // l'infobulle
        h(
          'button',
          {
            type: 'button',
            class: 'composer-add has-tip',
            'aria-disabled': 'true',
            'aria-label': 'Ajouter un brief PDF (bientôt disponible)',
            'data-tip': 'Ajouter un brief PDF',
            click: (event: Event) => showTip(clicked(event)),
          },
          icon('plus', 24),
        ),
        h(
          'label',
          { class: 'composer-field' },
          h('span', { class: 'visually-hidden' }, 'Décrivez votre idée'),
          input,
        ),
        sendButton(() => chatSend(input.value), {
          disabled: done || resumed,
        }),
      ),
      empty
        ? h(
            'div',
            { class: 'inspiration' },
            h('p', {}, 'Besoin d’inspiration ?'),
            h(
              'div',
              { class: 'chips' },
              ...EXAMPLES[u].map((example) =>
                button(example.label, () => chatSend(example.brief), 'chip', {
                  title: example.brief,
                }),
              ),
            ),
          )
        : null,
    ),
  );
}

// --- La scène : les notes de la référence, sans pourcentage (ADR 0018) ---

function scene(title: string, proposition?: Proposition) {
  const notes = proposition
    ? sceneNotes(proposition.product.profile ?? '')
    : [];
  return h(
    'div',
    { class: 'scene-wrap' },
    h('p', { class: 'scene-title' }, title),
    h(
      'div',
      { class: 'scene' },
      ...notes.map((note) =>
        h(
          'div',
          { class: 'scene-item' },
          h('span', {
            class: 'scene-shape',
            style: note.style,
            'aria-hidden': 'true',
          }),
          h('span', { class: 'scene-name' }, note.name),
        ),
      ),
    ),
    h('div', { class: 'scene-floor', 'aria-hidden': 'true' }),
  );
}

// --- Compatibilité (ADR 0020) : toujours à part du radar, à l'affinage ---

function compatibilityList(compatibility: Compatibility) {
  return h(
    'ul',
    { class: 'compat-list' },
    ...compatibility.criteria.map((criterion) =>
      h(
        'li',
        { class: criterion.ok ? 'is-ok' : 'is-ko' },
        h(
          'span',
          { class: 'compat-icon', 'aria-hidden': 'true' },
          criterion.ok ? '✓' : '✕',
        ),
        h(
          'span',
          {},
          h(
            'strong',
            {},
            `${criterion.label} : ${criterion.ok ? 'conforme' : 'non conforme'}`,
          ),
          h('span', { class: 'muted small' }, criterion.detail),
        ),
      ),
    ),
  );
}

async function askExpert() {
  state.project = await api<Project>(
    'POST',
    `/projects/${state.project!.id}/next-step`,
    { choice: 'expert' },
  );
  show('echantillon');
}

const requestExpert = (event: Event) =>
  run(clicked(event), 'Demande en cours…', askExpert);

// Le besoin n'est couvert par aucune référence : on le dit, et l'expert
// passe en premier
function unmetBanner(project: Project) {
  const reason = project.compatibility?.unmetReason ?? 'no_match';
  return h(
    'div',
    { class: 'card unmet', role: 'status' },
    h('strong', {}, 'Aucune référence ne couvre entièrement votre besoin'),
    h(
      'p',
      { class: 'small' },
      `Raison principale : ${UNMET_TEXT[reason]}. Les références restent affichées, mais un expert Givaudan peut vous proposer une solution sur mesure, sans que vous ayez à tout réexpliquer.`,
    ),
    isDraft() ? button('Parler à un expert', requestExpert, 'primary') : null,
  );
}

// --- 3. Propositions ---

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
  const current = viewed();
  state.viewedId = current?.product.id ?? null;
  const word = project.universe === 'flavor' ? 'arôme' : 'parfum';

  view('propositions').replaceChildren(
    h(
      'div',
      { class: 'subbar wide' },
      back('← Retour', 'idee'),
      h('p', { class: 'muted small' }, `Votre idée : ${project.brief}`),
    ),
    h(
      'div',
      { class: 'stage-layout' },
      h(
        'section',
        { class: 'stage' },
        sideAssistant(),
        scene(
          `Votre ${word} prend forme · ${current?.product.name ?? ''}`,
          current,
        ),
      ),
      h(
        'aside',
        { class: 'stage-panel' },
        h(
          'div',
          {},
          h(
            'h1',
            {},
            `${project.propositions.length} références proches de votre idée`,
          ),
          h(
            'p',
            { class: 'muted small' },
            'Sélectionnez-en une pour la voir prendre forme.',
          ),
        ),
        isUnmet() ? unmetBanner(project) : null,
        ...project.propositions.map((proposition) =>
          propositionCard(proposition, proposition === current),
        ),
      ),
    ),
    h(
      'div',
      { class: 'actionbar' },
      isUnmet() && isDraft()
        ? button('Parler à un expert', requestExpert, 'primary')
        : button('Parler à un expert', talkToExpert, 'secondary'),
      button(
        isDraft()
          ? isUnmet()
            ? 'Affiner quand même →'
            : 'Affiner cette proposition →'
          : 'Voir le profil affiné →',
        (event) =>
          run(clicked(event), 'Un instant…', async () => {
            // Le choix n'est enregistré qu'ici, au passage à l'affinage
            const id = state.viewedId;
            if (isDraft() && id && id !== project.selectedProductId) {
              state.project = await api<Project>(
                'PATCH',
                `/projects/${project.id}`,
                { selectedProductId: id },
              );
            }
            show('affinage');
          }),
        isUnmet() && isDraft() ? 'secondary' : 'primary',
        { disabled: !isDraft() && !selected() },
      ),
    ),
  );
}

// Première lettre en capitale : « halal » → « Halal »
const capitalized = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

// Sous-titre d'une carte : les notes de la fiche (« Mangue mûre · fruit de la
// passion »)
const notesLine = (profile = '') =>
  capitalized(
    profile
      .split(',')
      .map((note) => note.trim())
      .filter(Boolean)
      .slice(0, 4)
      .join(' · '),
  );

// Les tags d'une carte : naturalité et certifications, puis le statut de la
// référence s'il limite l'échantillon ou la commande (#66)
function productTags(proposition: Proposition) {
  const { product } = proposition;
  const tags = [
    ...(product.naturalness ? [product.naturalness] : []),
    ...(product.certifications ?? []),
  ].map((tag) => h('span', { class: 'tag' }, capitalized(tag)));
  const status =
    product.status && product.status !== 'approved'
      ? PRODUCT_STATUS_TAGS[product.status]
      : undefined;
  if (status) {
    const explained = proposition.glossary?.find(
      (entry) => entry.term === status.toLowerCase(),
    );
    tags.push(
      h('span', { class: 'tag is-neutral', title: explained?.plain }, status),
    );
  }
  return tags.length > 0 ? h('div', { class: 'tags' }, ...tags) : null;
}

// Une carte qui se lit d'un coup d'œil (#66) : le nom et les notes ; ouverte,
// les tags, « En clair », la raison et les notes. Ni score, ni prix, ni
// conformité : la compatibilité s'affiche à l'affinage (ADR 0020), et le prix
// au devis de commande (ADR 0017).
function propositionCard(proposition: Proposition, active: boolean) {
  const { product } = proposition;
  const chosen = state.project?.selectedProductId === product.id;
  const notes = notesLine(product.profile);
  return h(
    'article',
    { class: active ? 'pick is-active' : 'pick' },
    h(
      'button',
      {
        type: 'button',
        class: 'pick-head',
        'aria-expanded': String(active),
        click: () => {
          state.viewedId = product.id;
          renderPropositions();
        },
      },
      h('strong', { class: 'pick-title' }, product.name),
      notes ? h('span', { class: 'muted small' }, notes) : null,
      chosen && !isDraft()
        ? h('span', { class: 'tag-accent' }, 'Retenue pour votre projet')
        : null,
    ),
    active ? propositionDetail(proposition) : null,
  );
}

function propositionDetail(proposition: Proposition) {
  const { product } = proposition;
  const notes = sceneNotes(product.profile ?? '');
  // « En clair » : la famille de la fiche, sans jargon
  const family = product.family?.toLowerCase();
  const plain =
    proposition.glossary?.find((entry) => entry.term === family)?.plain ??
    proposition.profileHighlight;
  return h(
    'div',
    { class: 'pick-detail' },
    productTags(proposition),
    plain
      ? h('p', { class: 'plain' }, h('strong', {}, 'En clair : '), plain)
      : null,
    h(
      'p',
      {},
      h('strong', {}, 'Pourquoi cette référence ? '),
      proposition.reason,
    ),
    // Les notes de la fiche, sans pourcentage : le catalogue n'a pas de
    // composition (ADR 0018)
    notes.length > 0
      ? h(
          'div',
          { class: 'notes' },
          h('span', { class: 'eyebrow' }, PROFILE_LABELS[product.universe]),
          ...notes.map((note) =>
            h(
              'div',
              { class: 'note-row' },
              h('span', {
                class: 'note-dot',
                style: note.style.slice(note.style.indexOf('background')),
                'aria-hidden': 'true',
              }),
              note.name,
            ),
          ),
        )
      : null,
  );
}

// Le petit assistant de l'écran des propositions : un détail ajouté relance
// les propositions du brouillon
function sideAssistant() {
  const side = state.side;
  if (!side.open) {
    return button(
      'Afficher l’assistant',
      () => {
        side.open = true;
        renderPropositions();
      },
      'pill side-toggle',
    );
  }
  const log: Message[] = [
    {
      from: 'ai',
      text: 'Voici les références proches de votre idée. Dites-moi si vous voulez ajuster quelque chose.',
    },
    ...side.log,
  ];
  const send = (target: HTMLButtonElement | null) => {
    const detail = side.text.trim();
    if (!detail) return;
    const project = state.project!;
    if (!isDraft()) {
      side.log.push(
        { from: 'user', text: detail },
        {
          from: 'ai',
          text: 'Votre brief est déjà validé : pour le changer, démarrez un nouveau projet depuis le tableau de bord.',
        },
      );
      side.text = '';
      renderPropositions();
      return;
    }
    run(target, 'Recherche…', async () => {
      state.project = await api<Project>(
        'POST',
        `/projects/${project.id}/propositions`,
        { brief: `${project.brief} ${detail}`, universe: project.universe },
      );
      side.log.push(
        { from: 'user', text: detail },
        {
          from: 'ai',
          text: 'C’est noté : voici les références revues avec ce détail.',
        },
      );
      side.text = '';
      state.viewedId = null;
      renderPropositions();
    });
  };
  const input = h('input', {
    type: 'text',
    value: side.text,
    placeholder: 'Ajoutez un détail…',
    input: (event: Event) => {
      side.text = (event.target as HTMLInputElement).value;
    },
    keydown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') send(null);
    },
  });
  return h(
    'div',
    { class: 'side-assistant' },
    h(
      'div',
      { class: 'side-head' },
      h(
        'span',
        { class: 'side-title' },
        h('span', { class: 'avatar small', 'aria-hidden': 'true' }, 'IA'),
        'Assistant',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn',
          'aria-label': 'Masquer l’assistant',
          click: () => {
            side.open = false;
            renderPropositions();
          },
        },
        '–',
      ),
    ),
    h(
      'div',
      { class: 'side-log' },
      ...log.map((message) =>
        h('p', { class: `side-msg ${message.from}` }, message.text),
      ),
    ),
    h(
      'div',
      { class: 'side-form' },
      h(
        'label',
        { class: 'side-field' },
        h('span', { class: 'visually-hidden' }, 'Écrire à l’assistant'),
        input,
      ),
      sendButton((event) => send(clicked(event))),
    ),
  );
}

// --- 4. Affinage ---

let adjustments: Required<Adjustments> = { ...DEFAULT_ADJUSTMENTS };
let answers: Qualification = {};
let saveTimer: number | undefined;
// Radar et score de l'affinage (ADR 0019) : ils suivent le même état que les
// curseurs et la scène
let sensory: SensoryPanel | null = null;

function renderAffinage() {
  const project = state.project!;
  const proposition = selected()!;
  const editable = adjustable();
  adjustments = { ...DEFAULT_ADJUSTMENTS, ...project.adjustments };
  answers = { ...project.qualification };
  const word = project.universe === 'flavor' ? 'arôme' : 'parfum';
  const maker =
    project.universe === 'flavor' ? 'l’aromaticien' : 'le parfumeur';
  const missing = questionsFor(project.universe).filter(
    (question) => answers[question.key] === undefined,
  );
  sensory = project.sensory
    ? sensoryPanel(project.sensory, adjustments, proposition.product.name)
    : null;

  view('affinage').replaceChildren(
    h(
      'div',
      { class: 'subbar wide' },
      back('← Revoir les propositions', 'propositions'),
      h(
        'p',
        { class: 'muted small' },
        `Base : ${productLabel(proposition)} · ${project.name}`,
      ),
    ),
    h(
      'div',
      { class: 'stage-layout' },
      h(
        'section',
        { class: 'stage is-tuned' },
        scene(
          `Votre ${word} prend forme · ${proposition.product.name}`,
          proposition,
        ),
        sensory?.element,
        proposition.compatibility
          ? h(
              'section',
              { class: 'card compat-card', 'aria-label': 'Compatibilité' },
              h('h2', {}, 'Compatibilité de la référence'),
              h(
                'p',
                { class: 'muted small' },
                'Critères à part du radar : ils ne changent pas le score sensoriel.',
              ),
              compatibilityList(proposition.compatibility),
            )
          : null,
      ),
      h(
        'aside',
        { class: 'stage-panel' },
        h(
          'div',
          {},
          h('h1', {}, `Affinez votre ${word}`),
          h(
            'p',
            { class: 'muted small' },
            editable
              ? `Trois réglages indépendants, trois niveaux chacun : ce sont des orientations pour ${maker}, pas des dosages. Il n’y a rien à répartir ni de total à atteindre.`
              : 'La suite du projet est lancée : ces réglages sont figés.',
          ),
        ),
        // Toutes les réponses restent corrigeables : certaines ont été
        // déduites de la phrase du client, sans question
        editable
          ? h(
              'details',
              { class: 'card soft answers-card', open: missing.length > 0 },
              h(
                'summary',
                {},
                missing.length > 0
                  ? `Il nous manque ${missing.length} réponse${missing.length > 1 ? 's' : ''}`
                  : 'Vos réponses sur le projet (modifiables)',
              ),
              h(
                'div',
                { class: 'questions', change: onAnswer },
                ...questionsFor(project.universe).map((question) =>
                  questionField(question, editable),
                ),
              ),
            )
          : null,
        h(
          'div',
          { class: 'sliders' },
          ...settingsFor(project.universe).map((setting) =>
            slider(setting, editable),
          ),
        ),
        h(
          'div',
          { class: 'card soft profile', 'aria-live': 'polite' },
          h(
            'div',
            { class: 'profile-head' },
            h('strong', {}, 'Votre brief ajusté'),
            h('span', { class: 'muted small' }, 'Synthèse en direct'),
          ),
          h('ul', { id: 'synthesis' }, ...synthesisItems()),
          h('p', { id: 'save-state', class: 'muted small' }),
        ),
        h(
          'div',
          { class: 'tip' },
          h('span', { class: 'avatar', 'aria-hidden': 'true' }, 'IA'),
          h(
            'p',
            {},
            `Un petit changement suffit : ${maker} part de ces orientations. La formule finale est validée par un expert Givaudan.`,
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'actionbar' },
      button(
        isDraft() ? 'Valider mon brief →' : 'Voir ma demande →',
        validateBrief,
      ),
    ),
  );
  syncTuning();
}

// Un seul état, les réglages, pilote les curseurs, la scène, le radar et le
// score (ADR 0019)
function syncTuning() {
  const stage = view('affinage').querySelector<HTMLElement>('.stage');
  for (const setting of settingsFor(universe())) {
    const level = levelIndex(setting, adjustments[setting.key]) / 2;
    stage?.style.setProperty(`--tune-${setting.key}`, String(level));
  }
  if (sensory && state.project?.sensory) {
    sensory.update(state.project.sensory, adjustments);
  }
}

const synthesisItems = () =>
  synthesisLines(universe(), adjustments, answers).map((line) =>
    h('li', {}, line),
  );

function renderSynthesis() {
  $('#synthesis').replaceChildren(...synthesisItems());
}

function slider(setting: Setting, editable: boolean) {
  const index = levelIndex(setting, adjustments[setting.key]);
  const id = `slider-${setting.key}`;
  const output = h('output', { for: id }, setting.levels[index].label);
  const input = h('input', {
    type: 'range',
    id,
    min: '0',
    max: '2',
    step: '1',
    value: String(index),
    disabled: !editable,
    'aria-valuetext': setting.levels[index].label,
    style: `--fill: ${index * 50}%`,
    input: () => {
      const level = setting.levels[Number(input.value)];
      adjustments = { ...adjustments, [setting.key]: level.value };
      input.setAttribute('aria-valuetext', level.label);
      input.style.setProperty('--fill', `${Number(input.value) * 50}%`);
      output.textContent = level.label;
      renderSynthesis();
      syncTuning();
      scheduleSave();
    },
  });
  return h(
    'div',
    { class: 'slider' },
    h(
      'div',
      { class: 'slider-head' },
      h('label', { for: id }, setting.title),
      output,
    ),
    input,
    h(
      'div',
      { class: 'slider-ends', 'aria-hidden': 'true' },
      h('span', {}, setting.ends[0]),
      h('span', {}, setting.ends[1]),
    ),
  );
}

// Une question de qualification : des réponses en pastilles (boutons radio)
function questionField(question: Question, editable: boolean) {
  const helpId = `help-${question.key}`;
  return h(
    'fieldset',
    { class: 'question', 'aria-describedby': helpId },
    h('legend', {}, question.title),
    h('p', { id: helpId, class: 'muted small' }, question.help),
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

function onAnswer(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.type !== 'radio') return;
  answers = { ...answers, [input.name]: input.value };
  renderSynthesis();
  scheduleSave();
}

// Enregistrement par PATCH, regroupé pendant que le curseur bouge
function scheduleSave() {
  $('#save-state').textContent = 'Enregistrement…';
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => run(null, '', saveAdjustments), 400);
}

async function saveAdjustments() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  state.project = await api<Project>(
    'PATCH',
    `/projects/${state.project!.id}`,
    { adjustments, qualification: answers },
  );
  // La réponse porte le calcul de l'API : une réponse aux questions peut
  // avoir déplacé le besoin initial
  if (state.step === 'affinage') syncTuning();
  const label = document.querySelector('#save-state');
  if (label) label.textContent = 'Préférences enregistrées.';
}

function validateBrief(event: Event) {
  run(clicked(event), 'Validation…', async () => {
    if (adjustable()) {
      // ADR 0016 : pas de brief validé sans les 4 réponses
      const missing = questionsFor(universe()).filter(
        (question) => answers[question.key] === undefined,
      );
      if (missing.length > 0) {
        notify(
          `Encore ${missing.length} question${missing.length > 1 ? 's' : ''} sur votre projet : « ${missing[0].title} »`,
        );
        document
          .querySelector<HTMLInputElement>(`input[name="${missing[0].key}"]`)
          ?.focus();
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
    state.saveMode = 'idle';
    show('echantillon');
  });
}

// --- 5. Échantillon, expert ou enregistrement ---

function chooseNextStep(choice: 'sample' | 'expert', busyLabel: string) {
  return (event: Event) =>
    run(clicked(event), busyLabel, async () => {
      state.project = await api<Project>(
        'POST',
        `/projects/${state.project!.id}/next-step`,
        { choice },
      );
      if (choice === 'sample') {
        watchShipping();
        show('suivi');
      } else {
        renderEchantillon();
      }
    });
}

function answerLabel(key: keyof Qualification): string | null {
  const project = state.project!;
  return (
    qualificationLabel(project.universe, key, project.qualification?.[key]) ??
    null
  );
}

function summaryCard(project: Project) {
  const proposition = selected();
  const orientations = synthesisLines(
    project.universe,
    { ...DEFAULT_ADJUSTMENTS, ...project.adjustments },
    {},
  ).join(' · ');
  const facts: [string, string | null][] = [
    ['Projet', project.name],
    ['Référence choisie', proposition ? productLabel(proposition) : null],
    ['Vos orientations', orientations],
    ['Contrainte prioritaire', answerLabel('constraint')],
    ['Premier marché', answerLabel('market')],
    ['Volume annuel', answerLabel('volume')],
    ['Lancement', answerLabel('launch')],
  ];
  return h(
    'div',
    { class: 'card summary' },
    h(
      'dl',
      {},
      ...facts
        .filter((fact): fact is [string, string] => Boolean(fact[1]))
        .map(([term, value]) =>
          h('div', {}, h('dt', {}, term), h('dd', {}, value)),
        ),
    ),
    adjustable() ? back('Modifier', 'affinage') : null,
  );
}

function offerCopy(project: Project) {
  const offer = project.sampleOffer;
  if (!offer) {
    return {
      note: 'Répondez aux questions sur votre projet pour connaître votre offre',
      label: 'Répondre aux questions',
    };
  }
  if (offer.decision === 'free') {
    return {
      note: 'Échantillon offert · Sans engagement',
      label: 'Commander mon échantillon offert',
    };
  }
  if (offer.decision === 'paid') {
    return {
      note: 'Échantillon facturé · Déduit de votre première commande',
      label: 'Commander mon échantillon',
    };
  }
  return {
    note: 'Un expert doit intervenir avant tout envoi',
    label: 'Échantillon indisponible en ligne',
  };
}

function renderEchantillon() {
  const project = state.project!;
  const offer = project.sampleOffer;
  const restricted = selected()?.product.status === 'restricted';
  const sampleOpen =
    project.status === 'brief_validated' ||
    project.status === 'expert_requested';
  const copy = offerCopy(project);
  const proposition = selected();
  // ADR 0020 : la recommandation est confirmée avant l'échantillon
  const confirmed = Boolean(project.recommendationConfirmedAt);
  const expertFirst = offer?.decision === 'expert' || isUnmet();

  // ADR 0016 : l'API décide de l'offre à partir des 4 réponses
  const sampleCard = h(
    'article',
    { class: expertFirst ? 'card choice' : 'card choice highlight' },
    h('span', { class: 'eyebrow' }, 'Tester'),
    h('h2', {}, 'Recevoir mon échantillon'),
    h(
      'p',
      {},
      'Testez-le dans votre produit, puis donnez votre avis depuis le suivi : l’assistant ajuste la proposition ou prépare votre première commande.',
    ),
    offer
      ? h(
          'ul',
          { class: 'reasons' },
          ...offer.reasons.map((reason) => h('li', {}, reason)),
        )
      : null,
    h(
      'p',
      { class: 'choice-note' },
      offer && offer.decision !== 'expert' && !confirmed
        ? 'Confirmez d’abord la recommandation ci-dessus'
        : copy.note,
    ),
    button(
      copy.label,
      offer
        ? chooseNextStep('sample', 'Commande en cours…')
        : () => show('affinage'),
      'primary wide',
      {
        disabled:
          offer?.decision === 'expert' || (Boolean(offer) && !confirmed),
      },
    ),
  );

  const expertCard = h(
    'article',
    { class: expertFirst ? 'card choice highlight' : 'card choice' },
    h('span', { class: 'eyebrow' }, 'Être accompagné'),
    h('h2', {}, 'Échanger avec un expert'),
    h(
      'p',
      {},
      isUnmet()
        ? 'Recommandé : aucune référence du catalogue ne couvre entièrement votre besoin. Un spécialiste vous propose une solution sur mesure.'
        : expertFirst
          ? 'Recommandé pour ce projet : un spécialiste vérifie la référence pour votre marché et vous propose une alternative si besoin.'
          : restricted
            ? 'Cette référence est en diffusion restreinte : un spécialiste confirme son éligibilité et vous aide à préciser le profil.'
            : 'Un expert Givaudan reçoit ce résumé : vous n’avez rien à réexpliquer.',
    ),
    project.status === 'expert_requested'
      ? h(
          'p',
          { class: 'choice-note' },
          'Demande transmise · Un expert vous recontacte',
        )
      : button(
          'Demander l’avis d’un expert Givaudan',
          chooseNextStep('expert', 'Demande en cours…'),
          'secondary wide',
        ),
    project.status === 'expert_requested'
      ? h(
          'p',
          { class: 'muted small italic' },
          'Démonstration : la demande est enregistrée, mais aucun expert n’est prévenu.',
        )
      : null,
  );

  view('echantillon').replaceChildren(
    h(
      'div',
      { class: 'narrow wide-ish' },
      h(
        'div',
        { class: 'subbar' },
        back('← Retour', 'affinage'),
        back('Tableau de bord', 'tableau'),
      ),
      h(
        'div',
        { class: 'view-head' },
        h(
          'h1',
          {},
          sampleOpen ? 'Votre demande est prête' : 'Votre demande est lancée',
        ),
        h(
          'p',
          { class: 'lead' },
          sampleOpen
            ? 'L’assistant a résumé votre projet. Vérifiez-le, puis choisissez la suite.'
            : 'Votre échantillon est commandé : retrouvez son avancement dans le suivi.',
        ),
      ),
      summaryCard(project),
      sampleOpen && proposition ? confirmCard(project, proposition) : null,
      sampleOpen
        ? h(
            'div',
            { class: 'choices' },
            ...(!proposition
              ? [expertCard, saveCard(project)]
              : expertFirst
                ? [expertCard, sampleCard, saveCard(project)]
                : [sampleCard, expertCard, saveCard(project)]),
          )
        : h(
            'div',
            { class: 'card soft row' },
            h('p', {}, STATUS_LABELS[project.status]),
            button('Suivre ma demande →', () => show('suivi')),
          ),
      sampleOpen
        ? h(
            'p',
            { class: 'muted small' },
            'Les coordonnées et l’adresse de livraison sont confirmées à l’étape suivante.',
          )
        : null,
    ),
  );
}

// ADR 0020 : « Cette recommandation correspond à mon besoin ». Horodatée par
// l'API, elle ouvre la demande d'échantillon et compte dans la North Star.
function confirmCard(project: Project, proposition: Proposition) {
  if (project.recommendationConfirmedAt) {
    return h(
      'div',
      { class: 'card confirm is-done', role: 'status' },
      h(
        'p',
        {},
        h('strong', {}, '✓ Recommandation confirmée'),
        ` le ${formatDateTime(project.recommendationConfirmedAt)} : ${productLabel(proposition)} correspond à votre besoin.`,
      ),
    );
  }
  const compatibility = proposition.compatibility;
  const facts = [
    project.sensory && `profil sensoriel ${project.sensory.score}/100`,
    compatibility &&
      (compatibility.compatible
        ? 'compatible avec vos critères'
        : `non conforme : ${compatibility.criteria
            .filter((criterion) => !criterion.ok)
            .map((criterion) => criterion.label.toLowerCase())
            .join(', ')}`),
  ].filter(Boolean);
  return h(
    'div',
    { class: 'card confirm' },
    h('h2', {}, 'Cette recommandation correspond-elle à votre besoin ?'),
    h(
      'p',
      {},
      h('strong', {}, productLabel(proposition)),
      facts.length > 0 ? ` · ${facts.join(' · ')}` : '',
    ),
    h(
      'p',
      { class: 'muted small' },
      'Votre confirmation garantit que l’échantillon part sur la bonne référence. Si elle ne vous convient pas, parlez à un expert : il reprend votre demande telle quelle.',
    ),
    button(
      'Oui, cette recommandation correspond à mon besoin',
      (event) =>
        run(clicked(event), 'Confirmation…', async () => {
          state.project = await api<Project>(
            'POST',
            `/projects/${project.id}/confirm-recommendation`,
          );
          renderEchantillon();
        }),
      'primary',
    ),
  );
}

// « Plus tard » : nommer le projet et le retrouver dans le tableau de bord
function saveCard(project: Project) {
  const field = h('input', {
    type: 'text',
    id: 'project-name',
    value: project.name,
  });
  return h(
    'article',
    { class: 'card choice' },
    h('span', { class: 'eyebrow' }, 'Plus tard'),
    h('h2', {}, 'Enregistrer mon projet'),
    h(
      'p',
      {},
      'Gardez-le dans votre tableau de bord et revenez-y quand vous voulez.',
    ),
    state.saveMode === 'idle'
      ? button(
          'Enregistrer',
          () => {
            state.saveMode = 'editing';
            renderEchantillon();
            $<HTMLInputElement>('#project-name').select();
          },
          'secondary wide',
        )
      : null,
    state.saveMode === 'editing'
      ? h(
          'div',
          { class: 'save-form' },
          h('label', { class: 'label', for: 'project-name' }, 'Nom du projet'),
          field,
          button(
            'Enregistrer dans mon tableau de bord',
            (event) =>
              run(clicked(event), 'Enregistrement…', async () => {
                state.project = await api<Project>(
                  'PATCH',
                  `/projects/${project.id}`,
                  { name: field.value },
                );
                state.saveMode = 'saved';
                renderEchantillon();
              }),
            'primary wide',
          ),
        )
      : null,
    state.saveMode === 'saved'
      ? h(
          'div',
          { class: 'saved' },
          h('strong', {}, `✓ Enregistré sous « ${project.name} »`),
          button(
            'Voir le tableau de bord',
            () => show('tableau'),
            'primary wide',
          ),
        )
      : null,
  );
}

// --- 6. Suivi ---

function panelCopy(project: Project): { title: string; text: string } {
  const version = currentVersion(project);
  const label = version ? ` V${version.version}` : '';
  switch (project.status) {
    case 'sample_preparing':
      return {
        title: `Votre échantillon${label} est en préparation`,
        text: 'Nous le préparons avec vos orientations.',
      };
    case 'shipped':
      return {
        title: `Votre échantillon${label} est expédié`,
        text: 'Testez-le dans votre produit, puis donnez votre avis ci-dessous.',
      };
    case 'testing':
      return {
        title: `Test en cours${label}`,
        text: 'Testez l’échantillon dans votre produit, puis donnez votre avis ci-dessous.',
      };
    case 'validated':
      return {
        title: `Version${label} validée`,
        text: 'Prochaine étape : la commande, avec la quantité minimale et le prix de la fiche.',
      };
    case 'ordered':
      return {
        title: `Version${label} commandée`,
        text: 'Votre commande est enregistrée : suivez-la dans le tableau de bord.',
      };
    case 'expert_requested':
      return {
        title: 'Un expert reprend votre demande',
        text: 'Un expert Givaudan a reçu votre résumé et vous recontacte.',
      };
    default:
      return {
        title: STATUS_LABELS[project.status],
        text: 'Le suivi commence quand l’échantillon est commandé.',
      };
  }
}

// La frise : brief validé → … → commandé
function timeline(status: Status) {
  const reached = TIMELINE.findIndex(
    (step) =>
      step.status ===
      (status === 'expert_requested' ? 'brief_validated' : status),
  );
  return h(
    'ol',
    { class: 'timeline' },
    ...TIMELINE.map((step, index) =>
      h(
        'li',
        {
          class:
            index < reached ? 'is-done' : index === reached ? 'is-current' : '',
          'aria-current': index === reached ? 'step' : null,
        },
        h('span', { class: 'bar', 'aria-hidden': 'true' }),
        h('strong', {}, step.label),
        h(
          'span',
          { class: 'muted small' },
          index < reached || (index === 0 && reached === 0)
            ? 'Terminé'
            : index === reached
              ? 'En cours'
              : step.waiting,
        ),
      ),
    ),
  );
}

// Ce qui est simulé se dit à l'écran, pas seulement dans le README
function simulationNote(status: Status): string | null {
  switch (status) {
    case 'sample_preparing':
    case 'shipped':
    case 'testing':
      return 'Démonstration : la préparation et l’expédition sont simulées, aucun colis ne part.';
    case 'expert_requested':
      return 'Démonstration : la demande est enregistrée, mais aucun expert n’est prévenu.';
    default:
      return null;
  }
}

function renderSuivi() {
  const project = state.project!;
  const proposition = selected();
  const { title, text } = panelCopy(project);
  const note = simulationNote(project.status);
  const awaitingFeedback =
    project.status === 'shipped' || project.status === 'testing';
  const product = proposition?.product;
  const markets = product?.markets ?? [];
  const target = project.qualification?.market;
  const delivery =
    project.estimatedDelivery && project.status === 'sample_preparing'
      ? `Livraison estimée le ${formatDate(project.estimatedDelivery)}`
      : null;

  view('suivi').replaceChildren(
    h(
      'div',
      { class: 'narrow wide-ish' },
      h(
        'div',
        { class: 'subbar' },
        back('← Retour', 'echantillon'),
        back('Tableau de bord', 'tableau'),
      ),
      h(
        'div',
        { class: 'view-head' },
        h('span', { class: 'eyebrow' }, `Projet · ${project.name}`),
        h('h1', {}, title),
        h(
          'p',
          { class: 'lead' },
          [delivery, proposition && productLabel(proposition), text]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      timeline(project.status),
      note ? h('p', { class: 'muted small italic' }, note) : null,
      project.status === 'validated' && product && markets.length > 0
        ? orderForm({
            title: `Commander ${product.name} ${product.reference}`,
            productId: product.id,
            quantityKg: Math.max(product.moqKg ?? 0, 1),
            markets,
            market: target && markets.includes(target) ? target : undefined,
            projectId: project.id,
            onDone: () => {
              // Le projet passe à « Commandé » : on le relit pour la frise
              api<Project>('GET', `/projects/${project.id}`)
                .then((fresh) => {
                  if (state.project?.id === fresh.id) state.project = fresh;
                })
                .catch(() => undefined);
            },
          })
        : null,
      h(
        'div',
        { class: 'choices two' },
        h(
          'div',
          { class: 'card soft' },
          h('strong', {}, 'Une fois l’échantillon reçu'),
          awaitingFeedback
            ? feedbackForm(project)
            : h(
                'p',
                { class: 'muted' },
                'Donnez votre avis ici (« trop sucré », « parfait ») : l’assistant ajuste la proposition ou prépare votre première commande.',
              ),
        ),
        h(
          'div',
          { class: 'card soft' },
          h('strong', {}, 'Une question sur votre demande ?'),
          h(
            'p',
            { class: 'muted' },
            'Votre chef de projet Givaudan suit votre demande et répond sous 48 h ouvrées.',
          ),
        ),
      ),
      versionHistory(project),
    ),
  );
}

const DECISION_LABELS = { validate: 'Validée', modify: 'À modifier' };

// L'historique des versions : ce qui a été demandé, la note et le retour
function versionHistory(project: Project) {
  const versions = project.versions ?? [];
  if (versions.length === 0) return null;
  return h(
    'div',
    { class: 'card versions' },
    h('h2', {}, 'Vos versions d’échantillon'),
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
            ? h('p', { class: 'muted small' }, `Demandé : ${version.request}`)
            : null,
          version.comment
            ? h(
                'p',
                { class: 'muted small' },
                `Votre retour : « ${version.comment} »`,
              )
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
  const fee = next > FREE_VERSIONS ? `${VERSION_FEE_EUR} €` : 'incluse';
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
      renderSuivi();
      if (decision === 'modify') watchShipping();
    });
  return h(
    'form',
    { class: 'feedback', submit: (event: Event) => event.preventDefault() },
    h(
      'fieldset',
      { class: 'question' },
      h('legend', {}, `Votre note sur la V${version.version}`),
      h(
        'div',
        { class: 'chips' },
        ...Array.from({ length: 11 }, (_, score) =>
          h(
            'label',
            { class: 'answer score' },
            h('input', { type: 'radio', name: 'score', value: String(score) }),
            h('span', {}, String(score)),
          ),
        ),
      ),
    ),
    h('label', { class: 'label', for: 'feedback-comment' }, 'Votre retour'),
    h('textarea', {
      id: 'feedback-comment',
      rows: '3',
      maxlength: '1000',
      placeholder:
        'Ce qui vous plaît, ce qu’il faut changer (obligatoire pour une nouvelle version)…',
    }),
    h(
      'div',
      { class: 'row-actions' },
      button(`Demander une V${next} (${fee})`, send('modify'), 'secondary'),
      button(`Valider la V${version.version}`, send('validate'), 'primary'),
    ),
  );
}

// SIMULATION DE DÉMO : le prototype n'a pas de logistique. L'API fait passer
// l'échantillon à « expédié » au bout de quelques secondes (simulateShipping
// dans api/src/projects.ts) ; on relit le projet toutes les 2 s, 30 s au plus,
// pour que la frise avance sous les yeux du client.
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
      if (state.step === 'suivi' || state.step === 'echantillon') {
        RENDER[state.step]();
      }
    }
  }, 2000);
}

// --- Tableau de bord : projets et commandes ---

function renderTableau() {
  const alertList = h('div', { class: 'alert-list', 'aria-live': 'polite' });
  const projectGrid = h('div', { class: 'project-grid' });
  const orderPanel = h('div', { id: 'order-panel' });
  const orderList = h('div', { class: 'order-list' });
  // Tableau de bord, Projets enregistrés ou Commandes (barre latérale, #65)
  const section = state.section;
  const heads: Record<Section, [string, string]> = {
    dashboard: [
      `Bonjour ${state.client?.name ?? ''}`.trim(),
      'Vos projets, vos échantillons et vos commandes, au même endroit.',
    ],
    projects: [
      'Projets enregistrés',
      'Reprenez un brouillon, suivez un échantillon ou relancez une référence.',
    ],
    orders: ['Commandes', 'Vos commandes et réassorts, avec leur livraison.'],
  };
  const [title, lead] = heads[section];

  view('tableau').replaceChildren(
    h(
      'div',
      { class: 'narrow wide-ish' },
      h(
        'div',
        { class: 'view-head split-head' },
        h('div', {}, h('h1', {}, title), h('p', { class: 'lead' }, lead)),
        section === 'orders' ? null : button('+ Nouveau projet', newProject),
      ),
      section === 'dashboard' ? alertList : null,
      section === 'dashboard'
        ? h('h2', { class: 'section-title' }, 'Mes projets')
        : null,
      section === 'orders' ? null : projectGrid,
      section === 'dashboard'
        ? h('h2', { class: 'section-title' }, 'Mes commandes')
        : null,
      section === 'projects' ? null : orderPanel,
      section === 'projects' ? null : orderList,
    ),
  );

  const drawAlerts = () => {
    const alerts = alertsFor(state.projects, state.orders);
    alertList.replaceChildren(
      ...(alerts.length > 0
        ? [
            h('h2', { class: 'section-title' }, 'À suivre'),
            ...alerts.map((alert) => alertRow(alert, orderPanel, drawAll)),
          ]
        : []),
    );
  };
  const drawProjects = () =>
    projectGrid.replaceChildren(
      ...(state.projects.length > 0
        ? state.projects.map(projectCard)
        : [h('p', { class: 'muted' }, 'Aucun projet pour le moment.')]),
    );
  const drawOrders = () =>
    orderList.replaceChildren(
      ...(state.orders.length > 0
        ? state.orders.map((order) => orderRow(order, orderPanel, drawAll))
        : [h('p', { class: 'muted' }, 'Aucune commande pour le moment.')]),
    );
  const drawAll = () => {
    drawAlerts();
    drawProjects();
    drawOrders();
  };
  drawAll();
  // Les listes sont relues à chaque affichage : elles ne contiennent que les
  // données du client de la session, le filtrage est fait par l'API.
  refreshLists(drawAll);
}

// Relit projets et commandes, puis met à jour la barre latérale : compteur
// « à suivre » et conversations
function refreshLists(then: () => void = () => undefined) {
  Promise.all([
    api<ProjectSummary[]>('GET', '/projects'),
    api<Order[]>('GET', '/orders'),
  ])
    .then(([projects, orders]) => {
      state.projects = projects;
      state.orders = orders;
      renderSidebar();
      then();
    })
    .catch(() => undefined);
}

function alertRow(alert: Alert, panel: HTMLElement, redraw: () => void) {
  const action = alert.reorder
    ? button(
        'Préparer le réassort →',
        () => {
          const { order, quantityKg } = alert.reorder!;
          panel.replaceChildren(
            orderForm({
              title: `Réassort : ${order.product.name} ${order.product.reference}`,
              productId: order.product.id,
              quantityKg,
              markets: [order.market],
              onDone: () => refreshLists(redraw),
              onCancel: () => panel.replaceChildren(),
            }),
          );
          panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
        'link-accent',
      )
    : alert.projectId
      ? button(
          'Ouvrir →',
          (event) =>
            run(clicked(event), 'Ouverture…', () =>
              openProject(alert.projectId!),
            ),
          'link-accent',
          { 'aria-label': `Ouvrir : ${alert.title}` },
        )
      : null;
  return h(
    'div',
    { class: `card alert alert-${alert.tone}` },
    h(
      'div',
      {},
      h('strong', {}, alert.title),
      h('p', { class: 'muted small' }, alert.text),
    ),
    action,
  );
}

function projectCard(summary: ProjectSummary) {
  const action =
    summary.status === 'draft'
      ? 'Reprendre'
      : summary.status === 'brief_validated'
        ? 'Choisir la suite'
        : 'Suivre ma demande';
  return h(
    'article',
    {
      class:
        summary.id === state.project?.id
          ? 'card project is-open'
          : 'card project',
    },
    h(
      'span',
      { class: `status status-${summary.status}` },
      STATUS_LABELS[summary.status],
    ),
    h('strong', { class: 'project-name' }, summary.name),
    h(
      'span',
      { class: 'muted small' },
      [
        summary.productName ?? 'Référence à choisir',
        summary.universe && UNIVERSE_LABELS[summary.universe],
        summary.version && `V${summary.version}`,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    h(
      'span',
      { class: 'muted small' },
      `Mis à jour le ${formatDate(summary.updatedAt)}`,
    ),
    button(
      `${action} →`,
      (event) =>
        run(clicked(event), 'Ouverture…', () => openProject(summary.id)),
      'secondary',
      { 'aria-label': `${action} : ${summary.name}` },
    ),
  );
}

function orderRow(order: Order, panel: HTMLElement, redraw: () => void) {
  return h(
    'div',
    { class: 'card order' },
    h(
      'div',
      {},
      h(
        'strong',
        {},
        `${order.product.name} ${order.product.reference} · ${formatKg(order.quantityKg)}`,
      ),
      h(
        'p',
        { class: 'muted small' },
        `${order.id} · ${formatEuros(order.amountEur)} hors transport · commandée le ${formatDate(order.orderedAt)}`,
      ),
    ),
    h(
      'span',
      { class: 'muted small' },
      ORDER_STATUS_LABELS[order.status],
      order.estimatedDelivery && order.status !== 'delivered'
        ? isLate(order)
          ? ` · en retard (prévue le ${formatDate(order.estimatedDelivery)})`
          : ` · livraison estimée le ${formatDate(order.estimatedDelivery)}`
        : '',
    ),
    order.reorderable
      ? button(
          'Commander à nouveau →',
          () => {
            // Réassort : même référence, même quantité, même pays
            panel.replaceChildren(
              orderForm({
                title: `Réassort : ${order.product.name} ${order.product.reference}`,
                productId: order.product.id,
                quantityKg: order.quantityKg,
                markets: [order.market],
                onDone: () => refreshLists(redraw),
                onCancel: () => panel.replaceChildren(),
              }),
            );
            panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
          },
          'link-accent',
          { 'aria-label': `Commander à nouveau ${order.product.name}` },
        )
      : null,
  );
}

// Le formulaire de commande (ADR 0017) : quantité et pays, devis recalculé
// par l'API à chaque changement, puis confirmation. Le navigateur n'envoie
// aucun prix.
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
            { class: 'muted small' },
            `${formatKg(quote.quantityKg)} × ${formatEuros(quote.unitPriceEurKg)}/kg`,
            quote.discountPct > 0
              ? ` · remise volume de ${quote.discountPct} %`
              : ' · remise de 5 % dès 500 kg, 10 % dès 1 000 kg',
            ` · minimum ${formatKg(quote.moqKg)}`,
          ),
          h(
            'p',
            { class: 'muted small' },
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
      class: 'card order-form',
      submit: (event: Event) => event.preventDefault(),
    },
    h('h2', {}, options.title),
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
      { class: 'muted small italic' },
      'Démonstration : la commande est enregistrée sans paiement ni ERP ; l’adresse de livraison est confirmée par le service client sous 48 h ouvrées.',
    ),
    h(
      'div',
      { class: 'row-actions' },
      options.onCancel
        ? button('Annuler', options.onCancel, 'secondary')
        : null,
      confirm,
    ),
  );
  confirm.addEventListener('click', (event) =>
    run(clicked(event), 'Commande…', async () => {
      const order = await api<Order>('POST', '/orders', request());
      form.replaceChildren(
        h('h2', {}, `Commande ${order.id} confirmée`),
        h(
          'p',
          {},
          `${order.product.name} ${order.product.reference} · ${formatKg(order.quantityKg)} · ${formatEuros(order.amountEur)} hors transport`,
        ),
        h(
          'p',
          { class: 'muted small' },
          `Livraison estimée le ${formatDate(order.estimatedDelivery)}. Suivez-la dans « Mes commandes ».`,
        ),
      );
      options.onDone(order);
    }),
  );
  refresh();
  return form;
}

// --- Démarrage : session déjà ouverte ? ---

enter()
  .then(async () => {
    const { id, step, universe: chosen } = recall();
    state.universe = chosen ?? null;
    if (id) {
      state.project = await api<Project>('GET', `/projects/${id}`).catch(
        () => null,
      );
      if (state.project) state.universe = state.project.universe;
    }
    show(step ?? 'univers');
  })
  .catch(() => showLogin());
