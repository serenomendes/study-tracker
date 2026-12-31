"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CitationChip,
  ResourceDock,
  SourceBadge,
} from "./workspace-components";
import ImportPlaylistDialog, {
  type ImportedPlaylist,
} from "./import-playlist-dialog";
import styles from "./workspace-shell.module.css";

const sampleLessons = [
  { number: "01", title: "Introdução à biologia", duration: "12:48", done: true },
  { number: "02", title: "Organização celular", duration: "18:32", active: true },
  { number: "03", title: "Membrana plasmática", duration: "21:06" },
  { number: "04", title: "Organelas celulares", duration: "16:54" },
  { number: "05", title: "Divisão celular", duration: "24:10" },
];

type WorkspacePlaylist = Omit<ImportedPlaylist, "totalLessons"> & {
  totalLessons: number | null;
  kind: "sample" | "imported" | "existing";
};

const samplePlaylist: WorkspacePlaylist = {
  id: "sample-playlist",
  youtubePlaylistId: "PL-EXAMPLE",
  title: "Biologia para ENEM",
  channelTitle: "Canal Aprendendo",
  thumbnailUrl: null,
  totalLessons: 12,
  kind: "sample",
};

const railItems = [
  { icon: "▣", label: "Playlists", active: true },
  { icon: "✎", label: "Notas" },
  { icon: "◇", label: "Fórmulas" },
  { icon: "▤", label: "Acervo" },
  { icon: "✧", label: "Insights" },
];

