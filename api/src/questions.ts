// Route des questions du pack Data (ADR 0030, #86) : l'étape suivante de la
// conversation, dans les trois langues, pour que les messages du chat se
// retraduisent quand le client change de langue (ADR 0025)
import { Router } from 'express';
import { briefAnswers } from './brief-cues.js';
import { type Universe, UNIVERSES } from './catalogue.js';
import { applicationOf } from './compatibility.js';
import { nextStep } from './conversation.js';

export const questions = Router();

questions.post('/', (req, res) => {
  const { universe, application, answers, brief } = (req.body ?? {}) as Record<
    string,
    unknown
  >;
  if (!UNIVERSES.includes(universe as Universe)) {
    res.status(400).json({ error: 'Univers inconnu (fragrance ou flavor)' });
    return;
  }
  if (
    application !== undefined &&
    (typeof application !== 'string' || application.trim().length > 80)
  ) {
    res.status(400).json({ error: 'Produit invalide (80 caractères au plus)' });
    return;
  }
  if (
    brief !== undefined &&
    (typeof brief !== 'string' || brief.length > 2000)
  ) {
    res.status(400).json({ error: 'Brief invalide (2000 caractères au plus)' });
    return;
  }
  if (
    typeof answers !== 'object' ||
    answers === null ||
    Object.values(answers).some((value) => typeof value !== 'string')
  ) {
    res.status(400).json({ error: 'Réponse inconnue' });
    return;
  }
  // Le produit fini est la famille de l'application, comme pour le projet ;
  // sans famille, le produit lui-même (« Autre », « autre:chips », ADR 0034)
  const family =
    applicationOf({
      universe: universe as Universe,
      brief: '',
      application: application as string | undefined,
    })?.family?.label ?? (application as string | undefined);
  // ADR 0033 : ce que le brief dit déjà ne sera pas redemandé
  const step = nextStep(
    universe as Universe,
    family,
    answers as Record<string, string>,
    brief ? briefAnswers(brief as string, universe as Universe) : {},
  );
  if (step.invalid) {
    res.status(400).json({ error: 'Réponse inconnue' });
    return;
  }
  res.json({ node: step.node, fromBrief: step.fromBrief });
});
