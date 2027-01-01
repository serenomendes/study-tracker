import styles from "../../../components/workspace/workspace-shell.module.css";

export default function LessonLoading() {
  return (
    <main className={styles.lessonRouteLoading}>
      <p role="status">Abrindo aula…</p>
    </main>
  );
}
