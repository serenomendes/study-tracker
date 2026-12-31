"use client";

import { useState } from "react";
import styles from "./workspace-shell.module.css";

export type SourceStatus =
  | "empty"
  | "loading"
  | "error"
  | "submitted"
  | "indexing"
  | "ready"
  | "failed";

type ContentState = "empty" | "loading" | "error" | "ready";

function SpecCta({
  spec,
  onOpenSpec,
}: {
  spec: string;
  onOpenSpec?: (spec: string) => void;
}) {
  return (
    <button
      className={styles.specCta}
      type="button"
      onClick={() => onOpenSpec?.(spec)}
    >
      Planejado · {spec}
    </button>
  );
}

const sourceStatusLabels: Record<SourceStatus, string> = {
  empty: "Sem fonte",
  loading: "Carregando fonte",
  error: "Falha",
  submitted: "Enviado",
  indexing: "Indexando",
  ready: "Pronto p/ RAG",
  failed: "Falha",
};

export function SourceBadge({
  status,
  scope,
}: {
  status: SourceStatus;
  scope?: "Aula" | "Playlist";
}) {
  return (
    <span
      className={`${styles.sourceBadge} ${styles[`source_${status}`]}`}
      role={status === "error" || status === "failed" ? "alert" : "status"}
    >
      <span className={styles.sourceDot} aria-hidden="true" />
      {scope && <span className={styles.sourceScope}>{scope}</span>}
      {sourceStatusLabels[status]}
    </span>
  );
}

export function ConflictBanner({
  status,
  code,
  playlistId,
  playlistTitle,
  loading = false,
  error,
  onOpenPlaylist,
}: {
  status?: number;
  code?: string;
  playlistId?: string;
  playlistTitle?: string;
  loading?: boolean;
  error?: string;
  onOpenPlaylist?: (playlistId: string) => void;
}) {
  if (loading) {
    return (
      <div
        className={styles.conflictLoading}
        role="status"
        aria-label="Verificando playlist"
      />
    );
  }

  if (error) {
    return (
      <div className={styles.errorBanner} role="alert">
        <span className={styles.alertIcon} aria-hidden="true">!</span>
        <span>{error}</span>
      </div>
    );
  }

  if (status !== 409 || code !== "ALREADY_EXISTS" || !playlistId) {
    return null;
  }

  return (
    <section className={styles.conflictBanner} role="alert">
      <span className={styles.alertIcon} aria-hidden="true">!</span>
      <div className={styles.conflictCopy}>
        <strong>Esta playlist já está no seu workspace</strong>
        <span>
          {playlistTitle
            ? `“${playlistTitle}” já foi importada.`
            : "Você pode abrir a playlist existente sem criar uma cópia."}
        </span>
      </div>
      <button
        className={styles.conflictAction}
        type="button"
        onClick={() => onOpenPlaylist?.(playlistId)}
      >
        Abrir playlist
        <span aria-hidden="true">↗</span>
      </button>
    </section>
  );
}

export function FormulaCard({
  state = "empty",
  title = "Revisão espaçada",
  formula = "E = mc²",
  onOpenSpec,
}: {
  state?: ContentState;
  title?: string;
  formula?: string;
  onOpenSpec?: (spec: string) => void;
}) {
  const [showBack, setShowBack] = useState(false);

  if (state === "loading") {
    return (
      <div className={styles.formulaLoading} role="status">
        <span className={styles.skeletonLine} />
        <span className={styles.skeletonBlock} />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className={styles.inlineError} role="alert">
        Não foi possível carregar os cards de fórmula.
      </div>
    );
  }

  if (state === "empty") {
    return (
      <div className={styles.emptyCard}>
        <span className={styles.emptyIcon} aria-hidden="true">ƒ</span>
        <strong>Nenhuma fórmula salva</strong>
        <p>Guarde fórmulas importantes para revisar depois.</p>
        <SpecCta spec="03-formula-cards" onOpenSpec={onOpenSpec} />
      </div>
    );
  }

  return (
    <article className={styles.formulaCard}>
      <div className={styles.formulaCardHeader}>
        <span className={styles.cardEyebrow}>CARD DE FÓRMULA</span>
        <span className={styles.formulaCount}>01 / 08</span>
      </div>
      <h3>{showBack ? "Energia = massa × velocidade da luz²" : title}</h3>
      <div className={styles.formulaExpression}>{showBack ? "E = mc²" : formula}</div>
      <button
        className={styles.textAction}
        type="button"
        onClick={() => setShowBack((current) => !current)}
      >
        {showBack ? "Ver frente" : "Revisar card"}
        <span aria-hidden="true">→</span>
      </button>
    </article>
  );
}

