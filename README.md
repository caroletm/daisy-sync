# Daisy Sync

Étude de cas Daisy, **sujet A : synchroniser sans jamais surréserver**.

Cette API synchronise les places d'un cours entre Daisy et Artisia, une
plateforme partenaire fictive.

- **En ligne :** https://daisy-sync.vercel.app/api/slots
- **Stack :** Next.js (API seule), TypeScript, Supabase (PostgreSQL), Vercel

## Comment ça marche

Daisy est la source de vérité : c'est sa base qui sait combien de places sont
vendues.

- **Daisy → Artisia :** après une vente dans Daisy, j'envoie à Artisia le nombre
  de places qu'elle peut vendre (capacité du cours − places vendues par Daisy).
- **Artisia → Daisy :** quand Artisia vend ou annule une réservation, elle me
  prévient avec un webhook, et je mets à jour ma base.

| Route | Rôle |
|---|---|
| `GET /api/slots` | Liste des créneaux |
| `POST /api/bookings` | Réserver dans Daisy |
| `POST /api/webhooks/artisia` | Recevoir les ventes et annulations d'Artisia |
| `POST /api/sync-artisia` | Réparer les écarts avec Artisia, appelée toutes les 15 minutes |
| `PATCH /api/mock-artisia/sessions/{id}` | Fausse Artisia, avec ses lenteurs et ses erreurs 500 |

| Dossier ou fichier | Contenu |
|---|---|
| `lib/` | La logique : réservations, envoi à Artisia |
| `app/api/` | Les routes |
| `db/` | Les tables, les fonctions SQL et les données de test |
| `vercel.json` | L'horaire de la tâche automatique |

## Les 4 questions

### 1. Deux clients prennent la dernière place au même instant

**Oui, mon système peut surréserver, mais seulement entre Daisy et Artisia.**

#### Deux clients dans Daisy : impossible, grâce à un verrou

*Ma première version avait un bug.* Le code TypeScript faisait trois choses à la
suite : compter les places vendues, vérifier qu'il en reste, enregistrer la
réservation. Si deux clients arrivent en même temps, les deux comptent avant que
l'autre ait enregistré : chacun voit « il reste une place », et les deux
réservent. Je l'ai reproduit en lançant 10 réservations simultanées : 13 places
vendues sur 8.

*La correction.* J'ai déplacé ces trois étapes dans une fonction PostgreSQL,
`book_seats` (dans `db/functions.sql`). Elle commence par verrouiller la ligne du
créneau (`select ... for update`) :

1. Le premier client prend le verrou. Le deuxième doit attendre.
2. La fonction compte les places, vérifie et enregistre la réservation.
3. Le verrou est libéré. Le deuxième client passe à son tour, mais le compte est
   maintenant à jour : il n'y a plus de place, il est refusé.

Même test après la correction : 8 places vendues sur 8.

*Pourquoi dans la base et pas en TypeScript ?* Vercel peut faire tourner plusieurs
exemplaires de mon application en même temps, et ils ne se parlent pas. Par
contre, ils utilisent tous la même base de données. C'est donc là qu'il faut
mettre le verrou.

*Le coût :* les réservations d'un même créneau passent une par une. Les autres
créneaux ne sont pas bloqués.

#### Un client dans Daisy, un chez Artisia : possible

Artisia confirme à son client avant de m'envoyer le webhook : je ne peux donc pas
refuser sa vente. Si la dernière place vient d'être vendue dans Daisy, 9 personnes
ont une confirmation pour 8 places. J'enregistre quand même la réservation, avec
le statut `overbooked`, pour que le problème soit visible.

Cela arrive quand l'un des deux ne connaît pas encore la dernière vente de
l'autre :

- pendant les quelques secondes où l'information circule ;
- plus longtemps si Artisia est en panne, ou si un webhook arrive en retard ou
  n'arrive jamais.

**Pas encore fait :** prévenir l'artisan. Aujourd'hui, la surréservation est
seulement enregistrée en base et écrite dans les logs.

