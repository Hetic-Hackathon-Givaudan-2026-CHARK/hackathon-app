// Parcours du prototype haute fidélité « The flavour that takes shape »
// (ADR 0018) : un écran de connexion, 6 étapes (univers, idée, propositions,
// affinage, échantillon, suivi) et le tableau de bord. Pas de framework :
// l'état tient dans `state`, et chaque vue a une fonction qui la redessine.
import './style.css';
import {
  type Alert,
  alertsFor,
  alertTag,
  isLate,
  pendingCount,
} from './alerts';
import { emblem, fillBrandSlots, logotype } from './brand';
import { icon, type IconName } from './icons';
import {
  dosageStart,
  percent,
  perUnit,
  type SensoryPanel,
  sensoryPanel,
} from './radar';
import {
  api,
  ApiError,
  type CatalogueItem,
  type Client,
  type Compatibility,
  type ConversationNext,
  type ConversationNode,
  type ConversationQuestion,
  type ConversationStep,
  type DataOrigin,
  type Order,
  type Project,
  type ProjectSummary,
  type Proposition,
  type Qualification,
  type Quote,
  type SensoryNote,
  type Status,
  type Universe,
} from './api';
import { type Lang, lang, LANGUAGES, setLang, t } from './i18n';
import {
  adjustmentsOf,
  type AllAdjustments,
  DEFAULT_ADJUSTMENTS,
  divisionOf,
  examples,
  formatDate,
  formatDateTime,
  formatEuros,
  formatKg,
  FREE_VERSIONS,
  intensityLabels,
  levelIndex,
  noteScales,
  orderStatusLabel,
  productStatusTag,
  productTypes,
  profileLabel,
  qualificationLabel,
  type Question,
  questionsFor,
  sceneNotes,
  type Setting,
  settingsFor,
  STATUS_LABELS,
  statusLabel,
  synthesisLines,
  timelineSteps,
  universeCards,
  universeLabel,
  understand,
  unmetText,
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

// Les messages de l'assistant sont des fonctions : ils se recalculent à
// chaque affichage, dans la langue choisie (ADR 0025). Ceux du client restent
// tels qu'il les a tapés.
// Une question du pack Data porte son « pourquoi » (ADR 0030)
type Message = {
  from: 'ai' | 'user';
  text: string | (() => string);
  why?: () => string;
  // D'où vient la recherche que ce message présente, et s'il reste à
  // l'afficher en fondu
  source?: DataOrigin;
  fresh?: boolean;
};

// Le petit assistant de l'écran des propositions. `source` : la recherche qui
// a classé les références qu'il présente d'abord
type Side = {
  open: boolean;
  log: Message[];
  text: string;
  source?: DataOrigin;
  fresh?: boolean;
};

const say = (message: Message) =>
  typeof message.text === 'function' ? message.text() : message.text;

// En allemand, les noms gardent leur majuscule au milieu d'une phrase
const lower = (text: string) => (lang() === 'de' ? text : text.toLowerCase());

// La conversation de l'étape « Votre idée » : le brief, le produit fini, les
// questions du pack Data (ADR 0030), puis le premier marché, le volume et le
// lancement (ADR 0016), dans cet ordre
const QUALIFICATION_ORDER: (keyof Qualification)[] = [
  'market',
  'volume',
  'launch',
];
// Étapes : 0 le brief, 1 le produit fini, 2 les questions du pack, 3 à 5 le
// marché, le volume et le lancement, 6 terminé
const PACK_STAGE = 2;
const LAST_STAGE = PACK_STAGE + QUALIFICATION_ORDER.length;

type Chat = {
  messages: Message[];
  stage: number;
  brief: string;
  // Le produit fini : une famille (« Boisson protéinée »), « Autre », ou un
  // produit précis du pack (`autre:chips`, ADR 0034) avec son libellé dans
  // chaque langue
  productType: string;
  productLabel: Record<Lang, string> | null;
  answers: Qualification;
  // ADR 0030 : l'étape du pack en cours (question ou issue), dans les trois
  // langues, et les réponses déjà données, par clé de question
  pack: Record<Lang, ConversationNode> | null;
  packAnswers: Record<string, string>;
  packDone: boolean;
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
  productLabel: null,
  answers: {},
  pack: null,
  packAnswers: {},
  packDone: false,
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
  side: { open: true, log: [], text: '' } as Side,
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
      showLogin(t('Votre session a expiré. Reconnectez-vous.'));
    } else {
      notify(
        error instanceof ApiError
          ? error.message
          : t("L'application ne répond pas. Réessayez dans un instant."),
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

// Retour en icône (maquette V2, #76 et #78) : une flèche, nommée pour les
// lecteurs d'écran
const backIcon = (step: Step) =>
  h(
    'button',
    {
      type: 'button',
      class: 'icon-back',
      'aria-label': t('Retour'),
      click: () => show(step),
    },
    icon('arrowLeft', 20),
  );

// Une icône ⓘ qui explique une règle (#77) : au survol, au focus clavier, et
// au toucher ; un deuxième toucher, ou un toucher ailleurs, la referme. Échap
// la masque aussi quand le survol ou le focus l'affiche (WCAG 1.4.13), jusqu'au
// survol ou au focus suivant.
let infoTips = 0;
function infoTip(label: string, text: string) {
  const id = `info-tip-${++infoTips}`;
  const toggle = h(
    'button',
    {
      type: 'button',
      class: 'info-tip',
      'aria-label': label,
      'aria-describedby': id,
      'aria-expanded': 'false',
      click: () => {
        wrap.classList.remove('is-dismissed');
        setOpen(toggle.getAttribute('aria-expanded') !== 'true');
      },
      focus: () => wrap.classList.remove('is-dismissed'),
      keydown: onEscape,
    },
    icon('info', 16),
  );
  function outside(event: Event) {
    if (!toggle.contains(event.target as Node)) setOpen(false);
  }
  function setOpen(open: boolean) {
    toggle.setAttribute('aria-expanded', String(open));
    if (open) document.addEventListener('pointerdown', outside, true);
    else document.removeEventListener('pointerdown', outside, true);
  }
  // Le focus peut être ailleurs pendant le survol : Échap s'écoute alors sur
  // toute la page, le temps du survol
  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    setOpen(false);
    wrap.classList.add('is-dismissed');
  }
  const wrap = h(
    'span',
    {
      class: 'info-wrap',
      mouseenter: () => {
        wrap.classList.remove('is-dismissed');
        document.addEventListener('keydown', onEscape);
      },
      mouseleave: () => document.removeEventListener('keydown', onEscape),
    },
    toggle,
    h('span', { id, role: 'tooltip', class: 'info-bubble' }, text),
  );
  return wrap;
}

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
      'aria-label': t('Envoyer'),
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
// Réglages modifiables en brouillon, brief validé, et tant qu'aucun expert
// n'a repris la demande (#78)
const adjustable = () =>
  state.project?.status === 'draft' ||
  state.project?.status === 'brief_validated' ||
  state.project?.status === 'expert_requested';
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
  else if (status === 'brief_validated') show('echantillon');
  // #78 : une demande à un expert s'ouvre sur son suivi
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

// L'écran de connexion et le nom des étapes, dans la langue choisie
function renderLogin() {
  const login = (account: string) =>
    run(null, '', async () => {
      await api('POST', '/session', { account });
      // #102 : le client arrive sur son compte avec la barre repliée en rail
      // d'icônes, pour choisir son univers sur tout l'écran. S'il la déplie,
      // son choix tient jusqu'à la prochaine connexion, rechargement compris
      // (ADR 0025).
      state.menu.rail = true;
      store(SIDEBAR_KEY, 'rail');
      await enter();
      state.project = null;
      state.universe = null;
      state.chat = newChat();
      show('univers');
    });
  const accounts: [string, string, string][] = [
    [
      'lea',
      t('Continuer en tant que Léa'),
      t('NutriPeak Foods · boissons protéinées'),
    ],
    ['marc', t('Continuer en tant que Marc'), t('Maison Éclat · cosmétiques')],
  ];
  $('#login').replaceChildren(
    emblem('big'),
    h('h1', {}, t("Bienvenue sur l'assistant Givaudan")),
    h(
      'p',
      { class: 'lead' },
      t(
        "Décrivez votre idée avec vos mots : l'assistant vous pose quelques questions, vous propose trois références expliquées simplement, puis vous accompagne jusqu'à l'échantillon et la commande.",
      ),
    ),
    h(
      'div',
      { class: 'accounts' },
      ...accounts.map(([account, title, detail]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'account',
            'data-account': account,
            click: () => login(account),
          },
          h('strong', {}, title),
          h('span', {}, detail),
        ),
      ),
    ),
    h(
      'p',
      { class: 'hint' },
      t(
        'Comptes de démonstration, sans mot de passe. Chaque compte ne voit que ses propres projets et commandes.',
      ),
    ),
    h(
      'p',
      { class: 'hint' },
      t('Équipe Givaudan :'),
      ' ',
      h(
        'a',
        { href: '/intelligence' },
        t('tableau de bord CHARK Intelligence'),
      ),
    ),
  );
}

const STEP_LABELS = (): Record<Exclude<Step, 'tableau'>, string> => ({
  univers: t('Univers'),
  idee: t('Votre idée'),
  propositions: t('Propositions'),
  affinage: t('Affinage'),
  echantillon: t('Échantillon'),
  suivi: t('Suivi'),
});

function renderStepNames() {
  const labels = STEP_LABELS();
  $('#progress').setAttribute('aria-label', t('Étapes du parcours'));
  for (const item of progressButtons) {
    item.querySelector('.label')!.textContent =
      labels[item.dataset.step as Exclude<Step, 'tableau'>];
  }
}

// Changer de langue redessine l'étape en cours sans la quitter ; le projet
// ouvert est relu pour les textes de l'API (ADR 0025)
function changeLang(next: Lang) {
  setLang(next);
  renderLogin();
  renderStepNames();
  renderSidebar();
  $<HTMLSelectElement>('#sidebar [data-key="lang"]')?.focus();
  if (!state.client) return;
  const project = state.project;
  if (project) {
    run(null, '', async () => {
      state.project = await api<Project>('GET', `/projects/${project.id}`);
      RENDER[state.step]();
    });
  } else {
    RENDER[state.step]();
  }
  refreshLists();
}

renderLogin();
renderStepNames();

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
      t(
        'Validez d’abord votre brief : l’expert reçoit alors votre demande complète, sans rien réexpliquer.',
      ),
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
          'data-tip': rail ? t('Déplier le menu') : t('Tableau de bord'),
          'aria-label': rail
            ? t('Givaudan : déplier le menu')
            : t('Givaudan : tableau de bord'),
          click: () =>
            rail && !tablet.matches ? toggleRail() : goSection('dashboard'),
        },
        // #99 : l'emblème « G », puis le logotype ; en rail, l'emblème seul
        emblem(),
        logotype('sb-label'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'sb-icon sb-collapse',
          'data-key': 'collapse',
          'aria-label': t('Replier le menu'),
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
          'aria-label': t('Fermer le menu'),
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
        'data-tip': t('Nouveau projet'),
        click: newProject,
      },
      icon('plus'),
      h('span', { class: 'sb-label' }, t('Nouveau projet')),
    ),
    h(
      'div',
      { class: 'sb-scroll' },
      h(
        'nav',
        { class: 'sb-nav', 'aria-label': t('Sections') },
        entry(
          'dashboard',
          'dashboard',
          t('Tableau de bord'),
          () => goSection('dashboard'),
          {},
          pending > 0
            ? h(
                'span',
                {
                  class: 'badge',
                  'aria-label': t('{count} à suivre', { count: pending }),
                },
                String(pending),
              )
            : null,
        ),
        entry('projects', 'bookmark', t('Projets enregistrés'), () =>
          goSection('projects'),
        ),
        entry('orders', 'cart', t('Commandes'), () => goSection('orders')),
        entry('expert', 'headphones', t('Parler à un expert'), talkToExpert),
      ),
      // #70 : un projet est une conversation, nommée par son nom court
      state.projects.length > 0
        ? h(
            'div',
            { class: 'sb-convs' },
            h(
              'p',
              { class: 'sb-caption', id: 'sb-convs-title' },
              t('Conversations'),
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
        ? entry('theme', 'sun', t('Mode clair'), toggleTheme)
        : entry('theme', 'moon', t('Mode sombre'), toggleTheme),
      entry(
        'settings',
        'settings',
        t('Réglages'),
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
            // #64 : chaque langue se présente dans sa propre langue
            h(
              'label',
              { class: 'sb-lang' },
              h('span', {}, t('Langue')),
              h(
                'select',
                {
                  'data-key': 'lang',
                  change: (event: Event) =>
                    changeLang(
                      (event.target as HTMLSelectElement).value as Lang,
                    ),
                },
                ...LANGUAGES.map(({ code, name }) =>
                  h(
                    'option',
                    { value: code, lang: code, selected: code === lang() },
                    name,
                  ),
                ),
              ),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'sb-item',
                'data-key': 'logout',
                click: logout,
              },
              t('Changer de compte'),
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

fillBrandSlots();
$('#menu-open').append(icon('menu'));
$('#menu-open').addEventListener('click', openDrawer);
$('#sidebar-backdrop').addEventListener('click', closeDrawer);
// #113 : les valeurs du séparateur suivent la largeur de la fenêtre
window.addEventListener('resize', () => {
  if (state.step === 'affinage') syncSplitter();
});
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
      h('h1', {}, t('Que souhaitez-vous créer ?')),
      h(
        'p',
        { class: 'lead' },
        t(
          'Choisissez l’univers de votre produit pour que nous vous guidions au mieux.',
        ),
      ),
    ),
    h(
      'div',
      { class: 'universes' },
      ...universeCards().map((card) =>
        h(
          'button',
          {
            type: 'button',
            class: 'universe',
            'aria-label': t('{division} : {text}', {
              division: card.division,
              text: card.text,
            }),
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
            h('span', { class: 'universe-cta' }, t('Commencer')),
          ),
        ),
      ),
    ),
  );
}

// --- 2. Votre idée : l'assistant en conversation ---

type ChatQuestion = {
  text: string;
  // Une réponse du pack dit combien de références elle laisse (ADR 0030)
  options: { value: string; label: string; count?: number; expert?: boolean }[];
  free: boolean;
};

// La question posée à chaque étape de la conversation
function chatQuestion(stage: number): ChatQuestion | null {
  const u = universe();
  if (stage === 1) {
    return {
      text:
        u === 'flavor'
          ? t('Dans quel produit utiliserez-vous cet arôme ?')
          : t('Dans quel produit utiliserez-vous ce parfum ?'),
      // La valeur reste en français : l'API la compare au catalogue
      options: productTypes(u),
      free: true,
    };
  }
  // ADR 0030 : la question du pack en cours, dans la langue du client
  if (stage === PACK_STAGE) {
    const node = state.chat.pack?.[lang()];
    if (node?.type !== 'question') return null;
    return { text: node.question, options: node.options, free: false };
  }
  const key = QUALIFICATION_ORDER[stage - PACK_STAGE - 1];
  const question = questionsFor(u).find((item) => item.key === key);
  if (!question) return null;
  return {
    text: `${question.title} ${question.help}`,
    options: question.options,
    free: false,
  };
}

// La conversation d'un projet rouvert depuis la barre latérale (#70),
// retracée à partir de ce qui est enregistré : le brief, le produit fini, les
// questions du pack et leur issue (rejouées par l'API), puis le marché, le
// volume et le lancement, dans le même ordre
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
  // ADR 0033 : les réponses que le brief donnait déjà sont redites en une
  // phrase, juste avant la question suivante
  let read: ConversationStep[] = [];
  const noted = () => {
    if (read.length === 0) return;
    const answers = read.map(({ answer }) => answer);
    messages.push({ from: 'ai', text: () => briefNoted(answers) });
    read = [];
  };
  for (const step of project.conversation?.steps ?? []) {
    if (step.fromBrief) {
      read.push(step);
      continue;
    }
    noted();
    messages.push(
      { from: 'ai', text: step.question, why: () => step.why },
      { from: 'user', text: step.answer },
    );
  }
  noted();
  const outcome = project.conversation?.outcome;
  if (outcome) messages.push({ from: 'ai', text: outcomeText(outcome) });
  QUALIFICATION_ORDER.forEach((key, index) => {
    const value = project.qualification?.[key];
    exchange(
      index + PACK_STAGE + 1,
      qualificationLabel(project.universe, key, value) ?? value,
    );
  });
  return messages;
}

