# Daisy Sync

Étude de cas Daisy, **sujet A : synchroniser sans jamais surréserver**.

Cette API synchronise les places d'un cours entre Daisy et Artisia, une
plateforme partenaire fictive.

- **En ligne :** https://daisy-sync.vercel.app
- **Stack :** Next.js (une API et une page de lecture), TypeScript, Supabase (PostgreSQL), Vercel

Je n'ai pas utilisé Tailwind, proposé dans l'énoncé : le sujet porte sur l'API, et
je n'ai que deux pages très simples. Un peu de CSS suffit, sans outil en plus.

## En bref

1. **Surréservation :** impossible entre deux clients de Daisy, grâce à un verrou
   dans la base. Encore possible entre Daisy et Artisia.
2. **Panne d'Artisia :** les ventes continuent, l'artisan voit une alerte, et l'écart
   se répare tout seul.
3. **Webhook reçu trois fois :** il est traité une seule fois.
4. **Mon choix :** ne jamais surréserver, quitte à perdre une vente.

La principale limite : la signature des webhooks n'est pas vérifiée.

Les réponses à la partie 2 sont [à la fin de ce fichier](#partie-2).

## Comment ça marche

Daisy est la source de vérité : c'est sa base qui sait combien de places sont
vendues.

- **Daisy → Artisia :** après une vente dans Daisy ou un changement de capacité,
  j'envoie à Artisia le nombre de places qu'elle peut vendre (capacité du cours −
  places vendues par Daisy).
- **Artisia → Daisy :** quand Artisia vend ou annule une réservation, elle me
  prévient avec un webhook, et je mets à jour ma base.

| Route | Rôle |
|---|---|
| `/slots` | Page qui montre les créneaux et les alertes |
| `GET /api/slots` | Liste des créneaux |
| `PATCH /api/slots/{id}` | Modifier la capacité d'un créneau |
| `POST /api/bookings` | Réserver dans Daisy |
| `POST /api/webhooks/artisia` | Recevoir les ventes et annulations d'Artisia |
| `POST /api/sync-artisia` | Réparer les écarts avec Artisia, appelée toutes les 15 minutes |
| `GET /api/alerts` | Les problèmes à montrer à l'artisan |
| `PATCH /api/mock-artisia/sessions/{id}` | Fausse Artisia, avec ses lenteurs et ses erreurs 500 |

| Dossier ou fichier | Contenu |
|---|---|
| `lib/` | La logique : réservations, capacité, envoi à Artisia, alertes |
| `app/api/` | Les routes |
| `app/slots/` | La page des créneaux |
| `db/` | Les tables, les fonctions SQL et les données de test |
| `table_SQL.md` | La structure de la base de données |
| `vercel.json` | L'horaire de la tâche automatique |

## Les 4 questions

### 1. Deux clients prennent la dernière place au même instant

**Oui, mon système peut surréserver, mais jamais entre deux clients de Daisy.**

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

**Ce que voit l'artisan :** une alerte en haut de la page `/slots`, par exemple « Surréservation : 9 places vendues pour 8 places. »

*Un deuxième bug corrigé.* Au départ, je ne comptais pas les réservations
`overbooked` dans les places vendues. Si un autre client annulait, Daisy croyait
avoir une place libre et la revendait. Maintenant, je compte toutes les
réservations qui ne sont pas annulées.

#### L'artisan baisse la capacité : possible aussi

S'il passe de 8 à 5 places alors que 7 sont vendues, j'accepte : il connaît son
atelier, et refuser laisserait Daisy vendre la 8e place. Les ventes s'arrêtent tout
de suite, et l'alerte lui montre qu'il y a 2 personnes de trop.

### 2. Artisia est injoignable pendant 20 minutes

#### Pendant la panne

Les ventes dans Daisy continuent normalement. Le client reçoit sa confirmation
avant que j'appelle Artisia (avec `after`), donc il n'attend pas et ne voit pas la
panne. J'abandonne l'appel au bout de 8 secondes, car les réponses lentes
d'Artisia peuvent en prendre 6.

Le risque : Artisia continue avec l'ancien nombre de places. Par exemple, elle
croit pouvoir en vendre 6 alors qu'il n'en reste que 5.

**Ce que voit l'artisan :** une alerte en haut de la page `/slots`, par exemple
« Artisia n'est pas à jour. Dernier envoi : 6. Nombre actuel : 5. »

Pour la trouver, je compare le bon nombre avec `last_pushed_capacity`, le dernier
nombre accepté par Artisia, que je garde dans la table `partner_sessions`.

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
- Si Artisia a déjà vendu plus que le nouveau nombre, elle le refuse (`409`) et
  garde l'ancien. Je lui envoie alors le nombre qu'elle a déjà vendu, pour qu'elle
  ne vende plus rien. L'alerte reste visible, et c'est à l'artisan de décider.
- Les créneaux sont traités un par un. Avec beaucoup d'écarts à la fois, il
  faudrait étaler les appels pour respecter la limite d'Artisia.
- Si deux envois arrivent dans le mauvais ordre, Artisia peut garder l'ancien
  nombre. Dans certains cas, ma base croit que tout est à jour et le rattrapage ne
  le voit pas. Pour l'éviter, il faudrait envoyer les mises à jour d'un même
  créneau une par une.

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

Daisy ne vend donc jamais plus de places que ce qu'elle voit dans sa base. Mais si
une vente d'Artisia arrive en retard, une surréservation reste possible (voir
question 1).