### 2. Artisia est injoignable pendant 20 minutes

#### Pendant la panne

Les ventes dans Daisy continuent normalement. Le client reçoit sa confirmation
avant que j'appelle Artisia (avec `after`), donc il n'attend pas et ne voit pas la
panne. J'abandonne l'appel au bout de 8 secondes, car les réponses lentes
d'Artisia peuvent en prendre 6.

Le risque : Artisia continue avec l'ancien nombre de places. Par exemple, elle
croit pouvoir en vendre 6 alors qu'il n'en reste que 5.

**Ce que voit l'artisan :** rien aujourd'hui, car je n'ai pas fait d'écran. Mais
l'information est déjà dans la table `partner_sessions` :

- `last_pushed_capacity` : le dernier nombre de places accepté par Artisia ;
- `last_synced_at` : l'heure de cet envoi.

Je l'utiliserais pour afficher un message dans Daisy : « Artisia n'est pas à jour.
Dernier envoi à 14h00 : 6 places. Nombre actuel : 5. »

#### Au retour d'Artisia

**L'écart se répare tout seul.** Toutes les 15 minutes, Vercel appelle la route
`POST /api/sync-artisia`. Pour chaque créneau, elle compare le bon nombre
(capacité − ventes Daisy) avec `last_pushed_capacity` :

- s'ils sont différents, elle relance `pushCapacity` ;
- s'ils sont identiques, elle n'appelle pas Artisia. Cela économise sa limite de
  60 appels par minute.

Je l'ai testé : une vente pendant une panne simulée, puis Artisia revient. La route
envoie le bon nombre, et au passage suivant elle n'envoie plus rien.

Relancer est sans risque : j'envoie « tu peux vendre 5 places », pas « enlève une
place ». Le recevoir deux fois donne toujours 5. C'est pour cela que j'ai choisi
`PATCH` sur la capacité, et pas `POST` pour créer la réservation chez Artisia, qui
pourrait la créer en double.

**Les limites :**

- 15 minutes est le minimum sur l'offre gratuite de Vercel, qui peut aussi décaler
  le lancement. L'écart peut donc durer environ 30 minutes après la panne. En
  production, je lancerais la tâche plus souvent.
- Si Artisia a déjà vendu plus que le nouveau nombre, elle le refuse (`409`). La
  tâche ne peut pas réparer ce cas : l'erreur est écrite dans les logs, et c'est à
  l'artisan de décider.
- Les créneaux sont traités un par un. Avec beaucoup d'écarts à la fois, il
  faudrait étaler les appels pour respecter la limite d'Artisia.

**Dans l'autre sens,** si un webhook d'Artisia n'arrive jamais, il me manque une
vente. Ce n'est pas encore fait, mais la même tâche pourrait appeler
`GET /sessions` et comparer le nombre de places vendues chez Artisia (`booked`)
avec le mien. Elle signalerait l'écart à l'artisan, mais ne pourrait pas retrouver
le détail de la réservation.

### 3. Le même webhook arrive trois fois

**Il est traité une seule fois.** J'ai deux protections.

**1. Le numéro du message.** Chaque webhook a un `event_id`. Je l'enregistre dans
la table `webhook_events`, où il est unique :

- premier message : il est enregistré, puis traité ;
- deuxième et troisième : la base refuse l'`event_id`, car il existe déjà. Je ne
  fais rien et je réponds `200` avec `duplicate: true`.

Je réponds `200` et pas une erreur, sinon Artisia croirait que je n'ai rien reçu
et renverrait encore le message.

**2. Le numéro de la réservation.** `partner_booking_id` est aussi unique dans la
table `bookings`. Si deux copies du message arrivent exactement en même temps, la
réservation n'est quand même créée qu'une fois.