export default function WorkspaceShell() {
  const [railCollapsed, setRailCollapsed] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [playlists, setPlaylists] = useState<WorkspacePlaylist[]>([
    samplePlaylist,
  ]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(
    samplePlaylist.id,
  );
  const [selectedLesson, setSelectedLesson] = useState<string | null>("02");
  const [notice, setNotice] = useState("");
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const selectedPlaylist =
    playlists.find((playlist) => playlist.id === selectedPlaylistId) ??
    samplePlaylist;
  const isSamplePlaylist = selectedPlaylist.kind === "sample";
  const selectedLessonDetails = isSamplePlaylist
    ? sampleLessons.find((lesson) => lesson.number === selectedLesson)
    : undefined;

  function showPlannedSpec(spec: string) {
    setNotice(`${spec} será disponibilizada em uma próxima etapa.`);
  }

  function selectPlaylist(playlist: WorkspacePlaylist) {
    setSelectedPlaylistId(playlist.id);
    setSelectedLesson(playlist.kind === "sample" ? "02" : null);
  }

  function handlePlaylistImported(playlist: ImportedPlaylist) {
    setPlaylists((current) => [
      { ...playlist, kind: "imported" },
      ...current.filter((item) => item.id !== playlist.id),
    ]);
    setSelectedPlaylistId(playlist.id);
    setSelectedLesson(null);
    setImportDialogOpen(false);
    setNotice(`${playlist.title} foi importada com ${playlist.totalLessons} aulas.`);
  }

  function handleOpenExistingPlaylist(playlistId: string) {
    const existing = playlists.find((playlist) => playlist.id === playlistId);
    if (!existing) {
      setPlaylists((current) => [
        {
          id: playlistId,
          youtubePlaylistId: "",
          title: "Playlist existente",
          channelTitle: null,
          thumbnailUrl: null,
          totalLessons: null,
          kind: "existing",
        },
        ...current,
      ]);
    }

    setSelectedPlaylistId(playlistId);
    setSelectedLesson(null);
    setImportDialogOpen(false);
    setNotice("Playlist existente selecionada.");
  }

  return (
    <main className={styles.appShell}>
      <header className={styles.topbar}>
        <Link className={styles.brand} href="/" aria-label="Study Tracker — início">
          <span className={styles.brandMark}>AT</span>
          <span className={styles.brandText}>
            <strong>Aprendendo</strong>
            <small>TECHNOLOGY WORKSPACE</small>
          </span>
        </Link>

        <label className={styles.globalSearch}>
          <span aria-hidden="true">⌕</span>
          <input aria-label="Busca global" placeholder="Buscar aulas, notas e fontes..." />
          <kbd>⌘ K</kbd>
        </label>

        <div className={styles.topbarActions}>
          <div className={styles.syncStatus}>
            <span className={styles.syncDot} />
            <span>Sincronizado</span>
          </div>
          <button
            className={styles.importButton}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setImportDialogOpen(true)}
          >
            <span aria-hidden="true">＋</span>
            Importar playlist
          </button>
          <button className={styles.avatar} type="button" aria-label="Conta de estudante">
            SM
          </button>
        </div>
      </header>

      {notice && (
        <div className={styles.notice} role="status" aria-live="polite">
          {notice}
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}

      {importDialogOpen && (
        <ImportPlaylistDialog
          open={importDialogOpen}
          onClose={() => setImportDialogOpen(false)}
          onImported={handlePlaylistImported}
          onOpenExisting={handleOpenExistingPlaylist}
        />
      )}

      <div className={`${styles.workspaceGrid} ${railCollapsed ? styles.railCollapsed : ""} ${dockOpen ? "" : styles.dockCollapsed}`}>
        <nav className={styles.rail} aria-label="Navegação principal">
          <div className={styles.railItems}>
            {railItems.map((item) => (
              <button
                key={item.label}
                className={`${styles.railItem} ${item.active ? styles.railItemActive : ""}`}
                type="button"
                aria-label={item.label}
                aria-current={item.active ? "page" : undefined}
                title={railCollapsed ? item.label : undefined}
              >
                <span className={styles.railIcon} aria-hidden="true">{item.icon}</span>
                {!railCollapsed && <span>{item.label}</span>}
              </button>
            ))}
          </div>
          <button
            className={styles.railToggle}
            type="button"
            aria-label={railCollapsed ? "Expandir navegação" : "Recolher navegação"}
            aria-expanded={!railCollapsed}
            onClick={() => setRailCollapsed((collapsed) => !collapsed)}
          >
            <span aria-hidden="true">{railCollapsed ? "»" : "«"}</span>
            {!railCollapsed && <span>Recolher</span>}
          </button>
        </nav>

        <aside className={styles.secondaryColumn} aria-label="Playlist e aulas">
          <div className={styles.secondaryHeader}>
            <div>
              <span className={styles.cardEyebrow}>SEU WORKSPACE</span>
              <h1>Playlists</h1>
            </div>
            <button className={styles.iconButton} type="button" aria-label="Adicionar playlist">
              +
            </button>
          </div>

          <div className={styles.playlistCollection} aria-label="Playlists">
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                className={`${styles.playlistSelect} ${selectedPlaylistId === playlist.id ? styles.playlistSelectActive : ""}`}
                type="button"
                aria-pressed={selectedPlaylistId === playlist.id}
                onClick={() => selectPlaylist(playlist)}
              >
                <span className={styles.playlistArtwork} aria-hidden="true">
                  {playlist.kind === "sample" ? "BIO" : "YT"}
                </span>
                <span className={styles.playlistSummary}>
                  <strong>{playlist.title}</strong>
                  <small>
                    {playlist.channelTitle ??
                      (playlist.kind === "existing"
                        ? "Playlist já cadastrada"
                        : "YouTube")}
                  </small>
                </span>
                {playlist.totalLessons !== null && (
                  <span className={`${styles.playlistLessonCount} ${styles.tabular}`}>
                    {playlist.totalLessons}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className={styles.lessonSectionHeader}>
            <span>AULAS</span>
            <span className={`${styles.lessonCount} ${styles.tabular}`}>
              {selectedPlaylist.totalLessons ?? "—"}
            </span>
          </div>

          {isSamplePlaylist ? (
            <div className={styles.lessonList}>
              {sampleLessons.map((lesson) => (
                <button
                  key={lesson.number}
                  className={`${styles.lessonItem} ${selectedLesson === lesson.number ? styles.lessonItemActive : ""}`}
                  type="button"
                  onClick={() => setSelectedLesson(lesson.number)}
                >
                  <span className={`${styles.lessonNumber} ${styles.tabular}`}>
                    {lesson.done ? <span className={styles.lessonDone}>✓</span> : lesson.number}
                  </span>
                  <span className={styles.lessonInfo}>
                    <strong>{lesson.title}</strong>
                    <small className={styles.tabular}>{lesson.duration}</small>
                  </span>
                  {selectedLesson === lesson.number && (
                    <span className={styles.nowPlaying} aria-label="Aula selecionada" />
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className={styles.importedLessonsSummary} role="status">
              <span className={styles.importedLessonsIcon} aria-hidden="true">✓</span>
              <strong>
                {selectedPlaylist.totalLessons === null
                  ? "Playlist existente"
                  : `${selectedPlaylist.totalLessons} aulas importadas`}
              </strong>
              <small>
                Os títulos das aulas não são retornados pela resposta de importação.
              </small>
            </div>
          )}

          {isSamplePlaylist && (
            <div className={styles.progressCard}>
              <div className={styles.progressHeader}>
                <span>Seu progresso</span>
                <strong className={styles.tabular}>8 / 12</strong>
              </div>
              <div className={styles.progressTrack}>
                <span />
              </div>
              <small>Você está indo muito bem.</small>
            </div>
          )}
        </aside>

        <section className={styles.canvas} aria-label="Área de estudo">
          <div className={styles.canvasTopline}>
            <div className={styles.breadcrumbs}>
              <span>{selectedPlaylist.title}</span>
              <span aria-hidden="true">/</span>
              <strong>
                {isSamplePlaylist && selectedLesson
                  ? `Aula ${selectedLesson}`
                  : "Playlist"}
              </strong>
            </div>
            <button className={styles.canvasMenu} type="button" aria-label="Mais opções da aula">
              ···
            </button>
          </div>

          <div className={styles.canvasHeading}>
            <div>
              <p className={styles.lessonOverline}>
                {isSamplePlaylist ? (
                  <>MÓDULO 01 <span>•</span> CITOLOGIA</>
                ) : (
                  "PLAYLIST IMPORTADA"
                )}
              </p>
              <h2>
                {selectedLessonDetails?.title ?? selectedPlaylist.title}
              </h2>
              <p className={styles.lessonByline}>
                {isSamplePlaylist
                  ? "Uma visão geral dos fundamentos celulares"
                  : `${selectedPlaylist.totalLessons ?? "—"} aulas na playlist selecionada`}
              </p>
            </div>
            <SourceBadge
              status={isSamplePlaylist ? "ready" : "submitted"}
              scope={isSamplePlaylist ? "Aula" : "Playlist"}
            />
          </div>

          {isSamplePlaylist ? (
            <div className={styles.videoFrame}>
              <div className={styles.videoGlow} />
              <div className={styles.videoBrand}>APRENDENDO <span>TECH</span></div>
              <button className={styles.playButton} type="button" aria-label="Reproduzir aula">
                <span aria-hidden="true">▶</span>
              </button>
              <div className={styles.videoTitle}>
                <span>AULA {selectedLesson}</span>
                <strong>{selectedLessonDetails?.title}</strong>
              </div>
              <div className={`${styles.videoDuration} ${styles.tabular}`}>
                {selectedLessonDetails?.duration ?? "--:--"}
              </div>
            </div>
          ) : (
            <div className={styles.importedPlaylistCanvas}>
              <div className={styles.importedPlaylistArtwork} aria-hidden="true">
                ✓
              </div>
              <div>
                <span className={styles.cardEyebrow}>IMPORTAÇÃO CONCLUÍDA</span>
                <strong>{selectedPlaylist.title}</strong>
                <p>
                  {selectedPlaylist.totalLessons ?? "—"} aulas foram adicionadas à
                  lista. Selecione uma aula quando os detalhes estiverem disponíveis.
                </p>
              </div>
            </div>
          )}

          <div className={styles.canvasSectionHeader}>
            <div>
              <span className={styles.sectionIcon} aria-hidden="true">✎</span>
              <h3>{isSamplePlaylist ? "Notas desta aula" : "Aulas importadas"}</h3>
              <span className={`${styles.noteCount} ${styles.tabular}`}>
                {isSamplePlaylist ? 0 : selectedPlaylist.totalLessons ?? "—"}
              </span>
            </div>
            {isSamplePlaylist && (
              <button
                className={styles.smallAction}
                type="button"
                onClick={() => showPlannedSpec("02-lesson-notes")}
              >
                <span aria-hidden="true">＋</span> Nova nota
              </button>
            )}
          </div>

          <div className={styles.notesEmpty}>
            <div className={styles.notesIllustration} aria-hidden="true">
              <span>✎</span>
              <i />
              <i />
              <i />
            </div>
            <div>
              {isSamplePlaylist ? (
                <>
                  <strong>Seu conhecimento começa com uma nota</strong>
                  <p>Capture ideias, timestamps e conexões enquanto estuda.</p>
                  <button
                    className={styles.specCta}
                    type="button"
                    onClick={() => showPlannedSpec("02-lesson-notes")}
                  >
                    Planejado · 02-lesson-notes
                  </button>
                </>
              ) : (
                <>
                  <strong>
                    {selectedPlaylist.totalLessons ?? "—"} aulas adicionadas
                  </strong>
                  <p>
                    Os detalhes individuais das aulas não fazem parte da resposta
                    deste endpoint.
                  </p>
                </>
              )}
            </div>
          </div>

          <div className={styles.canvasFooter}>
            <span><span className={styles.footerDot} /> Salvamento automático ativo</span>
            <span className={styles.tabular}>Última atividade agora</span>
          </div>
        </section>

        {dockOpen ? (
          <aside className={styles.dock} aria-label="Dock contextual">
            <div className={styles.dockTopActions}>
              <span className={styles.dockContextLabel}>CONTEXTO DA AULA</span>
              <button
                className={styles.iconButton}
                type="button"
                aria-label="Recolher dock contextual"
                onClick={() => setDockOpen(false)}
              >
                »
              </button>
            </div>
            <ResourceDock onOpenSpec={showPlannedSpec} />
            <div className={styles.citationFootnote}>
              <CitationChip state="empty" onOpenSpec={showPlannedSpec} />
            </div>
          </aside>
        ) : (
          <button
            className={styles.openDockButton}
            type="button"
            aria-label="Expandir dock contextual"
            onClick={() => setDockOpen(true)}
          >
            <span aria-hidden="true">‹</span>
            Recursos
          </button>
        )}
      </div>
    </main>
  );
}
