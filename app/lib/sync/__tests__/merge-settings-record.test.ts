import { beforeEach, describe, expect, it } from "vitest";
import { mergeSettingsRecord } from "../entity-mergers";

const SYNCED_KEY = "app-settings";
const LOCAL_UI_KEY = "app-ui-settings";

beforeEach(() => {
  localStorage.clear();
});

describe("mergeSettingsRecord — synced-key filtering", () => {
  it("ignores device-local theme and UI fields from a remote payload", async () => {
    localStorage.setItem(SYNCED_KEY, JSON.stringify({ updatedAt: 100 }));

    await mergeSettingsRecord({
      settings: {
        theme: "dark",
        colorTheme: "nord",
        fontSize: 120,
        zenMode: true,
        readerLayout: "spread",
      },
      updatedAt: 1000,
    });

    expect(JSON.parse(localStorage.getItem(SYNCED_KEY)!)).toEqual({ updatedAt: 100 });
    expect(localStorage.getItem(LOCAL_UI_KEY)).toBeNull();
  });

  it("never reads or writes the local UI bucket", async () => {
    localStorage.setItem(
      LOCAL_UI_KEY,
      JSON.stringify({
        colorTheme: "dracula",
        zenMode: true,
        sidebarCollapsed: true,
        libraryView: "table",
      }),
    );

    await mergeSettingsRecord({
      settings: {
        theme: "dark",
        colorTheme: "nord",
        zenMode: false,
        sidebarCollapsed: false,
      },
      updatedAt: 5000,
    });

    const localUI = JSON.parse(localStorage.getItem(LOCAL_UI_KEY)!);
    expect(localUI).toEqual({
      colorTheme: "dracula",
      zenMode: true,
      sidebarCollapsed: true,
      libraryView: "table",
    });
  });

  it("returns silently when remote payload has no settings field", async () => {
    await mergeSettingsRecord({ updatedAt: 1000 });
    expect(localStorage.getItem(SYNCED_KEY)).toBeNull();
    expect(localStorage.getItem(LOCAL_UI_KEY)).toBeNull();
  });
});
