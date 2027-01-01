"use client";

import styles from "../../../components/workspace/topic-hub.module.css";

type TopicErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function TopicError({ retry }: TopicErrorProps) {
  return (
    <main className={styles.page}>
      <section className={styles.statusCard} role="alert">
        <h1>Não foi possível abrir o tópico.</h1>
        <p>Ocorreu um erro transitório. Tente novamente.</p>
        <button className={styles.primaryButton} type="button" onClick={retry}>
          Tentar novamente
        </button>
      </section>
    </main>
  );
}
