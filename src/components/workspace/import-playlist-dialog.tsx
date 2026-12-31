"use client";

import { useState, type FormEvent } from "react";
import {
  ConflictBanner,
} from "./workspace-components";
import styles from "./workspace-shell.module.css";

export type ImportedPlaylist = {
  id: string;
  youtubePlaylistId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  totalLessons: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isImportedPlaylist(value: unknown): value is ImportedPlaylist {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.youtubePlaylistId === "string" &&
    typeof value.title === "string" &&
    (typeof value.channelTitle === "string" || value.channelTitle === null) &&
    (typeof value.thumbnailUrl === "string" || value.thumbnailUrl === null) &&
    typeof value.totalLessons === "number" &&
    Number.isInteger(value.totalLessons) &&
    value.totalLessons >= 0
  );
}

function isValidYouTubePlaylistInput(input: string): boolean {
  const value = input.trim();
  if (/^[A-Za-z0-9]+$/.test(value)) {
    return true;
  }

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const validHost =
      host === "youtube.com" || host.endsWith(".youtube.com");
    const listId = url.searchParams.get("list");

    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      validHost &&
      !!listId &&
      /^[A-Za-z0-9]+$/.test(listId)
    );
  } catch {
    return false;
  }
}

function getErrorMessage(status: number, code: unknown): string {
  if (status === 400) {
    return "Confira o link ou ID da playlist e tente novamente.";
  }
  if (status === 404) {
    return "Não encontramos uma playlist pública com esse link.";
  }
  if (status === 429 && code === "RATE_LIMITED") {
    return "Muitas tentativas em pouco tempo. Aguarde e tente novamente.";
  }
  if (status === 429) {
    return "A cota de importação está temporariamente esgotada.";
  }
  if (status === 502) {
    return "O YouTube está indisponível no momento. Tente novamente.";
  }
  if (status === 504) {
    return "A consulta ao YouTube demorou demais. Tente novamente.";
  }
  return "Não foi possível importar a playlist. Tente novamente.";
}

export default function ImportPlaylistDialog({
  open,
  onClose,
  onImported,
  onOpenExisting,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (playlist: ImportedPlaylist) => void;
  onOpenExisting: (playlistId: string) => void;
}) {
  const [urlOrId, setUrlOrId] = useState("");
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [conflict, setConflict] = useState<{
    playlistId: string;
  } | null>(null);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");
    setRequestError("");
    setConflict(null);

    if (!isValidYouTubePlaylistInput(urlOrId)) {
      setValidationError("Insira um ID ou link válido de uma playlist do YouTube.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/playlists/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urlOrId: urlOrId.trim() }),
      });

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }

      if (response.status === 201) {
        if (!isRecord(body) || !isImportedPlaylist(body.playlist)) {
          setRequestError("A resposta da importação não pôde ser validada.");
          return;
        }
        onImported(body.playlist);
        return;
      }

      if (
        response.status === 409 &&
        isRecord(body) &&
        body.code === "ALREADY_EXISTS" &&
        typeof body.playlistId === "string"
      ) {
        setConflict({ playlistId: body.playlistId });
        return;
      }

      if (response.status === 409) {
        setRequestError(
          "Esta playlist já foi importada, mas não foi possível localizar o registro existente.",
        );
        return;
      }

      setRequestError(
        getErrorMessage(
          response.status,
          isRecord(body) ? body.code : undefined,
        ),
      );
    } catch {
      setRequestError("Não foi possível conectar ao serviço de importação.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className={styles.importOverlay}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !loading) {
          onClose();
        }
      }}
    >
      <section
        className={styles.importDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="playlist-import-title"
        aria-describedby="playlist-import-description"
        aria-busy={loading}
      >
        <div className={styles.importDialogHeader}>
          <div className={styles.importDialogIcon} aria-hidden="true">↗</div>
          <button
            className={styles.iconButton}
            type="button"
            aria-label="Fechar importação"
            disabled={loading}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <span className={styles.cardEyebrow}>ADICIONE AO WORKSPACE</span>
        <h2 id="playlist-import-title">Importar playlist</h2>
        <p id="playlist-import-description" className={styles.importDescription}>
          Traga uma playlist pública do YouTube e organize as aulas em um só lugar.
        </p>

        {conflict && (
          <ConflictBanner
            status={409}
            code="ALREADY_EXISTS"
            playlistId={conflict.playlistId}
            onOpenPlaylist={onOpenExisting}
          />
        )}

        <form className={styles.importForm} onSubmit={handleSubmit} noValidate>
          <label htmlFor="playlist-url">URL ou ID da playlist</label>
          <input
            id="playlist-url"
            name="urlOrId"
            type="text"
            autoComplete="url"
            placeholder="https://youtube.com/playlist?list=..."
            value={urlOrId}
            aria-invalid={Boolean(validationError)}
            aria-describedby={validationError ? "playlist-url-error" : undefined}
            onChange={(event) => {
              setUrlOrId(event.target.value);
              setValidationError("");
              setRequestError("");
              setConflict(null);
            }}
          />
          {validationError && (
            <p className={styles.importValidationError} id="playlist-url-error">
              {validationError}
            </p>
          )}
          {requestError && (
            <p className={styles.importRequestError} role="alert">
              {requestError}
            </p>
          )}

          <div className={styles.importDialogFooter}>
            <span>Somente playlists públicas</span>
            <button
              className={styles.importButton}
              type="submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className={styles.buttonSpinner} aria-hidden="true" />
                  Importando…
                </>
              ) : (
                <>
                  <span aria-hidden="true">＋</span>
                  Importar
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
