// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useYouTubePlayerSync } from "../../src/components/use-youtube-player-sync";

const fakePlayer = {
  destroy: vi.fn(),
  getCurrentTime: vi.fn(() => 0),
  pauseVideo: vi.fn(),
  playVideo: vi.fn(),
  seekTo: vi.fn(),
};

let playerInstances = 0;

function PlayerHarness({
  initialSeekSeconds,
}: {
  initialSeekSeconds: number | null;
}) {
  const { containerRef, currentTimeSeconds, seekTo } = useYouTubePlayerSync({
    videoId: "video-123",
    notes: [],
    durationSeconds: 600,
    initialSeekSeconds,
  });

  return (
    <>
      <div ref={containerRef} />
      <output data-testid="current-time">{currentTimeSeconds}</output>
      <button type="button" onClick={() => seekTo(125)}>
        Ir para nota
      </button>
    </>
  );
}

beforeEach(() => {
  playerInstances = 0;
  fakePlayer.destroy.mockReset();
  fakePlayer.getCurrentTime.mockReset();
  fakePlayer.getCurrentTime.mockReturnValue(0);
  fakePlayer.seekTo.mockReset();
  Object.defineProperty(window, "YT", {
    configurable: true,
    value: {
      Player: class {
        constructor(
          _target: HTMLDivElement,
          options: {
            events: {
              onReady: (event: { target: typeof fakePlayer }) => void;
            };
          },
        ) {
          playerInstances += 1;
          queueMicrotask(() => options.events.onReady({ target: fakePlayer }));
        }
      },
      PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "YT");
});

describe("useYouTubePlayerSync", () => {
  it("preserves a note seek when saved progress changes for the same video", async () => {
    const view = render(<PlayerHarness initialSeekSeconds={10} />);

    await waitFor(() => {
      expect(fakePlayer.seekTo).toHaveBeenCalledWith(10, true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Ir para nota" }));
    expect(fakePlayer.seekTo).toHaveBeenLastCalledWith(125, true);

    view.rerender(<PlayerHarness initialSeekSeconds={125} />);

    await waitFor(() => {
      expect(screen.getByTestId("current-time").textContent).toBe("125");
    });
    expect(playerInstances).toBe(1);
    expect(fakePlayer.destroy).not.toHaveBeenCalled();
  });
});