**Ce que je dis à l'artisan qui a perdu une vente :**

> « Je comprends, c'est frustrant. Daisy a refusé parce que toutes les places de
> votre cours étaient vendues. Si vous pouvez accueillir une personne de plus,
> augmentez la capacité du créneau dans Daisy, et la place sera tout de suite en
> vente. Je préfère vous laisser cette décision plutôt que de vendre une place que
> vous n'avez peut-être pas. »

C'est possible avec la route `PATCH /api/slots/{id}` : elle change la capacité, puis
envoie le nouveau nombre à Artisia.

## Ce que je n'ai pas fait, et pourquoi

J'ai donné la priorité à la synchronisation dans les deux sens et à la
surréservation. Voici ce qui manque, du plus important au moins important :

1. **La sécurité.** Je ne vérifie pas la signature des webhooks, et il n'y a pas de
   connexion : n'importe qui peut envoyer un faux webhook ou changer une capacité.
   À faire avant toute mise en production.
2. **Prévenir l'artisan par mail.** Les alertes sont affichées sur la page `/slots`,
   mais il doit l'ouvrir pour les voir.
3. **Gérer plusieurs partenaires.** La table `partner_sessions` est prête, mais le
   code ne connaît qu'Artisia. Pour chaque partenaire, le calcul deviendrait :
   capacité − ventes Daisy − ventes de tous les autres partenaires. Et à chaque
   vente d'un partenaire, il faudrait prévenir tous les autres.
4. **Annuler un cours ou une réservation depuis Daisy.** Changer le statut est
   facile, mais il faut aussi prévenir et rembourser les clients. Pour un cours
   annulé, je ne sais pas quel statut envoyer à Artisia : l'énoncé ne le dit pas.
5. **Traiter le webhook `session.updated`.** Si l'artisan modifie un cours
   directement chez Artisia, je reçois le message, mais je n'en fais rien. Il
   faudrait renvoyer le bon nombre de places. L'énoncé ne montre pas le contenu de
   ce message.
6. **Enregistrer les clients et écrire des tests automatiques.** J'ai testé à la
   main les cas importants : ventes simultanées, webhook en double, annulation,
   Artisia en panne.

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

## Essayer

```bash
# Voir les créneaux, et copier l'id de l'un d'eux
curl http://localhost:3000/api/slots

# Réserver 2 places (remplacer SLOT_ID par l'id copié)
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"slotId": "SLOT_ID", "seats": 2}'

# Voir les alertes
curl http://localhost:3000/api/alerts

# Lancer le rattrapage (en local, la tâche automatique ne tourne pas)
curl -X POST http://localhost:3000/api/sync-artisia
```

## Partie 2

### Mon journal de bord

**Temps passé :** environ 13h30. Vendredi 4h30, samedi 1h, dimanche 5h, lundi 3h.

**Dans quel ordre :**

- **Vendredi :** les tables, la réservation dans Daisy, le bug de surréservation
  reproduit puis corrigé, le début du webhook.
