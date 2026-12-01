# 0023. Pas de LLM côté Tech à ce stade : le classement explique les références, Ollama reste un outil de test

- Statut : acceptée
- Date : 2026-12-01
- Décideurs : Bryan (tech)

## Contexte

[0013](0013-assistant-local-ollama.md) fait rédiger par un LLM local (Ollama, `llama3.2:1b`) la phrase « Pourquoi cette référence ? » de chaque proposition. Il faut donc Ollama sur chaque poste et sur tout serveur de démonstration, et compter de 10 à 30 s par brief sans GPU.

Décision de l'équipe du 2026-12-01 : à ce stade du projet, l'application n'a pas besoin de LLM local. Seule compte la communication avec le service Data ([0008](0008-integration-du-service-data.md), [0022](0022-service-data-heberge-sur-modal.md)), sans autre LLM externe. Ollama ne sert qu'aux tests.

Vérifications du même jour, avec l'API sans LLM (`AI_BASE_URL` vide), reliée au service Data sur Modal :

- **Où sert le LLM :** seul `api/src/assistant.ts` appelle un LLM, et seulement pour cette phrase.
  - La compréhension du brief (« Votre idée ») est du code du front.
  - Le classement, la compatibilité, le radar et les KPI sont calculés par l'API ou par le service Data.
- **Parcours de Léa :**
  - son brief est traité en 0,8 s, classé par la recherche Data ;
  - la relance « plutôt pour une gamme bio » est traitée en 0,6 s et signale le besoin non couvert (certification) ;
  - le score passe de 67 à 100 à l'affinage ;
  - elle confirme la recommandation, puis l'échantillon est demandé.
- **Parcours de Marc :** son brief est traité en 0,5 s ; le besoin n'est pas couvert (allergènes) et l'expert est demandé.
- **« Actualiser » :** le pipeline Data répond en 0,8 s. Léa compte dans la North Star, et le besoin de Marc apparaît dans la carte de chaleur.
- **La phrase de repli** ([0012](0012-repli-propositions-figees.md)) est la même pour les trois cartes : « Référence du catalogue conçue pour l'application « … », la plus proche de votre besoin ». Elle dit « la plus proche » même de la troisième.

## Options

1. **Garder Ollama par défaut (0013) :** des explications rédigées, mais un prérequis sur chaque poste et chaque serveur, et de 10 à 30 s d'attente par brief.
2. **Un fournisseur de LLM dans le cloud :** rapide, mais le texte des briefs part chez un tiers. C'est contraire à la décision de l'équipe, et interdit avec de vraies données client (`AGENTS.md`).
3. **Le LLM de l'équipe Data (`qwen2.5:3b` sur Modal) :** meilleur que `llama3.2:1b`, mais il n'est exposé que par `/ask`, dont le format ne convient pas ([0008](0008-integration-du-service-data.md)). Il faudrait une route compatible `/chat/completions` côté Data, consommer leurs crédits et subir le réveil à froid.
4. **Pas de LLM côté Tech : la phrase est construite à partir du classement, Ollama reste branchable pour les tests (retenue).**

## Décision

Nous choisissons l'option 4. Elle remplace la partie LLM de [0013](0013-assistant-local-ollama.md), ainsi que [0015](0015-une-explication-par-appel.md), restée au statut proposé. Le classement de 0013 ne change pas.

- `AI_BASE_URL` est vide par défaut (`api/.env.example`). L'API n'appelle alors aucun LLM et ne le chauffe pas au démarrage.
- « Pourquoi cette référence ? » est construite par `explainRanking` (`api/src/ranking.ts`), à partir de ce que le classement calcule déjà, en une ou deux phrases vérifiables :
  - le rang de la fiche dans la recherche du service Data : « en tête », « en 2e position »… ;
  - les mots du brief que la fiche reprend (même racine), trois au plus. Les synonymes comptent dans le score mais ne sont pas cités, car la fiche ne contient pas le mot du client. Un mot nié (« sans sucre », « zéro alcool », « peu d'allergènes ») n'est jamais cité ;
  - les applications prévues par la fiche.
- Sans rang dans la recherche ni mot repris, la carte garde le texte de la fiche ([0012](0012-repli-propositions-figees.md)).
- Pour les tests, `AI_BASE_URL`, `AI_MODEL` et `AI_API_KEY` branchent n'importe quel service compatible `/chat/completions`, Ollama compris. Une phrase valable du LLM remplace alors celle du classement, comme avant.

## Conséquences

- Positives :
  - aucun prérequis d'IA sur les postes ni sur un serveur : un déploiement n'a besoin que de l'image Docker, de PostgreSQL et du service Data ;
  - le brief est traité en moins d'une seconde au lieu de 10 à 30 s ;
  - chaque phrase est vraie et vérifiable, et différente pour chaque carte ;
  - aucune donnée ne part vers un LLM autre que celui de l'équipe Data.
- Négatives, à accepter :
  - les phrases sont moins naturelles que celles d'un LLM ;
  - elles ne citent plus l'historique du client (0013 donnait au LLM deux commandes ou échantillons) ;
  - `assistant.ts` reste dans le code, testé seulement quand un LLM est branché.
- À revoir si :
  - l'équipe Data expose une route compatible `/chat/completions` pour son `qwen2.5:3b` : les explications reviendraient par la seule configuration, avec un nouvel ADR ;
  - Givaudan valide un LLM hébergé chez lui.