// Une étape est sautée quand la phrase du client y a déjà répondu
function answered(chat: Chat, stage: number): boolean {
  if (stage === 1) return chat.productType !== '';
  if (stage === PACK_STAGE) return chat.packDone;
  return (
    chat.answers[QUALIFICATION_ORDER[stage - PACK_STAGE - 1]] !== undefined
  );
}

// L'issue des questions du pack, dite au client (ADR 0030) : le résultat et
// son complément, ou l'orientation expert et ses alternatives
function outcomeText(node: ConversationNode): string {
  if (node.type === 'result') {
    return [
      node.summary,
      node.complement &&
        t('En complément : {name}. {text}', {
          name: node.complement.name,
          text: node.complement.explanation,
        }),
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (node.type === 'expert') {
    return [
      node.summary,
      node.message,
      ...node.alternatives.map(({ text }) => text),
    ].join(' ');
  }
  return '';
}

// ADR 0030 : l'étape suivante des questions du pack, demandée à l'API. Sans
// conversation pour ce produit, ou sans réponse de l'API, la conversation
// passe au marché, au volume et au lancement.
async function askPack(greeting: () => string = () => '') {
  const chat = state.chat;
  let next: ConversationNext;
  try {
    // ADR 0033 : le brief part avec la demande ; ce qu'il dit déjà n'est
    // pas redemandé
    next = await api<ConversationNext>('POST', '/conversation', {
      universe: universe(),
      application: chat.productType,
      answers: chat.packAnswers,
      brief: chat.brief,
    });
  } catch {
    next = { node: null, fromBrief: [] };
  }
  // Le client a recommencé une conversation entre-temps
  if (state.chat !== chat) return;
  const { node } = next;
  // Les réponses lues dans le brief s'ajoutent à celles du client, sans les
  // écraser, et lui sont redites
  const read = next.fromBrief.filter(
    ({ key }) => chat.packAnswers[key] === undefined,
  );
  for (const { key, value } of read) {
    chat.packAnswers = { ...chat.packAnswers, [key]: value };
  }
  const prefix = () => {
    const noted = briefNoted(read.map(({ answer }) => answer[lang()]));
    return `${greeting()}${noted ? `${noted} ` : ''}`;
  };
  chat.pack = node;
  if (node?.fr.type === 'question') {
    const asked = node;
    const current = () => asked[lang()] as ConversationQuestion;
    chat.messages.push({
      from: 'ai',
      text: () => `${prefix()}${current().question}`,
      why: () => current().why,
    });
  } else {
    chat.packDone = true;
    if (node) {
      const reached = node;
      chat.messages.push({
        from: 'ai',
        text: () => `${prefix()}${outcomeText(reached[lang()])}`,
      });
      advance();
    } else {
      // Pas de questions du pack : le salut passe à la question suivante
      advance([], prefix);
    }
  }
  renderIdee();
}

// ADR 0033 : les réponses aux questions du pack que le brief donnait déjà,
// redites en une phrase
function briefNoted(answers: string[]): string {
  if (answers.length === 0) return '';
  const shown = answers.map((answer) =>
    lang() === 'de' ? answer : answer.charAt(0).toLowerCase() + answer.slice(1),
  );
  return answers.length === 1
    ? t('Votre brief répond déjà à une question : {answer}.', {
        answer: shown[0],
      })
    : t('Votre brief répond déjà à {count} questions : {list}.', {
        count: answers.length,
        list: shown.join(lang() === 'fr' ? ' ; ' : '; '),
      });
}

// Le nombre de références qu'une réponse du pack laisse (ADR 0030)
function countLabel(option: { count?: number; expert?: boolean }): string {
  if (option.expert || option.count === 0) {
    return t('Aucune référence : un expert prend le relais');
  }
  return option.count === 1
    ? t('1 référence')
    : t('{count} références', { count: option.count ?? 0 });
}

// Retient ce qu'une phrase libre dit déjà (sans écraser une réponse donnée)
// et renvoie ce qui vient d'être compris, pour le redire au client
function absorb(chat: Chat, text: string): (() => string)[] {
  const u = universe();
  const found = understand(u, text);
  const noted: (() => string)[] = [];
  const productType = found.productType;
  if (!chat.productType && productType) {
    chat.productType = productType;
    noted.push(() => lower(t(productType)));
  }
  for (const key of QUALIFICATION_ORDER) {
    const value = found.answers[key];
    if (value === undefined || chat.answers[key] !== undefined) continue;
    chat.answers = { ...chat.answers, [key]: value };
    if (!qualificationLabel(u, key, value)) continue;
    // Un pays garde sa majuscule
    noted.push(() => {
      const label = qualificationLabel(u, key, value) ?? '';
      return key === 'market' ? label : lower(label);
    });
  }
  return noted;
}

// Passe à la première question sans réponse, en redisant d'abord ce qui a
// été compris de la dernière phrase
function advance(
  noted: (() => string)[] = [],
  // Le salut d'une étape sautée (questions du pack), repris ici
  carried: () => string = () => '',
) {
  const chat = state.chat;
  const flavor = universe() === 'flavor';
  // Première réponse de l'assistant : il salue l'idée
  const first = chat.stage === 0;
  const greeting = () =>
    `${carried()}${first ? `${flavor ? t('Bonne idée !') : t('Très bien.')} ` : ''}`;
  let next = chat.stage + 1;
  while (next <= LAST_STAGE && answered(chat, next)) next += 1;
  chat.stage = next;
  const heard = () =>
    noted.length > 0
      ? `${t('J’ai bien noté : {list}.', {
          list: noted.map((item) => item()).join(', '),
        })} `
      : '';
  if (next > LAST_STAGE) {
    chat.messages.push({
      from: 'ai',
      text: () =>
        `${greeting()}${heard()}${t('Parfait, j’ai tout ce qu’il me faut. Je cherche les références les plus proches de votre idée. Vous pourrez corriger vos réponses sur le marché, le volume et le lancement à l’étape Affinage.')}`,
    });
    return;
  }
  // ADR 0030 : les questions du pack viennent de l'API
  if (next === PACK_STAGE) {
    void askPack(() => `${greeting()}${heard()}`);
    return;
  }
  if (!chatQuestion(next)) return;
  let intro = () => '';
  if (next > PACK_STAGE && !chat.introduced) {
    chat.introduced = true;
    const left = QUALIFICATION_ORDER.filter(
      (key) => chat.answers[key] === undefined,
    ).length;
    intro = () =>
      left > 1
        ? `${t('Encore {count} questions courtes pour préparer le bon échantillon.', { count: left })} `
        : `${t('Une dernière question pour préparer le bon échantillon.')} `;
  }
  chat.messages.push({
    from: 'ai',
    text: () =>
      `${greeting()}${heard()}${intro()}${chatQuestion(next)?.text ?? ''}`,
  });
}

function chatAnswer(value: string, label: string) {
  const chat = state.chat;
  // ADR 0030 : une réponse aux questions du pack, puis l'étape suivante. La
  // question répondue reste celle du message, même si la suivante arrive.
  if (chat.stage === PACK_STAGE) {
    const asked = chat.pack;
    const question = asked?.fr;
    if (!asked || question?.type !== 'question') return;
    const shown = () => {
      const node = asked[lang()];
      return node.type === 'question'
        ? node.options.find((option) => option.value === value)?.label
        : undefined;
    };
    chat.messages.push({ from: 'user', text: () => shown() ?? label });
    if (question.key === 'application') {
      // ADR 0034 : le produit précis (« chips ») remplace « Autre », et sa
      // conversation commence
      chat.productType = value;
      chat.productLabel = Object.fromEntries(
        LANGUAGES.map(({ code }) => {
          const node = asked[code];
          const option =
            node.type === 'question'
              ? node.options.find((item) => item.value === value)
              : undefined;
          return [code, option?.label ?? label];
        }),
      ) as Record<Lang, string>;
    } else {
      chat.packAnswers = { ...chat.packAnswers, [question.key]: value };
    }
    chat.pack = null;
    renderIdee();
    void askPack();
    return;
  }
  // Une réponse proposée suit la langue ; une réponse tapée reste telle quelle
  const stage = chat.stage;
  const proposed = () =>
    chatQuestion(stage)?.options.find((option) => option.value === value)
      ?.label;
  chat.messages.push({
    from: 'user',
    text: proposed() ? () => proposed() ?? label : label,
  });
  let noted: (() => string)[] = [];
  if (chat.stage === 1) {
    chat.productType = value;
    // Une réponse libre peut contenir d'autres réponses (« un skyr, en
    // Belgique »)
    noted = absorb(chat, label);
  } else {
    const key = QUALIFICATION_ORDER[chat.stage - PACK_STAGE - 1];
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
      notify(t('Décrivez votre idée en une phrase (10 caractères au moins).'));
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
        text: () =>
          t(
            'Choisissez l’une des réponses proposées : elles m’aident à préparer le bon échantillon.',
          ),
      },
    );
    renderIdee();
  }
}

