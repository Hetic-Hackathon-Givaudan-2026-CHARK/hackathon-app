// Routes des projets (écrans 1 à 5). Chaque requête SQL filtre par client_id :
// un projet d'un autre client est introuvable, donc 404 (ADR 0011).
import { Router, type Response } from 'express';
import { briefAnswers } from './brief-cues.js';
import {
  glossaryOf,
  type Product,
  type StoredProposition,
  type Universe,
  UNIVERSES,
} from './catalogue.js';
import {
  applicationOf,
  type Compatibility,
  evaluate,
  type Need,
  projectCompatibility,
} from './compatibility.js';
import { config } from './config.js';
import {
  type ConversationOutcome,
  markBriefSteps,
  outcomeOf,
  replay,
  withoutBriefConflicts,
} from './conversation.js';
import { db } from './db.js';
import { recordEvent, recordUnmet } from './events.js';
import { type Lang, langOf } from './i18n.js';
import {
  buildPropositions,
  guessUniverse,
  loadCatalogue,
} from './propositions.js';
import {
  isComplete,
  offerFor,
  parseQualification,
  type Qualification,
} from './qualification.js';
import { levelIndexOf, type SliderKey, sensoryProfile } from './sensory.js';
import { clientOf } from './session.js';
import {
  feeFor,
  loadVersions,
  parseFeedback,
  RECTIFICATION_DAYS,
} from './versions.js';

// ADR 0036 : trois curseurs de style, de 1 à 5, et un cran de 1 à 5 par note
// du profil. Un réglage enregistré avant, sur trois niveaux, se lit sur les
// crans 1, 3 et 5.
const SLIDERS: SliderKey[] = ['temperature', 'sweetness', 'naturalness'];

type Adjustments = Partial<Record<SliderKey, number>> & {
  notes?: Record<string, number>;
};

const isLevel = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;

