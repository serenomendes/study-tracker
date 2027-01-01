import styles from "../../../components/workspace/topic-hub.module.css";

export default function TopicLoading() {
  return (
    <main className={styles.page} aria-busy="true">
      <div className={styles.skeletonHeader}>Carregando tópico…</div>
      <div className={styles.skeletonCard} />
      <div className={styles.skeletonCard} />
    </main>
  );
}
