// Notifications proactives du tableau de bord (pistes 04 et 06 de l'énoncé :
// « notifications proactives », « recommandations à partir de l'historique »).
// Tout est déduit des projets et des commandes du client, déjà filtrés par
// l'API (ADR 0011) : pas de nouvel appel, pas de donnée d'un autre client.
import type { Order, ProjectSummary } from './api';
import { t } from './i18n';
import { formatDate, formatKg } from './labels';

export type Alert = {
  // action : le client a quelque chose à faire ; warning : un écart à
  // signaler ; info : simple rappel
  tone: 'action' | 'warning' | 'info';
  title: string;
  text: string;
  // Clé de tri : la plus urgente d'abord
  rank: number;
  projectId?: string;
  reorder?: { order: Order; quantityKg: number };
};

const DAY = 24 * 60 * 60 * 1000;
const day = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).getTime();
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

// Délai au-delà duquel un réassort prévu n'est plus qu'un rappel
const REORDER_HORIZON_DAYS = 45;

// Un nom de projet tronqué finit déjà par « … » : pas de point en plus
const sentence = (text: string) => (/[.…!?]$/.test(text) ? text : `${text}.`);

function projectAlert(project: ProjectSummary): Alert | null {
  const name = sentence(project.name);
  const about = [project.productName, project.version && `V${project.version}`]
    .filter(Boolean)
    .join(' · ');
  const base = { projectId: project.id };
  switch (project.status) {
    case 'testing':
      return {
        ...base,
        tone: 'action',
        rank: 1,
        title: t('Votre avis sur la V{version} est attendu', {
          version: project.version ?? 1,
        }),
        text: t(
          '{project} · {about}. Votre note décide de la suite : valider ou demander une nouvelle version.',
          { project: project.name, about },
        ),
      };
    case 'validated':
      return {
        ...base,
        tone: 'action',
        rank: 1,
        title: t('Version validée : vous pouvez commander'),
        text: t(
          '{project} · {about}. Le devis se calcule en direct, remises de volume comprises.',
          { project: project.name, about },
        ),
      };
    case 'brief_validated':
      return {
        ...base,
        tone: 'action',
        rank: 2,
        title: t('Brief validé : choisissez la suite'),
        text: t(
          "{project} Échantillon ou échange avec un expert : il ne reste qu'un clic.",
          { project: name },
        ),
      };
    case 'shipped':
      return {
        ...base,
        tone: 'info',
        rank: 4,
        title: t('Échantillon V{version} expédié', {
          version: project.version ?? 1,
        }),
        text: t(
          '{project} Dès réception, testez-le dans votre produit puis donnez votre avis.',
          { project: name },
        ),
      };
    default:
      return null;
  }
}

// Commande non livrée dont la date estimée est passée
export const isLate = (order: Order, today = Date.now()): boolean =>
  order.status !== 'delivered' &&
  order.status !== 'cancelled' &&
  Boolean(order.estimatedDelivery) &&
  day(order.estimatedDelivery) < today;

function orderAlert(order: Order, today: number): Alert | null {
  if (order.status === 'delivered' || order.status === 'cancelled') return null;
  if (!order.estimatedDelivery) return null;
  const due = day(order.estimatedDelivery);
  const label = `${order.product.name} ${order.product.reference} · ${formatKg(order.quantityKg)}`;
  if (isLate(order, today)) {
    return {
      tone: 'warning',
      rank: 0,
      title: t('Commande {id} : livraison prévue le {date} dépassée', {
        id: order.id,
        date: formatDate(order.estimatedDelivery),
      }),
      text: t(
        '{order}. Votre chef de projet a été prévenu et vous confirme une nouvelle date sous 48 h ouvrées.',
        { order: label },
      ),
    };
  }
  if (due - today <= 14 * DAY) {
    return {
      tone: 'info',
      rank: 3,
      title: t('Commande {id} : livraison prévue le {date}', {
        id: order.id,
        date: formatDate(order.estimatedDelivery),
      }),
      text: label,
    };
  }
  return null;
}

// Réassort prévu : une référence commandée au moins deux fois l'est à peu
// près au même rythme. On annonce la prochaine date et la quantité moyenne,
// sans rien commander à la place du client.
function reorderAlerts(orders: Order[], today: number): Alert[] {
  const byProduct = new Map<string, Order[]>();
  for (const order of orders) {
    if (order.status === 'cancelled' || !order.reorderable) continue;
    const list = byProduct.get(order.product.id) ?? [];
    list.push(order);
    byProduct.set(order.product.id, list);
  }
  const alerts: Alert[] = [];
  for (const list of byProduct.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => day(a.orderedAt) - day(b.orderedAt));
    const first = day(list[0].orderedAt);
    const last = list.at(-1)!;
    const every = (day(last.orderedAt) - first) / (list.length - 1);
    if (every < 7 * DAY) continue;
    const next = day(last.orderedAt) + every;
    const quantityKg =
      Math.round(
        list.reduce((sum, order) => sum + order.quantityKg, 0) /
          list.length /
          10,
      ) * 10;
    const soon = next - today <= REORDER_HORIZON_DAYS * DAY;
    const product = `${last.product.name} ${last.product.reference}`;
    alerts.push({
      tone: soon ? 'action' : 'info',
      rank: soon ? 2 : 5,
      title:
        next < today
          ? t('Réassort de {product} : la date habituelle est passée', {
              product,
            })
          : t('Prochain réassort de {product} vers le {date}', {
              product,
              date: formatDate(isoDay(next)),
            }),
      text: t(
        "Vous en commandez environ tous les {days} jours ({count} commandes, {quantity} en moyenne). Préparez-le à l'avance pour garder le même délai.",
        {
          days: Math.round(every / DAY),
          count: list.length,
          quantity: formatKg(quantityKg),
        },
      ),
      reorder: { order: last, quantityKg },
    });
  }
  return alerts;
}

export function alertsFor(
  projects: ProjectSummary[],
  orders: Order[],
  now = Date.now(),
): Alert[] {
  return [
    ...orders.map((order) => orderAlert(order, now)),
    ...reorderAlerts(orders, now),
    ...projects.map(projectAlert),
  ]
    .filter((alert): alert is Alert => alert !== null)
    .sort((a, b) => a.rank - b.rank);
}

// Le nombre affiché sur « Tableau de bord » : ce qui demande une action ou
// signale un écart
export const pendingCount = (alerts: Alert[]): number =>
  alerts.filter((alert) => alert.tone !== 'info').length;
