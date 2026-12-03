# 0033. Le brief pré-remplit les questions du pack Data

- Statut : acceptée
- Date : 2026-12-03
- Décideurs : Bryan (tech), équipe Data (#108)

## Contexte

- **La conversation du pack ([0030](0030-questions-du-pack-data-dans-la-conversation.md)) ne lit pas le brief.** L'ADR 0030 l'acceptait parmi ses conséquences négatives : « une contrainte déjà écrite dans le brief est reposée ».
- **Les tests du 3 décembre** (`equipe10/docs/TESTS_COMPREHENSION.md`) l'ont relevé. Avec « … une boisson protéinée pasteurisée, avec un masquant pour l'arrière-goût de protéine », le chat reposait la question du masquant et celle du procédé.
- **Le pack 1.2, puis 1.3, livre `conversation.brief_cues`** : 69 règles (clé, valeur, motif, univers) et une table d'ingrédients par famille, en français, anglais et allemand. Leur implémentation de référence est `apply_brief_cues` (`agent.py`), décrite dans `docs/PACK_TECH.md`.
- **Le chemin de l'arbre précompilé est fixe.** Une orientation expert peut arriver avant une question à laquelle le brief répond. Exemple : « un arôme vanille pour un yaourt bio sans lactose ». L'expert tombe sur « sans lait », avant la certification « bio ». Ses alternatives, Vanille Bourbon Crème (avec lait) et Mangue Passion (pas bio), contredisent alors le brief.

## Options

1. **L'API applique les règles, le navigateur enregistre les réponses retenues (retenue).**
2. **Le navigateur applique les règles :** il faudrait lui envoyer le pack (8,7 Mo) ou une copie des règles, une seconde source à tenir à jour.
3. **Appeler `POST /agent/next` du service Data :** sa propre lecture du brief, mais la démo doit marcher service coupé (ADR [0027](0027-pack-de-donnees-data-embarque.md) et [0028](0028-service-data-par-tunnel-ngrok-pour-la-demo.md)).

## Décision

Nous choisissons l'option 1.

**La lecture du brief** (`api/src/brief-cues.ts`) fait le même calcul que `apply_brief_cues` :

- le texte est mis en minuscules, sans accents ;
- pour chaque clé, la première règle de l'univers dont le motif trouve une correspondance donne la réponse ;
- sans règle pour le profil, les ingrédients cités le donnent, s'ils ne désignent qu'une famille.

**Dans la conversation**

- `POST /api/conversation` reçoit aussi `brief`. L'API rejoue la conversation avec ces réponses :
  - une réponse du client l'emporte toujours ;
  - une réponse lue qui n'est pas une option de la question est ignorée, et la question est posée. Par exemple, « fraîche » donne le profil Frais, qu'aucune fragrance de lessive n'a.
- Les réponses lues qui ont servi sur le chemin reviennent dans `fromBrief`, avec leur libellé dans les trois langues. Le navigateur :
  - les ajoute aux réponses du client, sans les écraser ;
  - les enregistre dans `qualification` à la création du projet, comme les autres (pas de migration) ;
  - les redit au client : « Votre brief répond déjà à 2 questions : oui : ajouter un masquant à l'échantillon ; traitement thermique (pasteurisation, UHT). »
- À la relecture d'un projet, les étapes lues dans le brief sont signalées (`fromBrief`) et redites de la même façon.

**Les alternatives d'expert :** une alternative qui ne tient pas une contrainte écrite dans le brief et non atteinte sur le chemin n'est pas proposée. Seules la certification et les allergènes se vérifient, sur les codes de la fiche du pack (`certification_codes`, `food_allergens_eu`, `fragrance_allergens_eu`).

**« Je ne sais pas encore »**, nouvelle réponse du pack 1.3 à la question du masquant, s'affiche telle que le pack la traduit.

## Conséquences

- Positives :
  - plus de question reposée quand le brief y répond, dans les trois langues : la reformulation (« qui cache le goût de la protéine ») et l'anglais donnent les mêmes réponses que le français ;
  - les réponses sont celles de l'agent de l'équipe Data, qui applique les mêmes règles ;
  - le client voit ce qui a été compris.
- Négatives, à accepter :
  - les règles lisent des mots : une lecture erronée ne se corrige pas dans le chat, il faut recommencer la conversation ;
  - l'ordre des questions de l'arbre précompilé ne change pas. Une contrainte du brief qu'aucune étape n'atteint sert seulement à écarter des alternatives. Pour « un yaourt bio sans lactose », l'agent Data en direct propose Pêche Abricot en alternative. L'arbre n'en propose plus aucune, puisque les deux siennes contredisent le brief.
- Précise l'[ADR 0030](0030-questions-du-pack-data-dans-la-conversation.md) : la conséquence négative « une contrainte déjà écrite dans le brief est reposée » est levée.