// Les réglages enregistrés, en crans de 1 à 5
function adjustmentsIn(
  stored: Record<string, unknown> | null,
): Adjustments | undefined {
  if (!stored) return undefined;
  const result: Adjustments = {};
  for (const slider of SLIDERS) {
    const index = levelIndexOf(slider, stored[slider]);
    if (index !== undefined) result[slider] = index + 1;
  }
  const notes = stored.notes;
  if (typeof notes === 'object' && notes !== null) {
    result.notes = Object.fromEntries(
      Object.entries(notes).filter(([, level]) => isLevel(level)),
    );
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

type ProjectRow = {
  id: string;
  client_id: string;
  name: string;
  universe: Universe;
  brief: string;
  propositions: StoredProposition[];
  selected_product_id: string | null;
  adjustments: Record<string, unknown> | null;
  qualification: Qualification | null;
  sample_terms: 'free' | 'paid' | null;
  status: string;
  estimated_delivery: string | null;
  updated_at: Date;
  application: string | null;
  recommendation_confirmed_at: Date | null;
};

const COLUMNS = `id, client_id, name, universe, brief, propositions,
  selected_product_id, adjustments, qualification, sample_terms, status,
  estimated_delivery::text AS estimated_delivery, updated_at, application,
  recommendation_confirmed_at`;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function findProject(
  clientId: string,
  id: string,
): Promise<ProjectRow | undefined> {
  if (!UUID.test(id)) return undefined;
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM projects WHERE id = $1 AND client_id = $2`,
    [id, clientId],
  );
  return rows[0];
}

const needOf = (row: ProjectRow): Need => ({
  universe: row.universe,
  brief: row.brief,
  application: row.application,
  qualification: row.qualification,
});

// ADR 0030 : le produit fini de la conversation du pack est la famille de
// l'application, donnée dans la conversation ou déduite du brief. ADR 0034 :
// sans famille, le produit lui-même (« chips »), que le pack peut connaître
// hors des familles.
const familyOf = (need: Need) => {
  const application = applicationOf(need);
  return application?.family?.label ?? application?.label;
};

// L'issue de la conversation du pack pour ce besoin, si elle est atteinte
const outcomeFor = (need: Need, lang: Lang = 'fr') =>
  outcomeOf(need.universe, familyOf(need), need.qualification, lang);

// Un résultat limite les propositions à ses références
const resultIds = (outcome?: ConversationOutcome) =>
  outcome?.type === 'result'
    ? outcome.recommendations.map(({ productId }) => productId)
    : undefined;

// ADR 0020 : après le classement, inchangé, chaque référence proposée est
// évaluée sur les critères de compatibilité
async function compatibilityOf(
  row: ProjectRow,
  catalogue?: Product[],
  lang: Lang = 'fr',
) {
  const products = new Map(
    (catalogue ?? (await loadCatalogue(row.universe))).map((p) => [p.id, p]),
  );
  const need = needOf(row);
  // ADR 0030 et 0031 : l'issue de la conversation du pack, dans la langue de
  // la requête
  const outcome = outcomeFor(need, lang);
  const proofs = new Map(
    outcome?.type === 'result'
      ? outcome.recommendations.map(({ productId, ...rest }) => [
          productId,
          rest,
        ])
      : [],
  );
  const evaluated = row.propositions.flatMap(({ productId, ...rest }) => {
    const product = products.get(productId);
    const proof = proofs.get(productId);
    return product
      ? [
          {
            product,
            ...rest,
            // ADR 0025 : « En clair » suit la langue de la requête ; la
            // raison enregistrée garde la langue de sa création
            ...(lang !== 'fr' && { glossary: glossaryOf(product, lang) }),
            compatibility: evaluate(product, need, lang),
            // ADR 0031 : preuves et alertes du résultat du pack
            ...(proof && { proofs: proof }),
          },
        ]
      : [];
  });
  // ADR 0030 : une orientation expert du pack marque le besoin comme non
  // couvert, avec sa raison (mêmes codes que les KPI)
  return {
    products,
    propositions: evaluated,
    summary:
      outcome?.type === 'expert'
        ? { hasCompatibleReference: false, unmetReason: outcome.unmetReason }
        : projectCompatibility(
            evaluated.map(({ compatibility }) => compatibility),
          ),
  };
}

// Après chaque changement des propositions ou du besoin : un besoin non
// couvert devient l'événement no_compatible_reference (une fois par raison)
async function trackCompatibility(row: ProjectRow): Promise<void> {
  const { propositions, summary } = await compatibilityOf(row);
  if (summary.hasCompatibleReference) return;
  await recordUnmet(row.id, {
    unmet_reason: summary.unmetReason!,
    failing: propositions.map(({ product, compatibility }) => ({
      productId: product.id,
      criteria: failedCriteria(compatibility),
    })),
  });
}

const failedCriteria = (compatibility: Compatibility) =>
  compatibility.criteria.filter((item) => !item.ok).map((item) => item.key);

async function recordShown(row: ProjectRow): Promise<void> {
  const { propositions } = await compatibilityOf(row);
  await recordEvent(row.id, 'propositions_shown', {
    productIds: propositions.map(({ product }) => product.id),
    compatibleIds: propositions
      .filter(({ compatibility }) => compatibility.compatible)
      .map(({ product }) => product.id),
  });
  await trackCompatibility(row);
}

// Forme du contrat (schéma Project) : les fiches produit sont relues dans le
// catalogue de l'univers du projet, jamais dans l'autre.
// #78 : la date de la demande à un expert, lue dans le journal des
// événements (ADR 0020). Un projet antérieur au journal n'en a pas.
async function expertRequestedAt(row: ProjectRow): Promise<string | undefined> {
  if (row.status !== 'expert_requested') return undefined;
  const { rows } = await db.query<{ at: Date }>(
    `SELECT min(at) AS at FROM project_events
     WHERE project_id = $1 AND type = 'expert_requested'`,
    [row.id],
  );
  return rows[0]?.at?.toISOString();
}

async function toProject(
  row: ProjectRow,
  lang: Lang = 'fr',
  catalogue?: Product[],
) {
  const { products, propositions, summary } = await compatibilityOf(
    row,
    catalogue,
    lang,
  );
  const chosen = row.selected_product_id
    ? products.get(row.selected_product_id)
    : undefined;
  const application = applicationOf(needOf(row));
  // ADR 0030 : les questions du pack déjà posées et leur issue, rejouées à
  // partir du produit et des réponses enregistrées
  const conversation = replay(
    row.universe,
    familyOf(needOf(row)),
    row.qualification,
    lang,
  );
  const fromBrief = briefAnswers(row.brief, row.universe);
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    updatedAt: row.updated_at.toISOString(),
    brief: row.brief,
    universe: row.universe,
    propositions,
    ...(application && { application: application.label }),
    compatibility: summary,
    // Une issue atteinte sans question (un seul produit possible) compte
    // aussi : ses preuves et son état « Brief qualifié » s'affichent
    ...(conversation &&
      (conversation.steps.length > 0 ||
        conversation.node.type !== 'question') && {
        conversation: {
          // ADR 0033 : les réponses que le brief donnait déjà, signalées
          steps: markBriefSteps(conversation.steps, fromBrief),
          ...(conversation.node.type !== 'question' && {
            outcome: withoutBriefConflicts(
              conversation.node,
              conversation.steps,
              fromBrief,
            ),
          }),
        },
      }),
    ...(row.recommendation_confirmed_at && {
      recommendationConfirmedAt: row.recommendation_confirmed_at.toISOString(),
    }),
    ...(await expertRequestedAt(row).then(
      (at) => at && { expertRequestedAt: at },
    )),
    ...(row.selected_product_id && {
      selectedProductId: row.selected_product_id,
    }),
    ...(adjustmentsIn(row.adjustments) && {
      adjustments: adjustmentsIn(row.adjustments),
    }),
    ...(row.qualification && { qualification: row.qualification }),
    ...(await offerOf(row, lang).then(
      (sampleOffer) => sampleOffer && { sampleOffer },
    )),
    ...(await loadVersions(row.id).then(
      (versions) => versions.length > 0 && { versions },
    )),
    ...(row.sample_terms && { sampleTerms: row.sample_terms }),
    ...(row.estimated_delivery && {
      estimatedDelivery: row.estimated_delivery,
    }),
    // ADR 0019 : radar et score, recalculés à chaque lecture (réglages,
    // réponses ou référence ont pu changer)
    ...(chosen && {
      sensory: sensoryProfile({
        universe: row.universe,
        brief: row.brief,
        qualification: row.qualification,
        product: chosen,
        adjustments: adjustmentsIn(row.adjustments),
        // ADR 0036 : l'unité du dosage suit le produit fini
        application: application?.family?.label ?? application?.label,
        lang,
      }),
    }),
  };
}

// ADR 0016 : l'offre d'échantillon, dès que la référence et les 4 réponses
// sont connues
const offerOf = (row: ProjectRow, lang: Lang = 'fr') =>
  row.selected_product_id && isComplete(row.qualification)
    ? offerFor(
        row.client_id,
        row.selected_product_id,
        row.qualification!,
        row.id,
        lang,
      )
    : Promise.resolve(undefined);

const badRequest = (res: Response, error: string) =>
  res.status(400).json({ error });
const notFound = (res: Response) =>
  res.status(404).json({ error: 'Projet inconnu pour ce client' });

function parseBrief(body: unknown):
  | {
      brief: string;
      universe?: Universe;
      application?: string;
      qualification?: unknown;
    }
  | string {
  const { brief, universe, application, qualification } = (body ??
    {}) as Record<string, unknown>;
  if (typeof brief !== 'string' || brief.trim().length < 10) {
    return 'Brief manquant (10 caractères au minimum)';
  }
  if (universe !== undefined && !UNIVERSES.includes(universe as Universe)) {
    return 'Univers inconnu (fragrance ou flavor)';
  }
  if (
    application !== undefined &&
    (typeof application !== 'string' || application.trim().length > 80)
  ) {
    return 'Produit invalide (80 caractères au plus)';
  }
  return {
    brief: brief.trim(),
    universe: universe as Universe | undefined,
    application: (application as string | undefined)?.trim() || undefined,
    qualification,
  };
}

// Un cran de 1 à 5 par curseur (un ancien niveau est encore accepté), et
// au plus 8 notes nommées, de 1 à 5 chacune
function parseAdjustments(value: unknown): Adjustments | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const result: Adjustments = {};
  for (const [key, level] of Object.entries(value)) {
    if (key === 'notes') {
      if (typeof level !== 'object' || level === null) return undefined;
      const entries = Object.entries(level);
      if (
        entries.length > 8 ||
        entries.some(
          ([name, cran]) => !name.trim() || name.length > 80 || !isLevel(cran),
        )
      ) {
        return undefined;
      }
      result.notes = Object.fromEntries(entries) as Record<string, number>;
      continue;
    }
    if (!SLIDERS.includes(key as SliderKey)) return undefined;
    const index = levelIndexOf(key as SliderKey, level);
    if (index === undefined) return undefined;
    result[key as SliderKey] = index + 1;
  }
  return result;
}

// Nom par défaut d'un projet : le début du brief, coupé sur un mot
function nameFromBrief(brief: string): string {
  if (brief.length <= 48) return brief;
  return `${brief.slice(0, 48).replace(/\s+\S*$/, '')}…`;
}

// SIMULATION DE DÉMO : le prototype n'a pas de logistique. Quelques secondes
// après la commande d'un échantillon, le projet passe tout seul de
// « échantillon en préparation » à « expédié », pour que la frise de l'écran 4
// avance pendant la démonstration. Délai : DEMO_SHIPPING_DELAY_MS (0 = jamais).
// En production, ce changement viendrait du système de commande de Givaudan.
function simulateShipping(projectId: string, clientId: string) {
  if (config.demoShippingDelayMs <= 0) return;
  setTimeout(() => {
    db.query(
      `UPDATE projects SET status = 'shipped', updated_at = now()
       WHERE id = $1 AND client_id = $2 AND status = 'sample_preparing'`,
      [projectId, clientId],
    ).catch((error) => console.error('Simulation expédition :', error));
  }, config.demoShippingDelayMs).unref();
}

export const projects = Router();

projects.get('/', async (_req, res) => {
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.status, p.updated_at AS "updatedAt", p.universe,
            pr.name AS "productName",
            (SELECT max(version) FROM sample_versions v
             WHERE v.project_id = p.id) AS version
     FROM projects p LEFT JOIN products pr ON pr.id = p.selected_product_id
     WHERE p.client_id = $1 ORDER BY p.updated_at DESC`,
    [clientOf(res).id],
  );
  // Un champ vide n'est pas renvoyé (schéma ProjectSummary facultatif)
  res.json(
    rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([, value]) => value !== null),
      ),
    ),
  );
});