// Le produit fini dans la langue du client : un produit précis du pack
// garde le libellé de sa question (ADR 0034)
function productName(chat: Chat): string {
  if (!chat.productType.startsWith('autre:')) return t(chat.productType);
  return chat.productLabel?.[lang()] ?? chat.productType.slice('autre:'.length);
}

// Le brief envoyé au classement : la phrase du client et son produit, dans
// la langue du client (ADR 0025)
function composedBrief(chat: Chat): string {
  // Le produit n'est ajouté que si la phrase ne le dit pas déjà
  const type = chat.productType;
  const shown = lower(productName(chat));
  const said = chat.brief.toLowerCase();
  const product =
    type &&
    type.toLowerCase() !== 'autre' &&
    !said.includes(shown.toLowerCase()) &&
    !said.includes(type.toLowerCase())
      ? ` ${t('Produit : {type}.', { type: shown })}`
      : '';
  return `${chat.brief}${product}`;
}

function finishChat(event: Event) {
  const chat = state.chat;
  run(clicked(event), t('Analyse de votre besoin…'), async () => {
    // Le produit de la conversation sert au critère « application » (ADR 0020)
    // ADR 0034 : un produit précis du pack s'enregistre sans son préfixe
    // (« chips ») : c'est le mot des applications du catalogue
    const application =
      chat.productType && chat.productType !== 'Autre'
        ? chat.productType.replace(/^autre:/, '')
        : undefined;
    // Les réponses partent avec le brief : la compatibilité, le radar et le
    // résultat du pack (ADR 0030) les connaissent dès la création
    const body = {
      brief: composedBrief(chat),
      universe: universe(),
      ...(application && { application }),
      qualification: { ...chat.answers, ...chat.packAnswers },
    };
    const project = chat.projectId
      ? await api<Project>(
          'POST',
          `/projects/${chat.projectId}/propositions`,
          body,
        )
      : await api<Project>('POST', '/projects', body);
    state.project = project;
    state.viewedId = null;
    state.side = {
      open: true,
      log: [],
      text: '',
      source: project.dataSearch,
      fresh: true,
    };
    state.saveMode = 'idle';
    show('propositions');
    if (project.dataSearch) announce(SOURCE_LABELS[project.dataSearch]());
  });
}

function bubble(message: Message) {
  return message.from === 'user'
    ? h('div', { class: 'bubble user' }, say(message))
    : h(
        'div',
        { class: 'bubble-row' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, t('IA')),
        h(
          'div',
          { class: 'bubble ai' },
          say(message),
          // ADR 0030 : le « pourquoi » d'une question du pack, replié
          message.why
            ? h(
                'details',
                { class: 'why' },
                h('summary', {}, t('Pourquoi cette question ?')),
                h('p', {}, message.why()),
              )
            : null,
        ),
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
        ? examples(u)[0].brief
        : done
          ? t('C’est prêt : voyez vos propositions ci-dessus')
          : question?.free
            ? t('Votre réponse…')
            : t('Choisissez une réponse ci-dessus, ou tapez-la'),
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

  // #94 : trois points de départ, un seul choisi à la fois ; chacun montre
  // ses suggestions entre les entrées et le champ
  const starters: [Starter, string][] = [
    ['product', t('Partir d’un produit existant')],
    ['notes', t('Laisser l’assistant trouver les notes')],
    ['references', t('Repartir d’une de vos références')],
  ];
  const suggestions = h('div', { class: 'starter-suggestions' });
  const drawSuggestions = () => {
    if (starterChoice === 'notes') {
      // Une suggestion remplit le champ, sans l'envoyer
      suggestions.replaceChildren(
        h(
          'div',
          { class: 'inspiration' },
          h('p', {}, t('Besoin d’inspiration ?')),
          h(
            'div',
            { class: 'chips' },
            ...examples(u).map((example) =>
              button(example.label, () => startWith(example.brief), 'chip', {
                title: example.brief,
              }),
            ),
          ),
        ),
      );
    } else if (starterChoice === 'references') {
      // Une référence du client lance la conversation
      suggestions.replaceChildren(
        known.length > 0
          ? h(
              'div',
              { class: 'inspiration' },
              h(
                'div',
                { class: 'chips' },
                ...known.map((name) =>
                  button(name, () => startFrom(name), 'chip'),
                ),
              ),
            )
          : h(
              'p',
              { class: 'muted small center' },
              t('Vous n’avez pas encore de référence'),
            ),
      );
    } else {
      suggestions.replaceChildren(
        h(
          'div',
          { class: 'inspiration' },
          button(
            t('Ouvrir le catalogue'),
            (event) => openCatalogue(clicked(event)),
            'link-accent',
          ),
        ),
      );
    }
  };
  const startersBox = h(
    'div',
    { class: 'starters' },
    ...starters.map(([key, label]) =>
      h(
        'button',
        {
          type: 'button',
          class: starterChoice === key ? 'starter is-selected' : 'starter',
          'aria-pressed': String(starterChoice === key),
          'data-starter': key,
          // Sans tout redessiner : l'entrée garde le focus, qui y revient à
          // la fermeture du catalogue
          click: (event: Event) => {
            starterChoice = key;
            for (const item of startersBox.querySelectorAll<HTMLElement>(
              '.starter',
            )) {
              const on = item.dataset.starter === key;
              item.classList.toggle('is-selected', on);
              item.setAttribute('aria-pressed', String(on));
            }
            drawSuggestions();
            if (key === 'product') openCatalogue(clicked(event));
          },
        },
        label,
      ),
    ),
  );
  drawSuggestions();

  view('idee').replaceChildren(
    h(
      'div',
      { class: 'narrow' },
      h(
        'div',
        { class: 'subbar' },
        backIcon('univers'),
        h(
          'span',
          { class: 'subbar-right' },
          chat.messages.length > 0
            ? button(
                t('Nouvelle conversation'),
                () => {
                  state.chat = newChat(isDraft() ? state.project!.id : null);
                  renderIdee();
                },
                'pill',
              )
            : null,
        ),
      ),
      // #76 : l'univers choisi, en badge centré (nom de la division Givaudan)
      h(
        'p',
        { class: 'universe-badge-row' },
        h('span', { class: 'universe-badge' }, divisionOf(u)),
      ),
      empty
        ? h(
            'div',
            { class: 'chat-welcome' },
            h(
              'div',
              { class: 'welcome-head' },
              h(
                'h1',
                {},
                t('Bonjour, {name}', { name: state.client?.name ?? '' }),
              ),
              h('p', { class: 'lead' }, t('Comment puis-je vous aider ?')),
            ),
            startersBox,
            suggestions,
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
                ? t(
                    'Votre brouillon est ouvert. Retrouvez ses propositions, ou démarrez une nouvelle conversation pour les relancer.',
                  )
                : t('Ce projet est déjà lancé : retrouvez-le dans le suivi.'),
            }),
            h(
              'div',
              { class: 'chat-options' },
              isDraft()
                ? button(
                    t('Nouvelle conversation'),
                    () => {
                      state.chat = newChat(state.project!.id);
                      renderIdee();
                    },
                    'option',
                  )
                : null,
              button(
                isDraft()
                  ? t('Voir les propositions →')
                  : t('Voir ma demande →'),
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
                    h(
                      'button',
                      {
                        type: 'button',
                        class: 'option',
                        click: () => chatAnswer(option.value, option.label),
                      },
                      option.label,
                      option.count !== undefined
                        ? h(
                            'span',
                            { class: 'option-count' },
                            countLabel(option),
                          )
                        : null,
                    ),
                  ),
                )
              : null,
            done
              ? h(
                  'div',
                  { class: 'chat-options' },
                  button(t('Voir mes propositions →'), finishChat),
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
            'aria-label': t('Ajouter un brief PDF (bientôt disponible)'),
            'data-tip': t('Ajouter un brief PDF'),
            click: (event: Event) => showTip(clicked(event)),
          },
          icon('plus', 24),
        ),
        h(
          'label',
          { class: 'composer-field' },
          h('span', { class: 'visually-hidden' }, t('Décrivez votre idée')),
          input,
        ),
        sendButton(() => chatSend(input.value), {
          disabled: done || resumed,
        }),
      ),
    ),
  );
}

// --- #94 : les points de départ de l'accueil et le catalogue ---

type Starter = 'product' | 'notes' | 'references';
// L'entrée choisie ; « Laisser l'assistant trouver les notes » par défaut
let starterChoice: Starter = 'notes';

// Partir d'une référence (catalogue ou historique du client) : la
// conversation commence aussitôt
function startFrom(name: string) {
  chatSend(t('Je cherche quelque chose de proche de {name}.', { name }));
}

// La fenêtre « Catalogue Givaudan » : les références de l'univers choisi.
// Fenêtre native (dialog) : le focus y reste, Échap la ferme, et le focus
// revient sur l'entrée qui l'a ouverte.
function openCatalogue(trigger: HTMLElement) {
  const u = universe();
  const body = h('div', { class: 'modal-body' });
  const dialog = h(
    'dialog',
    { class: 'modal', 'aria-labelledby': 'catalogue-title' },
    h(
      'div',
      { class: 'modal-head' },
      h('h2', { id: 'catalogue-title' }, t('Catalogue Givaudan')),
      h(
        'button',
        {
          type: 'button',
          class: 'modal-close',
          'aria-label': t('Fermer le catalogue'),
          click: () => dialog.close(),
        },
        icon('close', 20),
      ),
    ),
    body,
  ) as HTMLDialogElement;
  // Un clic sur le fond assombri ferme la fenêtre
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('has-modal');
    dialog.remove();
    if (trigger.isConnected) trigger.focus();
  });
  const load = () => {
    body.replaceChildren(
      h('p', { class: 'muted', role: 'status' }, t('Chargement du catalogue…')),
    );
    api<CatalogueItem[]>('GET', `/catalogue?universe=${u}`)
      .then((items) =>
        body.replaceChildren(
          h(
            'ul',
            { class: 'catalogue-list' },
            ...items.map((item) => h('li', {}, catalogueItem(item, dialog))),
          ),
        ),
      )
      .catch(() =>
        body.replaceChildren(
          h(
            'div',
            { class: 'error-box', role: 'alert' },
            h('p', {}, t('Le catalogue ne répond pas.')),
            button(t('Réessayer'), load, 'secondary'),
          ),
        ),
      );
  };
  document.body.append(dialog);
  document.documentElement.classList.add('has-modal');
  dialog.showModal();
  load();
}

