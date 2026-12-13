import { describe, expect, it } from "vitest";
import { expectedPosition } from "../shared/playback.ts";
import { parseVideoId } from "../web/youtube.ts";

const pb = { djId: "a", startedAt: 10_000, track: { id: "t", title: "x", duration: 60_000, provider: "local" as const, source: "click-60", durationKnown: true } };

describe("posição esperada", () => {
  it("conta a partir do início e fica entre 0 e a duração", () => {
    expect(expectedPosition(pb, 9_000)).toBe(0);
    expect(expectedPosition(pb, 25_000)).toBe(15_000);
    expect(expectedPosition(pb, 999_000)).toBe(60_000);
  });
});

describe("links do YouTube", () => {
  it("aceita os formatos comuns e recusa o resto", () => {
    expect(parseVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://m.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseVideoId("não é link")).toBeNull();
  });
});

import { embedUrl, parseLiveInput, parseTwitchChannel } from "../web/live.ts";

describe("lives", () => {
  it("entende canais e links da Twitch", () => {
    expect(parseTwitchChannel("Canal_Legal")).toBe("canal_legal");
    expect(parseTwitchChannel("https://www.twitch.tv/Canal_Legal/videos")).toBe("canal_legal");
    expect(parseTwitchChannel("https://kick.com/canal")).toBeNull();
    expect(parseTwitchChannel("nome com espaço")).toBeNull();
    expect(parseLiveInput("youtube", "https://www.youtube.com/live/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("monta o player oficial com o parent da Twitch", () => {
    const url = new URL(embedUrl({ provider: "twitch", channel: "canal", setBy: "a" }, "vhub.example"));
    expect(url.origin).toBe("https://player.twitch.tv");
    expect(url.searchParams.get("channel")).toBe("canal");
    expect(url.searchParams.get("parent")).toBe("vhub.example");
    expect(embedUrl({ provider: "youtube", channel: "dQw4w9WgXcQ", setBy: "a" }, "x")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
  });
});