projects.post('/', async (req, res) => {
  const parsed = parseBrief(req.body);
  if (typeof parsed === 'string') return badRequest(res, parsed);
  const universe = parsed.universe ?? guessUniverse(parsed.brief);

  // Réponses déjà données dans la conversation : enregistrées dès la
  // création, pour la compatibilité et le radar
  let qualification: Qualification | null = null;
  if (parsed.qualification !== undefined) {
    const answers = parseQualification(parsed.qualification, universe);
    if (!answers) return badRequest(res, 'Réponse inconnue');
    qualification = answers;
  }
  // ADR 0030 : le résultat de la conversation du pack limite le classement à
  // ses références
  const outcome = outcomeFor({
    universe,
    brief: parsed.brief,
    application: parsed.application,
    qualification,
  });
  const { propositions, search } = await buildPropositions(
    clientOf(res),
    parsed.brief,
    universe,
    langOf(res),
    resultIds(outcome),
    { application: parsed.application, qualification },
  );
  if (propositions.length === 0) {
    return res.status(502).json({ error: 'Aucune proposition exploitable' });
  }
  const { rows } = await db.query(
    `INSERT INTO projects
       (client_id, name, universe, brief, propositions, application,
        qualification)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb) RETURNING ${COLUMNS}`,
    [
      clientOf(res).id,
      nameFromBrief(parsed.brief),
      universe,
      parsed.brief,
      JSON.stringify(propositions),
      parsed.application ?? null,
      qualification && JSON.stringify(qualification),
    ],
  );
  const created: ProjectRow = rows[0];
  await recordEvent(created.id, 'created', {
    universe,
    application: applicationOf(needOf(created))?.label ?? null,
  });
  await recordShown(created);
  // La source de la recherche n'est pas enregistrée : elle accompagne la
  // réponse de la requête qui l'a lancée, pour que le chat la précise
  res
    .status(201)
    .json({ ...(await toProject(created, langOf(res))), dataSearch: search });
});