function catalogueItem(item: CatalogueItem, dialog: HTMLDialogElement) {
  // Le premier visuel de ses notes (ADR 0029, #107), sinon une pastille de
  // la couleur de sa première note
  const notes = sceneNotes(item.profile);
  const note = notes.find((candidate) => candidate.image) ?? notes[0];
  return h(
    'button',
    {
      type: 'button',
      class: 'catalogue-item',
      click: () => {
        dialog.close();
        startFrom(`${item.name} ${item.reference}`);
      },
    },
    note?.image
      ? h('img', {
          class: 'catalogue-visual',
          src: note.image,
          alt: '',
          width: 56,
          height: 56,
        })
      : h('span', {
          class: 'catalogue-dot',
          style: `background: ${note?.background ?? 'var(--soft)'}`,
          'aria-hidden': 'true',
        }),
    h(
      'span',
      { class: 'catalogue-text' },
      h('strong', {}, item.name),
      h('span', { class: 'muted small' }, item.description),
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
          // ADR 0029 : le visuel 3D de la note s'il existe, sinon sa forme ;
          // décoratif, le nom est écrit dessous
          note.image
            ? h('img', {
                class: 'scene-visual',
                src: note.image,
                alt: '',
                width: 96,
                height: 96,
                decoding: 'async',
              })
            : h('span', {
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

// ADR 0031 : ce que la fiche prouve pour chaque contrainte du client, et les
// alertes, tirés du résultat de la conversation du pack Data
function proofsBlock(proposition: Proposition) {
  const proofs = proposition.proofs;
  if (!proofs || (proofs.checks.length === 0 && proofs.warnings.length === 0))
    return null;
  return h(
    'div',
    { class: 'proofs' },
    proofs.checks.length > 0
      ? h(
          'div',
          {},
          h('h3', {}, t('Ce que la fiche prouve')),
          h(
            'ul',
            {},
            ...proofs.checks.map((check) =>
              // L'espace avant les deux-points est française
              h(
                'li',
                {},
                h('strong', {}, check.label),
                `${lang() === 'fr' ? ' : ' : ': '}${check.detail}`,
              ),
            ),
          ),
        )
      : null,
    warningsBox(proposition),
  );
}

// #108 (C2) : le brief couvre-t-il les causes de retouche observées sur les
// échantillons ? L'état vient du résultat de la conversation du pack, et se
// voit avant la commande d'échantillon, comme les alertes.
function qualifiedBox(project: Project | null) {
  const outcome = project?.conversation?.outcome;
  if (outcome?.type !== 'result' || !outcome.qualification) return null;
  const { qualified, message } = outcome.qualification;
  // « Brief qualifié : un échantillon de 1 à 2 kg… » : le titre le dit déjà
  const advice = outcome.sampleAdvice ?? '';
  const colon = advice.indexOf(':');
  const rest =
    qualified && colon > 0 && colon < 40
      ? advice.slice(colon + 1).trim()
      : advice;
  return h(
    'div',
    { class: qualified ? 'qualified-box is-qualified' : 'qualified-box' },
    h('strong', {}, qualified ? t('Brief qualifié') : t('Brief à préciser')),
    rest ? h('p', {}, rest.charAt(0).toUpperCase() + rest.slice(1)) : null,
    message ? h('p', { class: 'muted small' }, message) : null,
  );
}

function warningsBox(proposition: Proposition | undefined) {
  const warnings = proposition?.proofs?.warnings ?? [];
  if (warnings.length === 0) return null;
  return h(
    'div',
    { class: 'warning-box', role: 'note' },
    h('strong', {}, t('À savoir avant de commander un échantillon')),
    h('ul', {}, ...warnings.map((warning) => h('li', {}, warning))),
  );
}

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
            criterion.ok
              ? t('{label} : conforme', { label: criterion.label })
              : t('{label} : non conforme', { label: criterion.label }),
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
  show('suivi');
}

const requestExpert = (event: Event) =>
  run(clicked(event), t('Demande en cours…'), askExpert);

// Le besoin n'est couvert par aucune référence : on le dit, et l'expert
// passe en premier
function unmetBanner(project: Project) {
  const reason = project.compatibility?.unmetReason ?? 'no_match';
  return h(
    'div',
    { class: 'card unmet', role: 'status' },
    h('strong', {}, t('Aucune référence ne couvre entièrement votre besoin')),
    h(
      'p',
      { class: 'small' },
      t(
        'Raison principale : {reason}. Les références restent affichées, mais un expert Givaudan peut vous proposer une solution sur mesure, sans que vous ayez à tout réexpliquer.',
        { reason: unmetText(reason) },
      ),
    ),
    isDraft()
      ? button(t('Parler à un expert'), requestExpert, 'primary')
      : null,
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
  view('propositions').replaceChildren(
    h(
      'div',
      { class: 'subbar wide' },
      back(t('← Retour'), 'idee'),
      h(
        'p',
        { class: 'muted small' },
        t('Votre idée : {brief}', { brief: project.brief }),
      ),
    ),
    h(
      'div',
      { class: 'stage-layout' },
      h(
        'section',
        { class: 'stage' },
        sideAssistant(),
        scene(
          project.universe === 'flavor'
            ? t('Votre arôme prend forme · {name}', {
                name: current?.product.name ?? '',
              })
            : t('Votre parfum prend forme · {name}', {
                name: current?.product.name ?? '',
              }),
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
            // ADR 0030 : un résultat du pack peut ne garder qu'une référence
            project.propositions.length === 1
              ? t('Une référence proche de votre idée')
              : t('{count} références proches de votre idée', {
                  count: project.propositions.length,
                }),
          ),
          h(
            'p',
            { class: 'muted small' },
            t('Sélectionnez-en une pour la voir prendre forme.'),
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
        ? button(t('Parler à un expert'), requestExpert, 'primary')
        : button(t('Parler à un expert'), talkToExpert, 'secondary'),
      button(
        isDraft()
          ? isUnmet()
            ? t('Affiner quand même →')
            : t('Affiner cette proposition →')
          : t('Voir le profil affiné →'),
        (event) =>
          run(clicked(event), t('Un instant…'), async () => {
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
      ? productStatusTag(product.status)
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
        ? h('span', { class: 'tag-accent' }, t('Retenue pour votre projet'))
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
      ? h('p', { class: 'plain' }, h('strong', {}, t('En clair : ')), plain)
      : null,
    h(
      'p',
      {},
      h('strong', {}, t('Pourquoi cette référence ? ')),
      proposition.reason,
    ),
    // Les notes de la fiche, sans pourcentage : le catalogue n'a pas de
    // composition (ADR 0018)
    notes.length > 0
      ? h(
          'div',
          { class: 'notes' },
          h('span', { class: 'eyebrow' }, profileLabel(product.universe)),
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

// Le chat précise d'où vient la recherche qui a classé les références : le
// service Data en direct, son cache quand il ne répond pas (ADR 0027), ou,
// sans l'un ni l'autre, les mots du brief
const SOURCE_LABELS: Record<DataOrigin, () => string> = {
  live: () => t('Service Data en direct'),
  cache: () => t('Cache Data · service hors ligne'),
  none: () => t('Mots du brief · service Data hors ligne'),
};

function sourceTag(origin: DataOrigin, fresh: boolean) {
  return h(
    'span',
    { class: `source-tag is-${origin}${fresh ? ' is-new' : ''}` },
    h('span', { class: 'source-dot', 'aria-hidden': 'true' }),
    SOURCE_LABELS[origin](),
  );
}

// Vrai la première fois seulement : l'étiquette apparaît en fondu une fois,
// pas à chaque nouveau rendu de l'écran
function firstShow(holder: { fresh?: boolean }): boolean {
  const fresh = holder.fresh === true;
  holder.fresh = false;
  return fresh;
}

// Un message d'état lu par les lecteurs d'écran, sans déplacer le focus
// (WCAG 4.1.3)
function announce(text: string) {
  const region = $('#announce');
  region.textContent = '';
  window.setTimeout(() => (region.textContent = text), 100);
}

// Le petit assistant de l'écran des propositions : un détail ajouté relance
// les propositions du brouillon
function sideAssistant() {
  const side = state.side;
  if (!side.open) {
    return button(
      t('Afficher l’assistant'),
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
      text: t(
        'Voici les références proches de votre idée. Dites-moi si vous voulez ajuster quelque chose.',
      ),
      source: side.source,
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
          text: () =>
            t(
              'Votre brief est déjà validé : pour le changer, démarrez un nouveau projet depuis le tableau de bord.',
            ),
        },
      );
      side.text = '';
      renderPropositions();
      return;
    }
    run(target, t('Recherche…'), async () => {
      state.project = await api<Project>(
        'POST',
        `/projects/${project.id}/propositions`,
        { brief: `${project.brief} ${detail}`, universe: project.universe },
      );
      const source = state.project.dataSearch;
      side.log.push(
        { from: 'user', text: detail },
        {
          from: 'ai',
          text: () =>
            t('C’est noté : voici les références revues avec ce détail.'),
          source,
          fresh: true,
        },
      );
      side.text = '';
      state.viewedId = null;
      renderPropositions();
      if (source) announce(SOURCE_LABELS[source]());
    });
  };
  const input = h('input', {
    type: 'text',
    value: side.text,
    placeholder: t('Ajoutez un détail…'),
    input: (event: Event) => {
      side.text = (event.target as HTMLInputElement).value;
    },
    keydown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') send(null);
    },
  });
  const messages = h(
    'div',
    { class: 'side-log' },
    ...log.map((message, index) =>
      h(
        'p',
        { class: `side-msg ${message.from}` },
        say(message),
        message.source
          ? sourceTag(message.source, firstShow(index === 0 ? side : message))
          : null,
      ),
    ),
  );
  // Comme dans un chat, le dernier message reste en vue : une réponse et
  // l'étiquette de sa recherche ne restent pas cachées sous le bord
  requestAnimationFrame(() => {
    messages.scrollTop = messages.scrollHeight;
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
        h('span', { class: 'avatar small', 'aria-hidden': 'true' }, t('IA')),
        t('Assistant'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-btn',
          'aria-label': t('Masquer l’assistant'),
          click: () => {
            side.open = false;
            renderPropositions();
          },
        },
        '–',
      ),
    ),
    messages,
    h(
      'div',
      { class: 'side-form' },
      h(
        'label',
        { class: 'side-field' },
        h('span', { class: 'visually-hidden' }, t('Écrire à l’assistant')),
        input,
      ),
      sendButton((event) => send(clicked(event))),
    ),
  );
}

// --- 4. Affinage ---

let adjustments: AllAdjustments = { ...DEFAULT_ADJUSTMENTS };
// ADR 0032 : les réglages ne s'enregistrent qu'une fois un curseur touché ;
// d'ici là, les curseurs suivent la référence choisie
let touched = false;
let answers: Qualification = {};
let saveTimer: number | undefined;
// Radar et score de l'affinage (ADR 0019) : ils suivent le même état que les
// curseurs et la scène
let sensory: SensoryPanel | null = null;

function renderAffinage() {
  const project = state.project!;
  const proposition = selected()!;
  const editable = adjustable();
  adjustments = adjustmentsOf(project);
  touched = Boolean(project.adjustments);
  answers = { ...project.qualification };
  const flavor = project.universe === 'flavor';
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
      back(t('← Revoir les propositions'), 'propositions'),
      h(
        'p',
        { class: 'muted small' },
        t('Base : {product} · {project}', {
          product: productLabel(proposition),
          project: project.name,
        }),
      ),
    ),
    // #113 : sur grand écran, deux colonnes qui défilent chacune de leur
    // côté, et un séparateur qui règle leur largeur
    h(
      'div',
      { class: 'stage-layout tune-layout', style: splitStyle() },
      h(
        'section',
        { class: 'stage is-tuned', id: 'tune-stage' },
        scene(
          flavor
            ? t('Votre arôme prend forme · {name}', {
                name: proposition.product.name,
              })
            : t('Votre parfum prend forme · {name}', {
                name: proposition.product.name,
              }),
          proposition,
        ),
        sensory?.element,
      ),
      splitter(),
      h(
        'aside',
        { class: 'stage-panel' },
        // #113 : l'intitulé sur une ligne, le nom de la référence en
        // terracotta juste en dessous
        h(
          'header',
          { class: 'tune-head' },
          h(
            'h1',
            { class: 'tune-title' },
            flavor ? t('Affinez votre arôme') : t('Affinez votre parfum'),
          ),
          h('p', { class: 'tune-name' }, proposition.product.name),
          h(
            'p',
            { class: 'muted small' },
            editable
              ? t('Déplacez les curseurs pour façonner la scène.')
              : t('La suite du projet est lancée : ces réglages sont figés.'),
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
                  ? missing.length > 1
                    ? t('Il nous manque {count} réponses', {
                        count: missing.length,
                      })
                    : t('Il nous manque {count} réponse', {
                        count: missing.length,
                      })
                  : t('Vos réponses sur le projet (modifiables)'),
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
        // #77 : les règles des réglages passent dans une info-bulle. Sans
        // pourcentage ni total (ADR 0016 et 0025), à la différence de la
        // « Composition 100 % » de la maquette
        h(
          'div',
          { class: 'section-head' },
          h('h2', {}, t('Vos réglages')),
          infoTip(
            t('Règles des réglages'),
            flavor
              ? t(
                  'Réglages indépendants · cinq crans chacun · rien à répartir entre eux · des orientations pour l’aromaticien, pas des dosages',
                )
              : t(
                  'Réglages indépendants · cinq crans chacun · rien à répartir entre eux · des orientations pour le parfumeur, pas des dosages',
                ),
          ),
        ),
        h(
          'div',
          { class: 'sliders' },
          ...settingsFor(project.universe).map((setting) =>
            slider(setting, editable),
          ),
        ),
        // ADR 0036 (#106) : un curseur par note du profil, dès deux notes.
        // Les notes s'équilibrent entre elles : leurs poids sont relatifs.
        (project.sensory?.notes.length ?? 0) > 1
          ? h(
              'div',
              { class: 'section-head' },
              h('h2', {}, t('Vos notes')),
              infoTip(
                t('Équilibre des notes'),
                flavor
                  ? t(
                      'Les notes s’équilibrent entre elles : en monter une fait paraître les autres plus discrètes · un ressenti pour l’aromaticien, pas une composition',
                    )
                  : t(
                      'Les notes s’équilibrent entre elles : en monter une fait paraître les autres plus discrètes · un ressenti pour le parfumeur, pas une composition',
                    ),
              ),
            )
          : null,
        (project.sensory?.notes.length ?? 0) > 1
          ? h(
              'div',
              { class: 'sliders notes-sliders' },
              ...project.sensory!.notes.map((note) =>
                noteSlider(note, editable),
              ),
            )
          : null,
        proposition.compatibility
          ? compatibilityAccordion(proposition, project)
          : null,
        h(
          'div',
          { class: 'card soft profile', 'aria-live': 'polite' },
          h(
            'div',
            { class: 'profile-head' },
            h('strong', {}, t('Votre brief ajusté')),
            h('span', { class: 'muted small' }, t('Synthèse en direct')),
          ),
          h('ul', { id: 'synthesis' }, ...synthesisItems()),
          h('p', { id: 'save-state', class: 'muted small' }),
        ),
        h(
          'div',
          { class: 'tip' },
          h('span', { class: 'avatar', 'aria-hidden': 'true' }, t('IA')),
          h(
            'p',
            {},
            flavor
              ? t(
                  'Un petit changement suffit : l’aromaticien part de ces orientations. La formule finale est validée par un expert Givaudan.',
                )
              : t(
                  'Un petit changement suffit : le parfumeur part de ces orientations. La formule finale est validée par un expert Givaudan.',
                ),
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'actionbar' },
      button(
        isDraft() ? t('Valider mon brief →') : t('Voir ma demande →'),
        validateBrief,
      ),
    ),
  );
  syncTuning();
  syncSplitter();
}

// --- #113 : la compatibilité dépliable, et le séparateur des colonnes ---

// Le résumé dit l'essentiel quand la section est repliée : critères
// conformes, à vérifier, et alertes de la fiche
function compatibilityAccordion(proposition: Proposition, project: Project) {
  const { criteria } = proposition.compatibility!;
  const ok = criteria.filter((criterion) => criterion.ok).length;
  const ko = criteria.length - ok;
  const alerts = proposition.proofs?.warnings.length ?? 0;
  return h(
    'details',
    { class: 'card compat-card accordion' },
    h(
      'summary',
      {},
      h(
        'span',
        { class: 'accordion-text' },
        h('strong', {}, t('Compatibilité de la référence')),
        h(
          'span',
          { class: 'muted small' },
          t(
            'Critères à part du radar : ils ne changent pas le score sensoriel.',
          ),
        ),
      ),
      h(
        'span',
        { class: 'accordion-tags' },
        h(
          'span',
          { class: ko === 0 ? 'tag-ok' : 'tag-neutral' },
          t('{ok} / {total} conformes', { ok, total: criteria.length }),
        ),
        ko > 0
          ? h(
              'span',
              { class: 'tag-ko' },
              ko > 1
                ? t('{count} à vérifier', { count: ko })
                : t('1 à vérifier'),
            )
          : null,
        alerts > 0
          ? h(
              'span',
              { class: 'tag-ko' },
              alerts > 1
                ? t('{count} alertes', { count: alerts })
                : t('1 alerte'),
            )
          : null,
      ),
      h('span', { class: 'accordion-chevron' }, icon('chevron')),
    ),
    h(
      'div',
      { class: 'accordion-body' },
      compatibilityList(proposition.compatibility!),
      proofsBlock(proposition),
      qualifiedBox(project),
    ),
  );
}

// La largeur de la colonne de gauche, gardée dans le navigateur (un simple
// confort, comme le thème). Sans choix, la colonne de droite garde 460 px.
const SPLIT_KEY = 'gv-split';
// La scène et le radar à gauche, les réglages à droite : leurs largeurs
// minimales
const STAGE_MIN = 360;
const PANEL_MIN = 340;

function splitStyle(): string | false {
  const width = Number(stored(SPLIT_KEY));
  return width > 0 ? `--split: ${width}px` : false;
}

function splitParts() {
  const layout = view('affinage').querySelector<HTMLElement>('.tune-layout');
  const stage = layout?.querySelector<HTMLElement>('.stage');
  const handle = layout?.querySelector<HTMLElement>('.splitter');
  if (!layout || !stage || !handle) return null;
  const total = layout.getBoundingClientRect().width;
  return {
    layout,
    stage,
    handle,
    total,
    min: STAGE_MIN,
    max: Math.max(STAGE_MIN, total - PANEL_MIN),
  };
}

// Les valeurs du séparateur pour les lecteurs d'écran : la part de la
// colonne de gauche, en %
function syncSplitter() {
  const parts = splitParts();
  if (!parts || parts.total === 0) return;
  const percent = (width: number) =>
    String(Math.round((100 * width) / parts.total));
  parts.handle.setAttribute('aria-valuemin', percent(parts.min));
  parts.handle.setAttribute('aria-valuemax', percent(parts.max));
  parts.handle.setAttribute(
    'aria-valuenow',
    percent(parts.stage.getBoundingClientRect().width),
  );
}

// Une nouvelle largeur, bornée ; null revient à la largeur par défaut
function setSplit(width: number | null) {
  const parts = splitParts();
  if (!parts) return;
  if (width === null) {
    parts.layout.style.removeProperty('--split');
    store(SPLIT_KEY, '');
  } else {
    const bounded = Math.round(Math.min(parts.max, Math.max(parts.min, width)));
    parts.layout.style.setProperty('--split', `${bounded}px`);
    store(SPLIT_KEY, String(bounded));
  }
  syncSplitter();
}

// Comme le prototype : glisser, flèches (16 px, × 4 avec Maj), Début et Fin,
// double-clic pour revenir à la largeur par défaut
function splitter() {
  const current = () => splitParts()?.stage.getBoundingClientRect().width ?? 0;
  return h(
    'div',
    {
      class: 'splitter',
      role: 'separator',
      tabindex: '0',
      'aria-orientation': 'vertical',
      'aria-controls': 'tune-stage',
      'aria-label': t(
        'Largeur des colonnes : flèches gauche et droite, double-clic pour revenir',
      ),
      keydown: (event: KeyboardEvent) => {
        const parts = splitParts();
        if (!parts) return;
        const step = event.shiftKey ? 64 : 16;
        const next =
          event.key === 'ArrowLeft'
            ? current() - step
            : event.key === 'ArrowRight'
              ? current() + step
              : event.key === 'Home'
                ? parts.min
                : event.key === 'End'
                  ? parts.max
                  : undefined;
        if (next === undefined) return;
        event.preventDefault();
        setSplit(next);
      },
      pointerdown: (event: PointerEvent) => {
        if (event.button !== 0) return;
        const handle = event.currentTarget as HTMLElement;
        const parts = splitParts();
        if (!parts) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        parts.layout.classList.add('is-dragging');
        const startX = event.clientX;
        const startWidth = current();
        const move = (next: PointerEvent) =>
          setSplit(startWidth + next.clientX - startX);
        const stop = () => {
          parts.layout.classList.remove('is-dragging');
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', stop);
          handle.removeEventListener('pointercancel', stop);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', stop);
        handle.addEventListener('pointercancel', stop);
      },
      dblclick: () => setSplit(null),
    },
    h('span', { class: 'grip', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
  );
}

// Un seul état, les réglages, pilote les curseurs, la scène, le radar et le
// score (ADR 0019)
function syncTuning() {
  const stage = view('affinage').querySelector<HTMLElement>('.stage');
  for (const setting of settingsFor(universe())) {
    const level = levelIndex(setting, adjustments[setting.key]) / 4;
    stage?.style.setProperty(`--tune-${setting.key}`, String(level));
  }
  // ADR 0036 : la taille de chaque sphère suit le poids relatif perçu de sa
  // note. La scène montre les mêmes notes, dans le même ordre.
  const notes = state.project?.sensory?.notes ?? [];
  const scales = noteScales(
    notes.map((note) => adjustments.notes[note.name] ?? note.level),
  );
  stage
    ?.querySelectorAll<HTMLElement>('.scene-item')
    .forEach((item, index) =>
      item.style.setProperty('--note-scale', String(scales[index] ?? 1)),
    );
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

// Un curseur à cinq crans (ADR 0036) : son titre, le libellé du cran choisi,
// les crans numérotés et les deux pôles
function rangeControl(options: {
  id: string;
  title: string;
  labels: string[];
  ends: [string, string];
  value: number;
  editable: boolean;
  change: (value: number) => void;
}) {
  const { id, title, labels, ends, editable, change } = options;
  const shown = (value: number) => labels[Math.min(4, Math.max(0, value - 1))];
  const output = h('output', { for: id }, shown(options.value));
  const input = h('input', {
    type: 'range',
    id,
    min: '1',
    max: '5',
    step: '1',
    value: String(options.value),
    disabled: !editable,
    'aria-valuetext': shown(options.value),
    style: `--fill: ${(options.value - 1) * 25}%`,
    input: () => {
      const value = Number(input.value);
      input.setAttribute('aria-valuetext', shown(value));
      input.style.setProperty('--fill', `${(value - 1) * 25}%`);
      output.textContent = shown(value);
      change(value);
    },
  });
  return h(
    'div',
    { class: 'slider' },
    h('div', { class: 'slider-head' }, h('label', { for: id }, title), output),
    input,
    h(
      'div',
      { class: 'slider-ticks', 'aria-hidden': 'true' },
      ...[1, 2, 3, 4, 5].map((step) => h('span', {}, String(step))),
    ),
    h(
      'div',
      { class: 'slider-ends', 'aria-hidden': 'true' },
      h('span', {}, ends[0]),
      h('span', {}, ends[1]),
    ),
  );
}

// Un réglage modifié : la synthèse, la scène, le radar, le score et le dosage
// suivent, puis l'enregistrement
function tunedBy(next: AllAdjustments) {
  adjustments = next;
  touched = true;
  renderSynthesis();
  syncTuning();
  scheduleSave();
}

function slider(setting: Setting, editable: boolean) {
  return rangeControl({
    id: `slider-${setting.key}`,
    title: setting.title,
    labels: setting.levels.map((level) => level.label),
    ends: setting.ends,
    value: setting.levels[levelIndex(setting, adjustments[setting.key])].value,
    editable,
    change: (value) => tunedBy({ ...adjustments, [setting.key]: value }),
  });
}

// ADR 0036 : le cran d'une note du profil, de « Très discrète » à « Intense »
function noteSlider(note: SensoryNote, editable: boolean) {
  const labels = intensityLabels();
  return rangeControl({
    id: `note-${note.name.replace(/[^\p{L}\p{N}]+/gu, '-')}`,
    title: note.name.charAt(0).toUpperCase() + note.name.slice(1),
    labels,
    ends: [labels[0], labels[4]],
    value: adjustments.notes[note.name] ?? note.level,
    editable,
    change: (value) =>
      tunedBy({
        ...adjustments,
        notes: { ...adjustments.notes, [note.name]: value },
      }),
  });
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
  $('#save-state').textContent = t('Enregistrement…');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => run(null, '', saveAdjustments), 400);
}

async function saveAdjustments() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  state.project = await api<Project>(
    'PATCH',
    `/projects/${state.project!.id}`,
    { ...(touched && { adjustments }), qualification: answers },
  );
  // La réponse porte le calcul de l'API : une réponse aux questions peut
  // avoir déplacé le besoin initial
  if (state.step === 'affinage') syncTuning();
  const label = document.querySelector('#save-state');
  if (label) label.textContent = t('Préférences enregistrées.');
}

function validateBrief(event: Event) {
  run(clicked(event), t('Validation…'), async () => {
    if (adjustable()) {
      // ADR 0016 : pas de brief validé sans les 4 réponses
      const missing = questionsFor(universe()).filter(
        (question) => answers[question.key] === undefined,
      );
      if (missing.length > 0) {
        notify(
          missing.length > 1
            ? t('Encore {count} questions sur votre projet : « {title} »', {
                count: missing.length,
                title: missing[0].title,
              })
            : t('Encore {count} question sur votre projet : « {title} »', {
                count: missing.length,
                title: missing[0].title,
              }),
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
    show(
      state.project!.status === 'expert_requested' ? 'suivi' : 'echantillon',
    );
  });
}

// --- 5. Échantillon, expert ou enregistrement ---

// #78 : l'envoi d'une demande à un expert qui a échoué, affiché sur sa
// carte avec « Réessayer » ; le client reste sur l'écran Échantillon
let expertError = '';

function chooseNextStep(choice: 'sample' | 'expert', busyLabel: string) {
  return (event: Event) =>
    run(clicked(event), busyLabel, async () => {
      try {
        state.project = await api<Project>(
          'POST',
          `/projects/${state.project!.id}/next-step`,
          { choice },
        );
      } catch (error) {
        const expired = error instanceof ApiError && error.status === 401;
        if (choice !== 'expert' || expired) throw error;
        expertError =
          error instanceof ApiError
            ? error.message
            : t("L'application ne répond pas. Réessayez dans un instant.");
        renderEchantillon();
        return;
      }
      expertError = '';
      if (choice === 'sample') watchShipping();
      // #78 : la demande à un expert s'ouvre sur sa page de suivi
      show('suivi');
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
    adjustmentsOf(project),
    {},
  ).join(' · ');
  const facts: [string, string | null][] = [
    [t('Projet'), project.name],
    [t('Référence choisie'), proposition ? productLabel(proposition) : null],
    [t('Vos orientations'), orientations],
    // ADR 0036 : le dosage conseillé et la mention, sans composition
    [t('Dosage conseillé'), dosageLine(project)],
    [t('Contrainte prioritaire'), answerLabel('constraint')],
    [t('Premier marché'), answerLabel('market')],
    [t('Volume annuel'), answerLabel('volume')],
    [t('Lancement'), answerLabel('launch')],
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
    adjustable() ? back(t('Modifier'), 'affinage') : null,
  );
}

// ADR 0036 : « 0,25 % (2,5 g/kg) · fiche : 0,20 à 0,30 % · Arôme »
function dosageLine(project: Project): string | null {
  const dosage = project.sensory?.dosage;
  const start = project.sensory
    ? dosageStart(project.sensory, adjustmentsOf(project))
    : undefined;
  if (!dosage || start === undefined) return null;
  return [
    `${percent(start)} (${perUnit(start)} ${dosage.unit})`,
    `${t('Fiche : {min} à {max}', {
      min: percent(dosage.min),
      max: percent(dosage.max),
    })}${dosage.context ? ` ${dosage.context}` : ''}`,
    project.sensory?.mention,
  ]
    .filter(Boolean)
    .join(' · ');
}

function offerCopy(project: Project) {
  const offer = project.sampleOffer;
  if (!offer) {
    return {
      note: t(
        'Répondez aux questions sur votre projet pour connaître votre offre',
      ),
      label: t('Répondre aux questions'),
    };
  }
  if (offer.decision === 'free') {
    return {
      note: t('Échantillon offert · Sans engagement'),
      label: t('Commander mon échantillon offert'),
    };
  }
  if (offer.decision === 'paid') {
    return {
      note: t('Échantillon facturé · Déduit de votre première commande'),
      label: t('Commander mon échantillon'),
    };
  }
  return {
    note: t('Un expert doit intervenir avant tout envoi'),
    label: t('Échantillon indisponible en ligne'),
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
    h('span', { class: 'eyebrow' }, t('Tester')),
    h('h2', {}, t('Recevoir mon échantillon')),
    h(
      'p',
      {},
      t(
        'Testez-le dans votre produit, puis donnez votre avis depuis le suivi : l’assistant ajuste la proposition ou prépare votre première commande.',
      ),
    ),
    offer
      ? h(
          'ul',
          { class: 'reasons' },
          ...offer.reasons.map((reason) => h('li', {}, reason)),
        )
      : null,
    // ADR 0031 : les alertes de la référence, visibles avant la commande
    // d'échantillon (condition de l'équipe Data), avec l'état du brief
    qualifiedBox(project),
    warningsBox(proposition),
    h(
      'p',
      { class: 'choice-note' },
      offer && offer.decision !== 'expert' && !confirmed
        ? t('Confirmez d’abord la recommandation ci-dessus')
        : copy.note,
    ),
    button(
      copy.label,
      offer
        ? chooseNextStep('sample', t('Commande en cours…'))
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
    h('span', { class: 'eyebrow' }, t('Être accompagné')),
    h('h2', {}, t('Échanger avec un expert')),
    h(
      'p',
      {},
      isUnmet()
        ? t(
            'Recommandé : aucune référence du catalogue ne couvre entièrement votre besoin. Un spécialiste vous propose une solution sur mesure.',
          )
        : expertFirst
          ? t(
              'Recommandé pour ce projet : un spécialiste vérifie la référence pour votre marché et vous propose une alternative si besoin.',
            )
          : restricted
            ? t(
                'Cette référence est en diffusion restreinte : un spécialiste confirme son éligibilité et vous aide à préciser le profil.',
              )
            : t(
                'Un expert Givaudan reçoit ce résumé : vous n’avez rien à réexpliquer.',
              ),
    ),
    project.status === 'expert_requested'
      ? h(
          'p',
          { class: 'choice-note' },
          t('Demande transmise · Un expert vous recontacte'),
        )
      : expertError
        ? h(
            'div',
            { class: 'error-box', role: 'alert' },
            h('p', {}, expertError),
            button(
              t('Réessayer'),
              chooseNextStep('expert', t('Demande en cours…')),
              'secondary',
            ),
          )
        : button(
            t('Demander l’avis d’un expert Givaudan'),
            chooseNextStep('expert', t('Demande en cours…')),
            'secondary wide',
          ),
    project.status === 'expert_requested'
      ? button(t('Suivre ma demande →'), () => show('suivi'), 'link-accent')
      : null,
    project.status === 'expert_requested'
      ? h(
          'p',
          { class: 'muted small italic' },
          t(
            'Démonstration : la demande est enregistrée, mais aucun expert n’est prévenu.',
          ),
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
        back(t('← Retour'), 'affinage'),
        back(t('Tableau de bord'), 'tableau'),
      ),
      h(
        'div',
        { class: 'view-head' },
        h(
          'h1',
          {},
          sampleOpen
            ? t('Votre demande est prête')
            : t('Votre demande est lancée'),
        ),
        h(
          'p',
          { class: 'lead' },
          sampleOpen
            ? t(
                'L’assistant a résumé votre projet. Vérifiez-le, puis choisissez la suite.',
              )
            : t(
                'Votre échantillon est commandé : retrouvez son avancement dans le suivi.',
              ),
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
            h('p', {}, statusLabel(project.status)),
            button(t('Suivre ma demande →'), () => show('suivi')),
          ),
      sampleOpen
        ? h(
            'p',
            { class: 'muted small' },
            t(
              'Les coordonnées et l’adresse de livraison sont confirmées à l’étape suivante.',
            ),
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
        h('strong', {}, t('✓ Recommandation confirmée')),
        ` ${t('le {date} : {product} correspond à votre besoin.', { date: formatDateTime(project.recommendationConfirmedAt), product: productLabel(proposition) })}`,
      ),
    );
  }
  const compatibility = proposition.compatibility;
  const facts = [
    project.sensory &&
      t('profil sensoriel {score}/100', { score: project.sensory.score }),
    compatibility &&
      (compatibility.compatible
        ? t('compatible avec vos critères')
        : t('non conforme : {criteria}', {
            criteria: compatibility.criteria
              .filter((criterion) => !criterion.ok)
              .map((criterion) => lower(criterion.label))
              .join(', '),
          })),
  ].filter(Boolean);
  return h(
    'div',
    { class: 'card confirm' },
    h('h2', {}, t('Cette recommandation correspond-elle à votre besoin ?')),
    h(
      'p',
      {},
      h('strong', {}, productLabel(proposition)),
      facts.length > 0 ? ` · ${facts.join(' · ')}` : '',
    ),
    h(
      'p',
      { class: 'muted small' },
      t(
        'Votre confirmation garantit que l’échantillon part sur la bonne référence. Si elle ne vous convient pas, parlez à un expert : il reprend votre demande telle quelle.',
      ),
    ),
    button(
      t('Oui, cette recommandation correspond à mon besoin'),
      (event) =>
        run(clicked(event), t('Confirmation…'), async () => {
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
    h('span', { class: 'eyebrow' }, t('Plus tard')),
    h('h2', {}, t('Enregistrer mon projet')),
    h(
      'p',
      {},
      t('Gardez-le dans votre tableau de bord et revenez-y quand vous voulez.'),
    ),
    state.saveMode === 'idle'
      ? button(
          t('Enregistrer'),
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
          h(
            'label',
            { class: 'label', for: 'project-name' },
            t('Nom du projet'),
          ),
          field,
          button(
            t('Enregistrer dans mon tableau de bord'),
            (event) =>
              run(clicked(event), t('Enregistrement…'), async () => {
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
          h(
            'strong',
            {},
            t('✓ Enregistré sous « {name} »', { name: project.name }),
          ),
          button(
            t('Voir le tableau de bord'),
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
        title: t('Votre échantillon{version} est en préparation', {
          version: label,
        }),
        text: t('Nous le préparons avec vos orientations.'),
      };
    case 'shipped':
      return {
        title: t('Votre échantillon{version} est expédié', { version: label }),
        text: t(
          'Testez-le dans votre produit, puis donnez votre avis ci-dessous.',
        ),
      };
    case 'testing':
      return {
        title: t('Test en cours{version}', { version: label }),
        text: t(
          'Testez l’échantillon dans votre produit, puis donnez votre avis ci-dessous.',
        ),
      };
    case 'validated':
      return {
        title: t('Version{version} validée', { version: label }),
        text: t(
          'Prochaine étape : la commande, avec la quantité minimale et le prix de la fiche.',
        ),
      };
    case 'ordered':
      return {
        title: t('Version{version} commandée', { version: label }),
        text: t(
          'Votre commande est enregistrée : suivez-la dans le tableau de bord.',
        ),
      };
    case 'expert_requested':
      return {
        title: t('Un expert reprend votre demande'),
        text: t('Un expert Givaudan a reçu votre résumé et vous recontacte.'),
      };
    default:
      return {
        title: statusLabel(project.status),
        text: t('Le suivi commence quand l’échantillon est commandé.'),
      };
  }
}

// La frise : brief validé → … → commandé
function timeline(status: Status) {
  const reached = timelineSteps().findIndex(
    (step) =>
      step.status ===
      (status === 'expert_requested' ? 'brief_validated' : status),
  );
  return h(
    'ol',
    { class: 'timeline' },
    ...timelineSteps().map((step, index) =>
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
            ? t('Terminé')
            : index === reached
              ? t('En cours')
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
      return t(
        'Démonstration : la préparation et l’expédition sont simulées, aucun colis ne part.',
      );
    case 'expert_requested':
      return t(
        'Démonstration : la demande est enregistrée, mais aucun expert n’est prévenu.',
      );
    default:
      return null;
  }
}

// --- #78 : suivi d'une demande à un expert ---

// Les 5 étapes d'une demande. Sans espace expert dans le prototype, elle
// reste « En attente d'examen » : c'est aussi la seule où le client peut
// encore la modifier.
const expertSteps = (): { title: string; text: string }[] => [
  {
    title: t('En attente d’examen'),
    text: t('Votre demande est dans la file des experts.'),
  },
  { title: t('En cours d’examen'), text: t('Un expert étudie votre demande.') },
  {
    title: t('Validée'),
    text: t('L’expert confirme la référence et vos réglages.'),
  },
  {
    title: t('Commande lancée'),
    text: t('La production est en cours de planification.'),
  },
  { title: t('Livrée'), text: t('Votre commande est arrivée.') },
];

function requestSummary(project: Project, editable: boolean) {
  const proposition = selected();
  const orientations = synthesisLines(
    project.universe,
    adjustmentsOf(project),
    {},
  );
  const facts: [string, string | null][] = [
    [t('Projet'), project.name],
    [t('Produit'), project.application ?? null],
    [t('Référence choisie'), proposition ? productLabel(proposition) : null],
    [
      t('Envoyée le'),
      formatDate(project.expertRequestedAt ?? project.updatedAt),
    ],
    [t('Contrainte prioritaire'), answerLabel('constraint')],
    [t('Premier marché'), answerLabel('market')],
  ];
  return h(
    'section',
    { class: 'card summary request-summary' },
    h('h2', {}, t('Résumé de la demande')),
    h(
      'dl',
      {},
      ...facts
        .filter((fact): fact is [string, string] => Boolean(fact[1]))
        .map(([term, value]) =>
          h('div', {}, h('dt', {}, term), h('dd', {}, value)),
        ),
    ),
    // Les orientations des curseurs, sans pourcentage (ADR 0016 et 0025), à
    // la place de la composition de la maquette
    h(
      'div',
      { class: 'request-orientations' },
      h('p', { class: 'eyebrow' }, t('Vos orientations')),
      h('ul', {}, ...orientations.map((line) => h('li', {}, line))),
      editable
        ? button(
            t('Modifier les réglages'),
            () => show('affinage'),
            'link-accent',
          )
        : null,
    ),
  );
}

function renderExpertTracking() {
  const project = state.project!;
  const proposition = selected();
  const steps = expertSteps();
  // La demande attend un expert (étape 1) : rien ne la fait encore avancer
  const current = 0;
  const editable = current === 0;
  view('suivi').replaceChildren(
    h(
      'div',
      { class: 'narrow wide-ish' },
      h(
        'div',
        { class: 'subbar' },
        backIcon('echantillon'),
        button(t('Retour au tableau de bord'), () => show('tableau')),
      ),
      h(
        'div',
        { class: 'view-head' },
        h(
          'span',
          { class: 'eyebrow' },
          t('Projet · {name}', { name: project.name }),
        ),
        h('h1', {}, t('Votre demande est envoyée')),
        h(
          'p',
          { class: 'lead request-line' },
          [proposition?.product.name, project.application]
            .filter(Boolean)
            .join(' · '),
          h(
            'span',
            { class: 'status status-expert_requested' },
            steps[current].title,
          ),
        ),
      ),
      h(
        'ol',
        { class: 'expert-steps', 'aria-label': t('Avancement de la demande') },
        ...steps.map((step, index) =>
          h(
            'li',
            {
              class:
                index === current
                  ? 'is-current'
                  : index < current
                    ? 'is-done'
                    : '',
              'aria-current': index === current ? 'step' : null,
            },
            h(
              'div',
              { class: 'step-head' },
              h(
                'span',
                { class: 'step-number', 'aria-hidden': 'true' },
                String(index + 1),
              ),
              h('strong', {}, step.title),
            ),
            h('p', { class: 'muted small' }, step.text),
            h(
              'span',
              { class: 'step-state' },
              index === current
                ? t('En cours')
                : index < current
                  ? t('Terminé')
                  : t('À venir'),
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'tracking-grid' },
        requestSummary(project, editable),
        h(
          'div',
          { class: 'tracking-side' },
          h(
            'section',
            { class: 'card soft' },
            h('h2', {}, t('En attente d’un expert')),
            h(
              'p',
              {},
              t(
                'Un expert Givaudan va reprendre votre demande sous peu. Vous pouvez encore ajuster vos réglages jusqu’au début de l’examen.',
              ),
            ),
            editable
              ? button(
                  t('Modifier ma demande'),
                  () => show('affinage'),
                  'secondary',
                )
              : null,
          ),
          h(
            'section',
            { class: 'card' },
            h('h2', {}, t('Une question sur votre demande ?')),
            h(
              'p',
              { class: 'muted' },
              t(
                'Le chat direct avec un expert et la prise de rendez-vous arrivent bientôt, sous « Parler à un expert » dans la barre latérale.',
              ),
            ),
          ),
        ),
      ),
      h(
        'p',
        { class: 'muted small italic' },
        simulationNote('expert_requested'),
      ),
    ),
  );
}

function renderSuivi() {
  const project = state.project!;
  if (project.status === 'expert_requested') {
    renderExpertTracking();
    return;
  }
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
      ? t('Livraison estimée le {date}', {
          date: formatDate(project.estimatedDelivery),
        })
      : null;

  view('suivi').replaceChildren(
    h(
      'div',
      { class: 'narrow wide-ish' },
      h(
        'div',
        { class: 'subbar' },
        back(t('← Retour'), 'echantillon'),
        back(t('Tableau de bord'), 'tableau'),
      ),
      h(
        'div',
        { class: 'view-head' },
        h(
          'span',
          { class: 'eyebrow' },
          t('Projet · {name}', { name: project.name }),
        ),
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
            title: t('Commander {product}', {
              product: `${product.name} ${product.reference}`,
            }),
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
          h('strong', {}, t('Une fois l’échantillon reçu')),
          awaitingFeedback
            ? feedbackForm(project)
            : h(
                'p',
                { class: 'muted' },
                t(
                  'Donnez votre avis ici (« trop sucré », « parfait ») : l’assistant ajuste la proposition ou prépare votre première commande.',
                ),
              ),
        ),
        h(
          'div',
          { class: 'card soft' },
          h('strong', {}, t('Une question sur votre demande ?')),
          h(
            'p',
            { class: 'muted' },
            t(
              'Votre chef de projet Givaudan suit votre demande et répond sous 48 h ouvrées.',
            ),
          ),
        ),
      ),
      versionHistory(project),
    ),
  );
}

const DECISION_LABELS = { validate: t('Validée'), modify: t('À modifier') };

// L'historique des versions : ce qui a été demandé, la note et le retour
function versionHistory(project: Project) {
  const versions = project.versions ?? [];
  if (versions.length === 0) return null;
  return h(
    'div',
    { class: 'card versions' },
    h('h2', {}, t('Vos versions d’échantillon')),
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
            ` · ${t('commandée le {date}', { date: formatDate(version.orderedAt) })}`,
            version.score !== undefined ? ` · ${version.score}/10` : '',
            ' · ',
            version.decision
              ? DECISION_LABELS[version.decision]
              : t('En attente de votre avis'),
            version.fee > 0 ? ` · ${formatEuros(version.fee)}` : '',
          ),
          version.request
            ? h(
                'p',
                { class: 'muted small' },
                t('Demandé : {request}', { request: version.request }),
              )
            : null,
          version.comment
            ? h(
                'p',
                { class: 'muted small' },
                t('Votre retour : « {comment} »', { comment: version.comment }),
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
  const fee = next > FREE_VERSIONS ? formatEuros(VERSION_FEE_EUR) : 'incluse';
  const send = (decision: 'validate' | 'modify') => (event: Event) =>
    run(clicked(event), t('Envoi…'), async () => {
      const form = (event.currentTarget as HTMLElement).closest('form')!;
      const score = form.querySelector<HTMLInputElement>(
        'input[name="score"]:checked',
      );
      if (!score) {
        notify(t('Choisissez une note de 0 à 10.'));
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
      h(
        'legend',
        {},
        t('Votre note sur la V{version}', { version: version.version }),
      ),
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
    h('label', { class: 'label', for: 'feedback-comment' }, t('Votre retour')),
    h('textarea', {
      id: 'feedback-comment',
      rows: '3',
      maxlength: '1000',
      placeholder: t(
        'Ce qui vous plaît, ce qu’il faut changer (obligatoire pour une nouvelle version)…',
      ),
    }),
    h(
      'div',
      { class: 'row-actions' },
      button(
        t('Demander une V{version} ({fee})', { version: next, fee }),
        send('modify'),
        'secondary',
      ),
      button(
        t('Valider la V{version}', { version: version.version }),
        send('validate'),
        'primary',
      ),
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

// Filtres de « Mes projets » (#89) : gardés le temps de la session, ils se
// combinent ; le tableau de bord montre 4 projets à la fois
type ProjectFilters = {
  status: Status | 'all';
  order: 'recent' | 'oldest';
  universe: Universe | 'all';
  shown: number;
};
const PROJECTS_PAGE = 4;
const projectFilters: ProjectFilters = {
  status: 'all',
  order: 'recent',
  universe: 'all',
  shown: PROJECTS_PAGE,
};

function filteredProjects(): ProjectSummary[] {
  const { status, order, universe } = projectFilters;
  const time = (summary: ProjectSummary) => Date.parse(summary.updatedAt);
  return state.projects
    .filter((summary) => status === 'all' || summary.status === status)
    .filter((summary) => universe === 'all' || summary.universe === universe)
    .sort((a, b) =>
      order === 'recent' ? time(b) - time(a) : time(a) - time(b),
    );
}

function projectFilterBar(redraw: () => void) {
  const field = (
    label: string,
    key: 'status' | 'order' | 'universe',
    options: [string, string][],
  ) =>
    h(
      'label',
      { class: 'filter' },
      h('span', { class: 'muted small' }, label),
      h(
        'select',
        {
          change: (event: Event) => {
            const value = (event.target as HTMLSelectElement).value;
            Object.assign(projectFilters, {
              [key]: value,
              shown: PROJECTS_PAGE,
            });
            redraw();
          },
        },
        ...options.map(([value, text]) =>
          h('option', { value, selected: projectFilters[key] === value }, text),
        ),
      ),
    );
  return h(
    'div',
    { class: 'filters', role: 'group', 'aria-label': t('Filtrer les projets') },
    field(t('Statut'), 'status', [
      ['all', t('Tous les statuts')],
      ...(Object.keys(STATUS_LABELS) as Status[]).map(
        (status): [string, string] => [status, statusLabel(status)],
      ),
    ]),
    field(t('Date'), 'order', [
      ['recent', t('Plus récents d’abord')],
      ['oldest', t('Plus anciens d’abord')],
    ]),
    field(t('Univers'), 'universe', [
      ['all', t('Tous les univers')],
      ['flavor', divisionOf('flavor')],
      ['fragrance', divisionOf('fragrance')],
    ]),
  );
}

function renderTableau() {
  const alertList = h('div', { class: 'alert-list', 'aria-live': 'polite' });
  const dashboard = state.section === 'dashboard';
  const projectGrid = h('div', {
    class: dashboard ? 'project-grid is-row' : 'project-grid',
  });
  const moreBox = h('div', { class: 'more-box' });
  // #78 : la section Commandes liste aussi les demandes à un expert, qui
  // ouvrent leur suivi
  const expertList = h('div', { class: 'alert-list' });
  const orderPanel = h('div', { id: 'order-panel' });
  const orderList = h('div', { class: 'order-list' });
  // Tableau de bord, Projets enregistrés ou Commandes (barre latérale, #65)
  const section = state.section;
  const heads: Record<Section, [string, string]> = {
    dashboard: [
      t('Bonjour {name}', { name: state.client?.name ?? '' }).trim(),
      t('Vos projets, vos échantillons et vos commandes, au même endroit.'),
    ],
    projects: [
      t('Projets enregistrés'),
      t(
        'Reprenez un brouillon, suivez un échantillon ou relancez une référence.',
      ),
    ],
    orders: [
      t('Commandes'),
      t('Vos commandes et réassorts, avec leur livraison.'),
    ],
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
        section === 'orders' ? null : button(t('+ Nouveau projet'), newProject),
      ),
      // #89 : « Mes projets » d'abord, ses filtres sur la même ligne, puis
      // « Suivi des commandes ». La liste complète des commandes reste dans
      // la section Commandes : sur le tableau de bord, elle doublerait le
      // suivi.
      section === 'orders'
        ? null
        : h(
            'div',
            { class: 'section-head-row' },
            h('h2', { class: 'section-title' }, t('Mes projets')),
            projectFilterBar(() => drawProjects()),
          ),
      section === 'orders' ? null : projectGrid,
      dashboard ? moreBox : null,
      dashboard
        ? h('h2', { class: 'section-title' }, t('Suivi des commandes'))
        : null,
      dashboard ? alertList : null,
      section === 'orders' ? expertList : null,
      section === 'projects' ? null : orderPanel,
      section === 'orders' ? orderList : null,
    ),
  );

  const drawAlerts = () => {
    const alerts = alertsFor(state.projects, state.orders);
    alertList.replaceChildren(
      ...(alerts.length > 0
        ? alerts.map((alert) => alertRow(alert, orderPanel, drawAll))
        : [h('p', { class: 'muted' }, t('Aucune commande en cours'))]),
    );
  };
  const drawProjects = () => {
    const matching = filteredProjects();
    const shown = dashboard
      ? matching.slice(0, projectFilters.shown)
      : matching;
    projectGrid.replaceChildren(
      ...(state.projects.length === 0
        ? [h('p', { class: 'muted' }, t('Aucun projet pour le moment.'))]
        : matching.length === 0
          ? [
              h(
                'p',
                { class: 'muted empty-filters' },
                t('Aucun projet ne correspond à ces filtres'),
                ' ',
                button(
                  t('Réinitialiser les filtres'),
                  () => {
                    Object.assign(projectFilters, {
                      status: 'all',
                      order: 'recent',
                      universe: 'all',
                      shown: PROJECTS_PAGE,
                    });
                    renderTableau();
                  },
                  'link-accent',
                ),
              ),
            ]
          : shown.map(projectCard)),
    );
    // « Voir plus » montre les 4 suivants ; tout affiché, « Voir moins »
    moreBox.replaceChildren(
      ...(matching.length > PROJECTS_PAGE
        ? [
            button(
              projectFilters.shown < matching.length
                ? t('Voir plus')
                : t('Voir moins'),
              () => {
                projectFilters.shown =
                  projectFilters.shown < matching.length
                    ? projectFilters.shown + PROJECTS_PAGE
                    : PROJECTS_PAGE;
                drawProjects();
              },
              'secondary',
            ),
          ]
        : []),
    );
  };
  const drawOrders = () =>
    orderList.replaceChildren(
      ...(state.orders.length > 0
        ? state.orders.map((order) => orderRow(order, orderPanel, drawAll))
        : [h('p', { class: 'muted' }, t('Aucune commande pour le moment.'))]),
    );
  const drawExperts = () => {
    const requests = alertsFor(state.projects, []).filter(
      ({ kind }) => kind === 'expert',
    );
    expertList.replaceChildren(
      ...(requests.length > 0
        ? [
            h('h2', { class: 'section-title' }, t('Vos demandes à un expert')),
            ...requests.map((alert) => alertRow(alert, orderPanel, drawAll)),
          ]
        : []),
    );
  };
  const drawAll = () => {
    drawAlerts();
    drawProjects();
    drawOrders();
    drawExperts();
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
        t('Préparer le réassort →'),
        () => {
          const { order, quantityKg } = alert.reorder!;
          panel.replaceChildren(
            orderForm({
              title: t('Réassort : {product}', {
                product: `${order.product.name} ${order.product.reference}`,
              }),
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
          t('Ouvrir →'),
          (event) =>
            run(clicked(event), t('Ouverture…'), () =>
              openProject(alert.projectId!),
            ),
          'link-accent',
          { 'aria-label': t('Ouvrir : {title}', { title: alert.title }) },
        )
      : null;
  return h(
    'div',
    { class: `card alert alert-${alert.tone}` },
    h(
      'div',
      { class: 'alert-body' },
      h('span', { class: 'status alert-tag' }, alertTag(alert.kind)),
      h('strong', {}, alert.title),
      h('p', { class: 'muted small' }, alert.text),
    ),
    action,
  );
}

function projectCard(summary: ProjectSummary) {
  const action =
    summary.status === 'draft'
      ? t('Reprendre')
      : summary.status === 'brief_validated'
        ? t('Choisir la suite')
        : t('Suivre ma demande');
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
      statusLabel(summary.status),
    ),
    h('strong', { class: 'project-name' }, summary.name),
    h(
      'span',
      { class: 'muted small' },
      [
        summary.productName ?? t('Référence à choisir'),
        summary.universe && universeLabel(summary.universe),
        summary.version && `V${summary.version}`,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    h(
      'span',
      { class: 'muted small' },
      t('Mis à jour le {date}', { date: formatDate(summary.updatedAt) }),
    ),
    button(
      `${action} →`,
      (event) =>
        run(clicked(event), t('Ouverture…'), () => openProject(summary.id)),
      'secondary',
      { 'aria-label': t('{action} : {name}', { action, name: summary.name }) },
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
        t('{id} · {amount} hors transport · commandée le {date}', {
          id: order.id,
          amount: formatEuros(order.amountEur),
          date: formatDate(order.orderedAt),
        }),
      ),
    ),
    h(
      'span',
      { class: 'muted small' },
      orderStatusLabel(order.status),
      order.estimatedDelivery && order.status !== 'delivered'
        ? isLate(order)
          ? ` · ${t('en retard (prévue le {date})', { date: formatDate(order.estimatedDelivery) })}`
          : ` · ${t('livraison estimée le {date}', { date: formatDate(order.estimatedDelivery) })}`
        : '',
    ),
    order.reorderable
      ? button(
          t('Commander à nouveau →'),
          () => {
            // Réassort : même référence, même quantité, même pays
            panel.replaceChildren(
              orderForm({
                title: t('Réassort : {product}', {
                  product: `${order.product.name} ${order.product.reference}`,
                }),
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
          {
            'aria-label': t('Commander à nouveau {name}', {
              name: order.product.name,
            }),
          },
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
    t('Passer la commande'),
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
            t('{amount} hors transport', {
              amount: formatEuros(quote.amountEur),
            }),
          ),
          h(
            'p',
            { class: 'muted small' },
            `${formatKg(quote.quantityKg)} × ${formatEuros(quote.unitPriceEurKg)}/kg`,
            quote.discountPct > 0
              ? ` · ${t('remise volume de {pct} %', { pct: quote.discountPct })}`
              : ` · ${t('remise de 5 % dès 500 kg, 10 % dès 1 000 kg')}`,
            ` · ${t('minimum {quantity}', { quantity: formatKg(quote.moqKg) })}`,
          ),
          h(
            'p',
            { class: 'muted small' },
            t('Livraison estimée le {date} (fabrication et transport).', {
              date: formatDate(quote.estimatedDelivery),
            }),
          ),
        );
        confirm.disabled = false;
      } catch (error) {
        quoteBox.replaceChildren(
          h(
            'p',
            { class: 'quote-error' },
            error instanceof ApiError
              ? error.message
              : t('Devis indisponible.'),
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
        h(
          'label',
          { class: 'label', for: 'order-quantity' },
          t('Quantité (kg)'),
        ),
        quantity,
      ),
      h(
        'div',
        {},
        h('label', { class: 'label', for: 'order-market' }, t('Livraison en')),
        market,
      ),
    ),
    quoteBox,
    h(
      'p',
      { class: 'muted small italic' },
      t(
        'Démonstration : la commande est enregistrée sans paiement ni ERP ; l’adresse de livraison est confirmée par le service client sous 48 h ouvrées.',
      ),
    ),
    h(
      'div',
      { class: 'row-actions' },
      options.onCancel
        ? button(t('Annuler'), options.onCancel, 'secondary')
        : null,
      confirm,
    ),
  );
  confirm.addEventListener('click', (event) =>
    run(clicked(event), t('Commande…'), async () => {
      const order = await api<Order>('POST', '/orders', request());
      form.replaceChildren(
        h('h2', {}, t('Commande {id} confirmée', { id: order.id })),
        h(
          'p',
          {},
          t('{product} · {quantity} · {amount} hors transport', {
            product: `${order.product.name} ${order.product.reference}`,
            quantity: formatKg(order.quantityKg),
            amount: formatEuros(order.amountEur),
          }),
        ),
        h(
          'p',
          { class: 'muted small' },
          t('Livraison estimée le {date}. Suivez-la dans « Mes commandes ».', {
            date: formatDate(order.estimatedDelivery),
          }),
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