- **Samedi :** l'enregistrement des ventes d'Artisia.
- **Dimanche :** les annulations d'Artisia, l'envoi des places à Artisia, la mise en
  ligne, le README.
- **Lundi :** le rattrapage après une panne, le changement de capacité, les alertes
  et la page des créneaux.

**Ce qui m'a bloquée :** les fonctions PostgreSQL, nouvelles pour moi.

**Ce que j'ai abandonné :** la vérification de la signature des webhooks. J'ai
compris le principe, mais je préfère ne pas livrer du code que je ne maîtrise pas
assez.

**L'IA :** je l'ai pas mal utilisée pour aller plus vite, pour le code et la
rédaction. Les choix sont les miens.

**Pourquoi plus de 4 à 6h :** j'aurais pu livrer plus vite, mais je voulais comprendre
ce que je rendais. Je n'avais jamais travaillé avec des webhooks, un système de
réservation ou des fonctions PostgreSQL. J'ai préféré prendre ce temps pour livrer
un travail plus fiable.

### Le tri de tickets

Du plus au moins envie :

1. **API publique pour les partenaires** (ticket 6). Je viens de me brancher sur
   Artisia et j'ai vu ce qui complique la vie d'un développeur. J'ai envie de
   construire l'inverse : une API claire et bien documentée.
2. **Dates d'un partenaire changées** (ticket 1). C'est proche de ce que je viens de
   coder, et chaque heure compte pour les artisans.
3. **Filtre par type de cours** (ticket 4). C'est simple, et les artisans le
   réclament.
4. **Design system** (ticket 8). J'ai des appétences en front, et c'est un bon
   moyen de découvrir tous les écrans de Daisy.
5. **Abandon dans le widget** (ticket 5). Personne ne sait pourquoi : j'ai envie de
   chercher, et de progresser en Next.js.
6. **Calendrier lent** (ticket 2). Je veux comprendre d'où viennent les lenteurs.
7. **Paiement sur place par TPE** (ticket 3). Je n'en ai jamais fait, je suis
   curieuse de voir comment ça marche.
8. **Export comptable** (ticket 7). La comptabilité ne m'attire pas.

**Ce que ça dit de moi :**

Je suis plus à l'aise en front, mais ce sujet m'a donné envie d'aller plus loin côté
back-end et partenaires. J'aime alterner entre les deux : changer de type de travail
me garde motivée. La comptabilité m'attire moins, mais elle touche à l'argent des
artisans : je la traiterais avec le même sérieux.

### Mes deux premières semaines

**Semaine 1 : comprendre**

- J'échange avec les développeurs : comment ils travaillent, ce qui marche, ce qui
  les freine.
- Je parle avec Charlotte de la vision du produit, et avec mon PM des priorités du
  moment.
- Je demande à ceux qui parlent aux clients, comme les commerciaux, quels problèmes
  reviennent le plus.
- J'installe le projet, puis je suis une réservation du clic jusqu'à la base de
  données, pour comprendre le code et les tables.

**Semaine 2 : livrer petit**

- Je choisis avec mon PM un petit ticket utile aux artisans, comme le filtre par
  type de cours.
- Je le mets en ligne après la relecture d'un développeur, pour apprendre tout le
  parcours jusqu'à la production.
- Je partage à l'équipe ce qui m'a surprise ou bloquée et je continue sur d'autres tickets, j'échange pour valider ce qui est prioritaire.

### La question technique que j'aurais posée

**Ma question :** si un artisan crée un cours directement sur Artisia, sans passer
par Daisy, que doit faire Daisy ? L'ajouter toute seule au planning, au risque de
l'avoir en double ? Ou demander à l'artisan si ce cours existe déjà ?

**Ce que j'ai supposé :** tous les cours sont créés dans Daisy, puis publiés chez
Artisia. C'est plus simple, et Daisy reste l'outil principal de l'artisan. La
limite : si un cours est créé ailleurs, ses ventes ne sont pas enregistrées. Pour
repérer ces cours, je pourrais appeler `GET /sessions` : leur `external_ref` est
vide. Il faudrait ensuite un écran où l'artisan indique à quel cours Daisy correspond
chaque cours trouvé sur Artisia.