projects.get('/:id', async (req, res) => {
  const project = await findProject(clientOf(res).id, req.params.id);
  if (!project) return notFound(res);
  res.json(await toProject(project, langOf(res)));
});

// Réglages et réponses modifiables : brouillon, brief validé, et demande à
// un expert pas encore reprise (#78). Une fois l'échantillon commandé, figés.
const EDITABLE = ['draft', 'brief_validated', 'expert_requested'];

projects.patch('/:id', async (req, res) => {
  const clientId = clientOf(res).id;
  const project = await findProject(clientId, req.params.id);
  if (!project) return notFound(res);

  const body = (req.body ?? {}) as Record<string, unknown>;
  const params: unknown[] = [project.id, clientId, project.status];
  const updates: string[] = [];
  const set = (column: string, value: unknown, cast = '') => {
    params.push(value);
    updates.push(`${column} = $${params.length}${cast}`);
  };

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return badRequest(res, 'Nom de projet vide');
    }
    set('name', body.name.trim().slice(0, 120));
  }

  let selected = project.selected_product_id;
  if (body.selectedProductId !== undefined) {
    const id = body.selectedProductId;
    if (!project.propositions.some((p) => p.productId === id)) {
      return badRequest(res, 'Référence absente des propositions');
    }
    if (id !== selected) {
      if (project.status !== 'draft') {
        return badRequest(
          res,
          'La référence est figée une fois le brief validé',
        );
      }
      selected = id as string;
      set('selected_product_id', selected);
      // ADR 0020 : la confirmation portait sur l'ancienne référence
      set('recommendation_confirmed_at', null);
    }
  }

  if (body.adjustments !== undefined) {
    const adjustments = parseAdjustments(body.adjustments);
    if (!adjustments) return badRequest(res, 'Réglages invalides');
    // #78 : tant qu'aucun expert n'a repris la demande, le client l'ajuste
    if (!EDITABLE.includes(project.status)) {
      return badRequest(
        res,
        "Les réglages sont figés une fois l'étape suivante choisie",
      );
    }
    // Les anciens niveaux enregistrés passent en crans ; les notes envoyées
    // remplacent les précédentes
    set(
      'adjustments',
      JSON.stringify({ ...adjustmentsIn(project.adjustments), ...adjustments }),
      '::jsonb',
    );
  }

  let qualification = project.qualification;
  if (body.qualification !== undefined) {
    const answers = parseQualification(body.qualification, project.universe);
    if (!answers) return badRequest(res, 'Réponse inconnue');
    if (!EDITABLE.includes(project.status)) {
      return badRequest(
        res,
        "Les réponses sont figées une fois l'étape suivante choisie",
      );
    }
    qualification = { ...qualification, ...answers };
    set('qualification', JSON.stringify(qualification), '::jsonb');
  }

  // Seule transition permise ici : draft → brief_validated
  if (body.status !== undefined) {
    if (
      body.status !== 'brief_validated' ||
      !['draft', 'brief_validated'].includes(project.status)
    ) {
      return badRequest(res, 'Transition de statut interdite');
    }
    if (!selected) {
      return badRequest(
        res,
        'Choisissez une référence avant de valider le brief',
      );
    }
    if (!isComplete(qualification)) {
      return badRequest(
        res,
        'Répondez aux questions sur votre projet avant de valider le brief',
      );
    }
    if (project.status === 'draft') set('status', 'brief_validated');
  }

  if (updates.length === 0)
    return res.json(await toProject(project, langOf(res)));
  const { rows } = await db.query(
    `UPDATE projects SET ${updates.join(', ')}, updated_at = now()
     WHERE id = $1 AND client_id = $2 AND status = $3 RETURNING ${COLUMNS}`,
    params,
  );
  if (rows.length === 0) {
    return badRequest(res, 'Le projet a changé entre-temps, rechargez-le');
  }
  // De nouvelles réponses peuvent rendre le besoin non couvert
  if (body.qualification !== undefined) await trackCompatibility(rows[0]);
  res.json(await toProject(rows[0], langOf(res)));
});

