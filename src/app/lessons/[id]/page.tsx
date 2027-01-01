import WorkspaceShell from "../../../components/workspace/workspace-shell";

type LessonPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LessonPage({ params }: LessonPageProps) {
  const { id } = await params;
  return <WorkspaceShell key={id} initialLessonId={id} />;
}