**Et si mon code plante au milieu du traitement ?** Le message est déjà enregistré,
donc le renvoi d'Artisia serait pris pour un doublon et la vente serait perdue.
Pour l'éviter, je remplis `processed_at` seulement quand tout est terminé. S'il est
vide, je traite le message à nouveau.

**Le coût :**

- une table en plus, qui grossit à chaque webhook. Il faudrait supprimer les vieux
  messages, par exemple après 30 jours : Artisia arrête de renvoyer au bout de
  quelques heures ;
- deux écritures de plus en base pour chaque webhook. C'est peu, et largement sous
  la limite de 5 secondes d'Artisia.

### 4. « Ne jamais surréserver » ou « ne jamais bloquer une vente » ?

**Je choisis « ne jamais surréserver ».**

Pour l'artisan, une surréservation est plus grave qu'une vente perdue. Il doit
annoncer à un client qu'il n'a pas de place, et s'il annule une réservation
Artisia, la commission n'est pas remboursée. Il perd donc de l'argent et la
confiance d'un client.

**Dans mon code :**

- **vente dans Daisy :** s'il n'y a plus de place, elle est refusée ;
- **vente chez Artisia :** je ne peux pas la refuser, car le client a déjà sa
  confirmation. Je l'enregistre en `overbooked` au lieu de la cacher.

Mon choix est donc respecté à 100 % dans Daisy, mais pas avec Artisia (voir
question 1).

**Ce que je dis à l'artisan qui a perdu une vente :**

> « Je comprends, c'est frustrant. Daisy a refusé parce que toutes les places de
> votre cours étaient vendues. Si vous pouvez accueillir une personne de plus,
> augmentez la capacité du créneau dans Daisy, et la place sera tout de suite en
> vente. Je préfère vous laisser cette décision plutôt que de vendre une place que
> vous n'avez peut-être pas. »

Modifier la capacité depuis Daisy n'est pas encore codé : il faudrait une route
qui change la capacité, puis appelle `pushCapacity`.

## Ce que je n'ai pas fait, et pourquoi

J'ai donné la priorité à la synchronisation dans les deux sens et à la
surréservation. Voici ce qui manque, du plus important au moins important :

1. **La sécurité.** Je ne vérifie pas la signature des webhooks : n'importe qui
   peut en envoyer un faux. La route `sync-artisia` n'est pas protégée non plus,
   mais elle ne peut envoyer que le bon nombre de places. À faire avant toute mise
   en production.
2. **Prévenir l'artisan** d'une surréservation ou d'un écart avec Artisia.
   Aujourd'hui, c'est seulement visible en base et dans les logs.
3. **Gérer un cours depuis Daisy :** modifier sa capacité, l'annuler, ou annuler
   une réservation.
4. **Compléter le reste :** traiter le webhook `session.updated` (reçu, mais
   ignoré), enregistrer les clients, ajouter un deuxième partenaire et écrire des
   tests automatiques. J'ai testé à la main les cas importants : ventes
   simultanées, webhook en double, annulation, Artisia en panne.

**Limites de ma fausse Artisia :** elle ne vérifie pas de clé d'accès, n'applique
pas la limite de 60 appels par minute, et compte ses ventes dans ma base.

## Mes hypothèses

- Tous les créneaux sont créés dans Daisy, puis publiés chez Artisia. Je ne gère
  pas un créneau créé directement chez Artisia.
- Le webhook `booking.cancelled` contient `data.booking_id`, comme
  `booking.created`. L'énoncé ne montre pas d'exemple.
- Si une annulation arrive avant sa réservation, je réponds `500` pour qu'Artisia
  la renvoie plus tard.

## Lancer le projet

1. Dans Supabase, exécuter `db/schema.sql`, puis `db/functions.sql`, puis `db/seed.sql`
2. Créer un fichier `.env.local` :

   ```
   SUPABASE_URL=...
   SUPABASE_SECRET_KEY=...
   ARTISIA_API_URL=http://localhost:3000/api/mock-artisia
   ```

3. Lancer `npm install`, puis `npm run dev`