projects.post('/:id/propositions', async (req, res) => {
  const clientId = clientOf(res).id;
  const project = await findProject(clientId, req.params.id);
  if (!project) return notFound(res);

  const parsed = parseBrief(req.body);
  if (typeof parsed === 'string') return badRequest(res, parsed);
  if (project.status !== 'draft') {
    return badRequest(res, 'Le brief est déjà validé');
  }
  const universe = parsed.universe ?? guessUniverse(parsed.brief);

  // Les réponses aux questions restent, sauf si l'univers change (les
  // questions en dépendent) ; celles de la nouvelle conversation s'y ajoutent
  let qualification: Qualification | null =
    universe === project.universe ? project.qualification : null;
  if (parsed.qualification !== undefined) {
    const answers = parseQualification(parsed.qualification, universe);
    if (!answers) return badRequest(res, 'Réponse inconnue');
    qualification = { ...qualification, ...answers };
  }
  const application = parsed.application ?? project.application;
  // ADR 0030 : comme à la création, le résultat du pack limite le classement
  const outcome = outcomeFor({
    universe,
    brief: parsed.brief,
    application,
    qualification,
  });
  const { propositions, search } = await buildPropositions(
    clientOf(res),
    parsed.brief,
    universe,
    langOf(res),
    resultIds(outcome),
    { application, qualification },
  );
  if (propositions.length === 0) {
    return res.status(502).json({ error: 'Aucune proposition exploitable' });
  }
  // Nouvelles propositions : le choix et les réglages précédents tombent. Le
  // nom suit le brief tant que le client ne l'a pas personnalisé.
  const name =
    project.name === nameFromBrief(project.brief)
      ? nameFromBrief(parsed.brief)
      : project.name;
  const { rows } = await db.query(
    `UPDATE projects
     SET name = $3, universe = $4, brief = $5, propositions = $6::jsonb,
         selected_product_id = NULL, adjustments = NULL,
         qualification = $8::jsonb,
         application = COALESCE($7, application),
         recommendation_confirmed_at = NULL,
         updated_at = now()
     WHERE id = $1 AND client_id = $2 AND status = 'draft' RETURNING ${COLUMNS}`,
    [
      project.id,
      clientId,
      name,
      universe,
      parsed.brief,
      JSON.stringify(propositions),
      parsed.application ?? null,
      qualification && JSON.stringify(qualification),
    ],
  );
  if (rows.length === 0) return badRequest(res, 'Le brief est déjà validé');
  await recordShown(rows[0]);
  res.json({ ...(await toProject(rows[0], langOf(res))), dataSearch: search });
});

