"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CitationChip,
  ResourceDock,
  SourceBadge,
} from "./workspace-components";
import styles from "./workspace-shell.module.css";

const lessons = [
  { number: "01", title: "Introdução à biologia", duration: "12:48", done: true },
  { number: "02", title: "Organização celular", duration: "18:32", active: true },
  { number: "03", title: "Membrana plasmática", duration: "21:06" },
  { number: "04", title: "Organelas celulares", duration: "16:54" },
  { number: "05", title: "Divisão celular", duration: "24:10" },
];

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
  const [selectedLesson, setSelectedLesson] = useState("02");
  const [notice, setNotice] = useState("");

  function showPlannedSpec(spec: string) {
    setNotice(`${spec} será disponibilizada em uma próxima etapa.`);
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
          <button className={styles.importButton} type="button">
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

          <button className={styles.playlistSelect} type="button">
            <span className={styles.playlistArtwork} aria-hidden="true">BIO</span>
            <span className={styles.playlistSummary}>
              <strong>Biologia para ENEM</strong>
              <small>Canal Aprendendo</small>
            </span>
            <span className={styles.chevron} aria-hidden="true">⌄</span>
          </button>

          <div className={styles.lessonSectionHeader}>
            <span>AULAS</span>
            <span className={`${styles.lessonCount} ${styles.tabular}`}>12</span>
          </div>

          <div className={styles.lessonList}>
            {lessons.map((lesson) => (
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
                {lesson.active && <span className={styles.nowPlaying} aria-label="Aula selecionada" />}
              </button>
            ))}
          </div>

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
        </aside>

        <section className={styles.canvas} aria-label="Área de estudo">
          <div className={styles.canvasTopline}>
            <div className={styles.breadcrumbs}>
              <span>Biologia para ENEM</span>
              <span aria-hidden="true">/</span>
              <strong>Aula {selectedLesson}</strong>
            </div>
            <button className={styles.canvasMenu} type="button" aria-label="Mais opções da aula">
              ···
            </button>
          </div>

          <div className={styles.canvasHeading}>
            <div>
              <p className={styles.lessonOverline}>MÓDULO 01 <span>•</span> CITOLOGIA</p>
              <h2>{lessons.find((lesson) => lesson.number === selectedLesson)?.title}</h2>
              <p className={styles.lessonByline}>Uma visão geral dos fundamentos celulares</p>
            </div>
            <SourceBadge status="ready" scope="Aula" />
          </div>

          <div className={styles.videoFrame}>
            <div className={styles.videoGlow} />
            <div className={styles.videoBrand}>APRENDENDO <span>TECH</span></div>
            <button className={styles.playButton} type="button" aria-label="Reproduzir aula">
              <span aria-hidden="true">▶</span>
            </button>
            <div className={styles.videoTitle}>
              <span>AULA 02</span>
              <strong>Organização celular</strong>
            </div>
            <div className={`${styles.videoDuration} ${styles.tabular}`}>18:32</div>
          </div>

          <div className={styles.canvasSectionHeader}>
            <div>
              <span className={styles.sectionIcon} aria-hidden="true">✎</span>
              <h3>Notas desta aula</h3>
              <span className={`${styles.noteCount} ${styles.tabular}`}>0</span>
            </div>
            <button
              className={styles.smallAction}
              type="button"
              onClick={() => showPlannedSpec("02-lesson-notes")}
            >
              <span aria-hidden="true">＋</span> Nova nota
            </button>
          </div>

          <div className={styles.notesEmpty}>
            <div className={styles.notesIllustration} aria-hidden="true">
              <span>✎</span>
              <i />
              <i />
              <i />
            </div>
            <div>
              <strong>Seu conhecimento começa com uma nota</strong>
              <p>Capture ideias, timestamps e conexões enquanto estuda.</p>
              <button
                className={styles.specCta}
                type="button"
                onClick={() => showPlannedSpec("02-lesson-notes")}
              >
                Planejado · 02-lesson-notes
              </button>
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
