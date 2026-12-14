import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getAlerts } from "@/lib/alerts";
import { getSlotsWithSales } from "@/lib/slots";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Créneaux | Daisy Sync" };

// The database stores UTC times: show them in Paris time
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "full",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

function formatDate(date: string) {
  return dateFormat.format(new Date(date));
}

// Read-only page: what the artisan could see in Daisy
export default function SlotsPage() {
  return (
    <main className={styles.page}>
      <Link href="/">← Accueil</Link>
      <h1>Créneaux</h1>
      {/* The title is sent right away, the slots follow when the database has answered */}
      <Suspense fallback={<p>Chargement…</p>}>
        <SlotList />
      </Suspense>
    </main>
  );
}

// Runs on the server only: the Supabase key never reaches the browser
async function SlotList() {
  const [slots, alerts] = await Promise.all([getSlotsWithSales(), getAlerts()]);

  return (
    <>
      {alerts.length > 0 && (
        <ul className={styles.alerts}>
          {alerts.map((alert) => (
            <li key={alert.slotId + alert.message}>
              <strong>{formatDate(alert.startsAt)}</strong>
              <br />
              {alert.message}
            </li>
          ))}
        </ul>
      )}

      {slots.length === 0 && <p>Aucun créneau.</p>}

      <ul className={styles.slots}>
        {slots.map((slot) => (
          <li key={slot.id} className={styles.card}>
            <h2>{slot.title}</h2>
            <p className={styles.date}>{formatDate(slot.startsAt)}</p>
            <p className={styles.seats}>
              {slot.status === "cancelled"
                ? "Cours annulé"
                : `Places restantes : ${slot.seatsLeft} sur ${slot.capacity}`}
            </p>
            <p>
              Vendues par Daisy : {slot.soldByDaisy} · par Artisia : {slot.soldByArtisia}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
