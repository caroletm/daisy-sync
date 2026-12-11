« Version naïve : 10 réservations simultanées donnent 13 places sur 8. »
- « Cause : on lit puis on écrit en plusieurs appels, et les autres passent entre deux. »
- « Correction : fonction Postgres avec for update, résultat 8 sur 8. »
