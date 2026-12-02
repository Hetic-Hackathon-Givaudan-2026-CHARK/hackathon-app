// Messages d'erreur de l'API en anglais et en allemand (ADR 0025). Comme avec
// gettext, le message français du code sert de clé ; {nom} marque une valeur
// recopiée telle quelle. Un message absent reste en français.
import type { Lang } from './i18n.js';

export const ERRORS: Record<string, { en: string; de: string }> = {
  'Compte inconnu': { en: 'Unknown account', de: 'Unbekanntes Konto' },
  'Compte interne inconnu': {
    en: 'Unknown internal account',
    de: 'Unbekanntes internes Konto',
  },
  'Route inconnue': { en: 'Unknown route', de: 'Unbekannte Route' },
  'Pas de session': { en: 'No session', de: 'Keine Sitzung' },
  'Route réservée aux comptes clients': {
    en: 'Route reserved for client accounts',
    de: 'Route nur für Kundenkonten',
  },
  'Route réservée à l’équipe Givaudan': {
    en: 'Route reserved for the Givaudan team',
    de: 'Route nur für das Givaudan-Team',
  },
  'Projet inconnu pour ce client': {
    en: 'Unknown project for this client',
    de: 'Unbekanntes Projekt für diesen Kunden',
  },
  'Projet inconnu': { en: 'Unknown project', de: 'Unbekanntes Projekt' },
  'Aucune proposition exploitable': {
    en: 'No usable proposal',
    de: 'Kein verwertbarer Vorschlag',
  },
  'Brief manquant (10 caractères au minimum)': {
    en: 'Missing brief (at least 10 characters)',
    de: 'Briefing fehlt (mindestens 10 Zeichen)',
  },
  'Univers inconnu (fragrance ou flavor)': {
    en: 'Unknown universe (fragrance or flavor)',
    de: 'Unbekannter Bereich (fragrance oder flavor)',
  },
  'Produit invalide (80 caractères au plus)': {
    en: 'Invalid product (80 characters at most)',
    de: 'Ungültiges Produkt (höchstens 80 Zeichen)',
  },
  'Réponse inconnue': { en: 'Unknown answer', de: 'Unbekannte Antwort' },
  'Nom de projet vide': {
    en: 'Empty project name',
    de: 'Leerer Projektname',
  },
  'Référence absente des propositions': {
    en: 'This reference is not among the proposals',
    de: 'Diese Referenz ist nicht unter den Vorschlägen',
  },
  'Réglages invalides': {
    en: 'Invalid settings',
    de: 'Ungültige Einstellungen',
  },
  'Transition de statut interdite': {
    en: 'Status change not allowed',
    de: 'Statuswechsel nicht erlaubt',
  },
  'Le projet a changé entre-temps, rechargez-le': {
    en: 'The project has changed in the meantime, please reload it',
    de: 'Das Projekt hat sich inzwischen geändert, bitte neu laden',
  },
  'Le brief est déjà validé': {
    en: 'The brief has already been validated',
    de: 'Das Briefing ist bereits bestätigt',
  },
  'Choisissez une référence avant de la confirmer': {
    en: 'Choose a reference before confirming it',
    de: 'Wählen Sie eine Referenz, bevor Sie sie bestätigen',
  },
  'Choix inconnu (sample ou expert)': {
    en: 'Unknown choice (sample or expert)',
    de: 'Unbekannte Wahl (sample oder expert)',
  },
  'Brief pas encore validé': {
    en: 'Brief not validated yet',
    de: 'Briefing noch nicht bestätigt',
  },
  "L'échantillon est déjà commandé": {
    en: 'The sample has already been ordered',
    de: 'Das Muster ist bereits bestellt',
  },
  'Répondez aux questions sur votre projet': {
    en: 'Answer the questions about your project',
    de: 'Beantworten Sie die Fragen zu Ihrem Projekt',
  },
  'Répondez aux questions sur votre projet avant de valider le brief': {
    en: 'Answer the questions about your project before validating the brief',
    de: 'Beantworten Sie die Fragen zu Ihrem Projekt, bevor Sie das Briefing bestätigen',
  },
  'Note attendue : un entier de 0 à 10': {
    en: 'Expected score: a whole number from 0 to 10',
    de: 'Erwartete Note: eine ganze Zahl von 0 bis 10',
  },
  'Décision inconnue (validate ou modify)': {
    en: 'Unknown decision (validate or modify)',
    de: 'Unbekannte Entscheidung (validate oder modify)',
  },
  'Commentaire invalide': { en: 'Invalid comment', de: 'Ungültiger Kommentar' },
  "Les réglages sont figés une fois l'étape suivante choisie": {
    en: 'The settings are locked once the next step is chosen',
    de: 'Die Einstellungen sind festgelegt, sobald der nächste Schritt gewählt ist',
  },
  "Les réponses sont figées une fois l'étape suivante choisie": {
    en: 'The answers are locked once the next step is chosen',
    de: 'Die Antworten sind festgelegt, sobald der nächste Schritt gewählt ist',
  },
  'Dites ce qu’il faut changer pour préparer la version suivante': {
    en: 'Say what should change so we can prepare the next version',
    de: 'Sagen Sie, was sich ändern soll, damit wir die nächste Version vorbereiten können',
  },
  'Référence manquante': {
    en: 'Missing reference',
    de: 'Referenz fehlt',
  },
  'Quantité attendue : un nombre de kilos supérieur à 0': {
    en: 'Expected quantity: a number of kilos greater than 0',
    de: 'Erwartete Menge: eine Kilozahl größer als 0',
  },
  'Pays de livraison manquant': {
    en: 'Missing delivery country',
    de: 'Lieferland fehlt',
  },
  'Référence inconnue': { en: 'Unknown reference', de: 'Unbekannte Referenz' },
  'Référence en développement : seuls des échantillons sont possibles pour le moment':
    {
      en: 'Reference in development: only samples are possible for now',
      de: 'Referenz in Entwicklung: vorerst sind nur Muster möglich',
    },
  'Validez une version de l’échantillon avant de commander': {
    en: 'Validate a sample version before ordering',
    de: 'Bestätigen Sie eine Musterversion, bevor Sie bestellen',
  },
  'Cette référence n’est pas celle du projet': {
    en: 'This is not the project’s reference',
    de: 'Das ist nicht die Referenz des Projekts',
  },
  'Cette référence se commande à partir d’un projet validé avec un expert': {
    en: 'This reference can only be ordered from a project validated with an expert',
    de: 'Diese Referenz kann nur über ein mit einem Experten bestätigtes Projekt bestellt werden',
  },
  'Prix non disponible : un conseiller vous envoie un devis': {
    en: 'Price not available: an adviser will send you a quote',
    de: 'Preis nicht verfügbar: Ein Berater schickt Ihnen ein Angebot',
  },
  'Référence non autorisée pour une livraison en {market} (marchés : {markets})':
    {
      en: 'Reference not authorised for delivery to {market} (markets: {markets})',
      de: 'Referenz nicht für eine Lieferung nach {market} zugelassen (Märkte: {markets})',
    },
  'Commande minimale : {moq} kg': {
    en: 'Minimum order: {moq} kg',
    de: 'Mindestbestellmenge: {moq} kg',
  },
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Un message à valeurs devient une expression régulière qui les capture
const PATTERNS = Object.entries(ERRORS).map(([source, translations]) => {
  const names: string[] = [];
  const pattern = source
    .split(/\{(\w+)\}/)
    .map((part, index) => {
      if (index % 2 === 0) return escape(part);
      names.push(part);
      return '(.+?)';
    })
    .join('');
  return { pattern: new RegExp(`^${pattern}$`), names, translations };
});

export function translateError(message: string, lang: Lang): string {
  if (lang === 'fr') return message;
  for (const { pattern, names, translations } of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      return names.reduce(
        (text, name, index) => text.replace(`{${name}}`, match[index + 1]),
        translations[lang],
      );
    }
  }
  return message;
}