// ADR 0020 : le client confirme que la recommandation correspond à son
// besoin, avant de demander l'échantillon. Pas exigé par next-step : sans
// confirmation, le projet ne compte pas dans la North Star.
projects.post('/:id/confirm-recommendation', async (req, res) => {
  const clientId = clientOf(res).id;
  const project = await findProject(clientId, req.params.id);
  if (!project) return notFound(res);
  if (!project.selected_product_id) {
    return badRequest(res, 'Choisissez une référence avant de la confirmer');
  }
  if (
    !['draft', 'brief_validated', 'expert_requested'].includes(project.status)
  ) {
    return badRequest(
      res,
      "L'échantillon est déjà demandé : il n'y a plus de recommandation à confirmer",
    );
  }
  // Rejouer la confirmation ne change pas son horodatage
  if (project.recommendation_confirmed_at) {
    return res.json(await toProject(project, langOf(res)));
  }
  const { rows } = await db.query(
    `UPDATE projects SET recommendation_confirmed_at = now(), updated_at = now()
     WHERE id = $1 AND client_id = $2 AND status = $3
       AND selected_product_id = $4 AND recommendation_confirmed_at IS NULL
     RETURNING ${COLUMNS}`,
    [project.id, clientId, project.status, project.selected_product_id],
  );
  if (rows.length === 0) {
    return badRequest(res, 'Le projet a changé entre-temps, rechargez-le');
  }
  await recordEvent(project.id, 'recommendation_confirmed', {
    productId: project.selected_product_id,
  });
  res.json(await toProject(rows[0], langOf(res)));
});

