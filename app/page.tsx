import Link from "next/link";
import styles from "./page.module.css";

export default function Home() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <div className={styles.intro}>
          <h1>Daisy Sync</h1>
          <p>
            Cette API synchronise les places d&apos;un cours entre Daisy et Artisia, une plateforme
            partenaire fictive. Il n&apos;y a pas d&apos;écran : tout est expliqué dans le README.
          </p>
          <div className={styles.ctas}>
            <a className={styles.primary} href="https://github.com/caroletm/daisy-sync">
              Code et README
            </a>
            <Link className={styles.secondary} href="/api/slots" prefetch={false}>
              Voir les créneaux
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