const dockTabs = [
  { id: "formulas", label: "Fórmulas" },
  { id: "sources", label: "Fontes" },
  { id: "links", label: "Links" },
  { id: "insights", label: "Insights" },
] as const;

type DockTab = (typeof dockTabs)[number]["id"];

function DockEmptyState({
  icon,
  title,
  description,
  spec,
  onOpenSpec,
}: {
  icon: string;
  title: string;
  description: string;
  spec: string;
  onOpenSpec?: (spec: string) => void;
}) {
  return (
    <div className={styles.dockEmptyState}>
      <span className={styles.dockEmptyIcon} aria-hidden="true">{icon}</span>
      <strong>{title}</strong>
      <p>{description}</p>
      <SpecCta spec={spec} onOpenSpec={onOpenSpec} />
    </div>
  );
}

export function ResourceDock({
  state = "ready",
  onOpenSpec,
}: {
  state?: ContentState;
  onOpenSpec?: (spec: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<DockTab>("formulas");

  return (
    <section className={styles.dockPanel} aria-label="Dock contextual">
      <div className={styles.dockHeader}>
        <div>
          <span className={styles.cardEyebrow}>NESTA AULA</span>
          <h2>Recursos</h2>
        </div>
        <span className={styles.dockHeaderIcon} aria-hidden="true">✦</span>
      </div>

      <div className={styles.dockTabs} role="tablist" aria-label="Recursos da aula">
        {dockTabs.map((tab) => (
          <button
            key={tab.id}
            id={`dock-tab-${tab.id}`}
            aria-controls="dock-panel"
            aria-selected={activeTab === tab.id}
            className={`${styles.dockTab} ${activeTab === tab.id ? styles.dockTabActive : ""}`}
            role="tab"
            type="button"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id="dock-panel"
        className={styles.dockContent}
        role="tabpanel"
        aria-labelledby={`dock-tab-${activeTab}`}
        tabIndex={0}
      >
        {state === "loading" ? (
          <div className={styles.dockLoading} role="status">
            <span className={styles.skeletonLine} />
            <span className={styles.skeletonBlock} />
            <span className={styles.skeletonLine} />
          </div>
        ) : state === "error" ? (
          <div className={styles.inlineError} role="alert">
            Não foi possível carregar os recursos desta aula.
          </div>
        ) : state === "empty" ? (
          <DockEmptyState
            icon="◇"
            title="Sem recursos por aqui"
            description="Os recursos anexados à aula aparecerão neste painel."
          spec="04-sources-vault"
          onOpenSpec={onOpenSpec}
          />
        ) : (
          <>
            {activeTab === "formulas" && (
            <FormulaCard state="empty" onOpenSpec={onOpenSpec} />
            )}
            {activeTab === "sources" && (
              <div className={styles.dockTabContent}>
                <SourceBadge status="empty" scope="Aula" />
                <DockEmptyState
                  icon="⌕"
                  title="Sua biblioteca começa aqui"
                  description="Anexe artigos, repositórios e documentação de apoio."
                  spec="04-sources-vault"
                  onOpenSpec={onOpenSpec}
                />
              </div>
            )}
            {activeTab === "links" && (
              <DockEmptyState
                icon="↗"
                title="Nenhum link salvo"
                description="Links de referência desta aula ficarão organizados aqui."
                spec="04-sources-vault"
                onOpenSpec={onOpenSpec}
              />
            )}
            {activeTab === "insights" && (
              <DockEmptyState
                icon="✧"
                title="Insights com fontes verificáveis"
                description="Quando o acervo estiver pronto, as respostas citadas aparecerão aqui."
                spec="05-rag-insights"
                onOpenSpec={onOpenSpec}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function CitationChip({
  state = "empty",
  source,
  href,
  onOpenSpec,
}: {
  state?: ContentState;
  source?: string;
  href?: string;
  onOpenSpec?: (spec: string) => void;
}) {
  if (state === "loading") {
    return <span className={styles.citationLoading} role="status" />;
  }

  if (state === "error") {
    return (
      <span className={styles.citationError} role="alert">
        Citação indisponível
      </span>
    );
  }

  if (state === "empty" || !source) {
    return (
      <SpecCta spec="05-rag-insights" onOpenSpec={onOpenSpec} />
    );
  }

  const content = (
    <>
      <span className={styles.citationMark} aria-hidden="true">“</span>
      {source}
    </>
  );

  return href ? (
    <a className={styles.citationChip} href={href}>
      {content}
    </a>
  ) : (
    <span className={styles.citationChip}>{content}</span>
  );
}