projects.post('/:id/next-step', async (req, res) => {
  const clientId = clientOf(res).id;
  const choice = (req.body ?? {}).choice;
  if (choice !== 'sample' && choice !== 'expert') {
    return badRequest(res, 'Choix inconnu (sample ou expert)');
  }
  const project = await findProject(clientId, req.params.id);
  if (!project) return notFound(res);
  if (project.status === 'draft') {
    // ADR 0020 : sans référence compatible, l'expert passe en premier, dès
    // le brouillon
    const unmet =
      choice === 'expert' &&
      !(await compatibilityOf(project)).summary.hasCompatibleReference;
    if (!unmet) return badRequest(res, 'Brief pas encore validé');
  }

  const target = choice === 'sample' ? 'sample_preparing' : 'expert_requested';
  // Rejouer le même choix ne change rien ; commander l'échantillon après avoir
  // demandé un expert reste possible, pas l'inverse.
  const sampleOrdered = [
    'sample_preparing',
    'shipped',
    'testing',
    'validated',
    'ordered',
  ];
  const alreadyDone =
    choice === 'sample'
      ? sampleOrdered.includes(project.status)
      : project.status === 'expert_requested';
  if (alreadyDone) return res.json(await toProject(project, langOf(res)));
  if (
    choice === 'expert' &&
    !['draft', 'brief_validated'].includes(project.status)
  ) {
    return badRequest(res, "L'échantillon est déjà commandé");
  }

  // ADR 0016 : l'échantillon n'est commandable en ligne que si le projet est
  // qualifié et que la référence est autorisée sur le marché visé
  let terms: 'free' | 'paid' | null = null;
  if (choice === 'sample') {
    const offer = await offerOf(project, langOf(res));
    if (!offer) {
      return badRequest(res, 'Répondez aux questions sur votre projet');
    }
    if (offer.decision === 'expert') {
      return badRequest(res, offer.reasons[0]);
    }
    terms = offer.decision;
  }

  // La commande de l'échantillon ouvre la V1, dans la même requête
  const { rows } = await db.query(
    `WITH updated AS (
       UPDATE projects
       SET status = $3,
           sample_terms = COALESCE($5, sample_terms),
           estimated_delivery = CASE WHEN $3 = 'sample_preparing'
             THEN CURRENT_DATE + 7 ELSE estimated_delivery END,
           updated_at = now()
       WHERE id = $1 AND client_id = $2 AND status = $4 RETURNING *
     ), first_version AS (
       INSERT INTO sample_versions (project_id, version)
       SELECT id, 1 FROM updated WHERE status = 'sample_preparing'
       ON CONFLICT DO NOTHING
     )
     SELECT ${COLUMNS} FROM updated`,
    [project.id, clientId, target, project.status, terms],
  );
  if (rows.length === 0) {
    return badRequest(res, 'Le projet a changé entre-temps, rechargez-le');
  }
  if (choice === 'sample') {
    await recordEvent(project.id, 'sample_requested', { terms });
    simulateShipping(project.id, clientId);
  } else {
    await recordEvent(project.id, 'expert_requested', {
      from: project.status === 'draft' ? 'propositions' : 'echantillon',
    });
  }
  res.json(await toProject(rows[0], langOf(res)));
});

