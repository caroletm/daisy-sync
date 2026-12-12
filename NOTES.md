# Notes de travail

## Vendredi 11/12 : environ 4h30

À ajuster : lecture du sujet et création des tables avant 16h, moins les pauses.

### Ordre de travail
1. Mise en place : projet Next.js, export et nettoyage du schéma (index en double), dépôt GitHub
2. Connexion à Supabase et route de test `GET /api/slots`
3. Données de test : un cours, un créneau de 8 places
4. Réservation Daisy en version naïve (`POST /api/bookings`)
5. Bug de surréservation reproduit puis corrigé
6. Webhook Artisia : réception, doublons ignorés, table de correspondance Daisy ↔ Artisia

### Le test de surréservation (question 1)
- Version naïve : 10 réservations simultanées → **13 places réservées sur 8**. Entre la lecture des places et l'insertion, les autres requêtes passent.
- Correction : fonction PostgreSQL `book_seats` qui verrouille le créneau (`for update`) → **8 sur 8**.

### Blocages
- URL Supabase avec `/rest/v1/` en trop → erreur `PGRST125`
- Auto-complétion VS Code qui inventait une colonne et ne vérifiait pas la capacité → jeté et réécrit
- Syntaxe des fonctions PostgreSQL nouvelle pour moi

### Décisions
- Daisy est la source de vérité sur les places
- Vente Daisy sans place → refusée
- Réservation Artisia sans place → enregistrée en `overbooked` et l'artisan est prévenu
- Webhook en double → réponse 200 sans traitement, sinon Artisia renvoie pendant 2h
- Hypothèse : tous les créneaux sont créés dans Daisy puis publiés chez Artisia