// Retour après test : le client note la version reçue, puis la valide ou
// demande une modification, qui ouvre la version suivante (préparée en
// RECTIFICATION_DAYS jours, payante à partir de la V4).
projects.post('/:id/feedback', async (req, res) => {
  const clientId = clientOf(res).id;
  const feedback = parseFeedback(req.body);
  if (typeof feedback === 'string') return badRequest(res, feedback);
  const project = await findProject(clientId, req.params.id);
  if (!project) return notFound(res);
  if (!['shipped', 'testing'].includes(project.status)) {
    return badRequest(
      res,
      project.status === 'validated' || project.status === 'ordered'
        ? 'Cette version est déjà validée'
        : "Vous pourrez donner votre avis quand l'échantillon sera arrivé",
    );
  }

  const next = feedback.decision === 'modify';
  const versions = await loadVersions(project.id);
  const { rows } = await db.query(
    `WITH current_version AS (
       UPDATE sample_versions v
       SET score = $3, comment = NULLIF($4, ''), decision = $5,
           answered_at = now()
       FROM projects p
       WHERE v.project_id = p.id AND p.id = $1 AND p.client_id = $2
         AND p.status = $6 AND v.decision IS NULL
         AND v.version = (SELECT max(version) FROM sample_versions
                          WHERE project_id = p.id)
       RETURNING v.version
     ), next_version AS (
       INSERT INTO sample_versions (project_id, version, fee)
       SELECT $1, version + 1, $7 FROM current_version WHERE $5 = 'modify'
     ), updated AS (
       UPDATE projects
       SET status = CASE WHEN $5 = 'modify' THEN 'sample_preparing'
                         ELSE 'validated' END,
           estimated_delivery = CASE WHEN $5 = 'modify'
             THEN CURRENT_DATE + $8::int ELSE estimated_delivery END,
           updated_at = now()
       WHERE id = $1 AND client_id = $2 AND status = $6
         AND EXISTS (SELECT 1 FROM current_version)
       RETURNING *
     )
     SELECT ${COLUMNS} FROM updated`,
    [
      project.id,
      clientId,
      feedback.score,
      feedback.comment,
      feedback.decision,
      project.status,
      feeFor(versions.length + 1),
      RECTIFICATION_DAYS,
    ],
  );
  if (rows.length === 0) {
    return badRequest(res, 'Le projet a changé entre-temps, rechargez-le');
  }
  await recordEvent(project.id, 'sample_feedback', {
    version: versions.at(-1)?.version ?? null,
    score: feedback.score,
    decision: feedback.decision,
  });
  if (next) simulateShipping(project.id, clientId);
  res.json(await toProject(rows[0], langOf(res)));
});
