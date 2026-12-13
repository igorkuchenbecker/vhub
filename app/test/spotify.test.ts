import { describe, expect, it } from "vitest";
import { parseSpotifyLink, spotifyTrackUrl, toTrackInput } from "../shared/spotify.ts";

const ID = "37i9dQZF1DXcBWIGoYBM5M";

describe("links do Spotify", () => {
  it("aceita links de playlist, álbum e faixa, com ou sem /intl-xx/, e URIs", () => {
    expect(parseSpotifyLink(`https://open.spotify.com/playlist/${ID}?si=abc`)).toEqual({ kind: "playlist", id: ID });
    expect(parseSpotifyLink(`https://open.spotify.com/intl-pt/track/${ID}`)).toEqual({ kind: "track", id: ID });
    expect(parseSpotifyLink(`  spotify:album:${ID} `)).toEqual({ kind: "album", id: ID });
  });

  it("recusa outros sites, tipos e ids", () => {
    expect(parseSpotifyLink(`https://evil.example/playlist/${ID}`)).toBeNull();
    expect(parseSpotifyLink(`https://open.spotify.com/artist/${ID}`)).toBeNull();
    expect(parseSpotifyLink("https://open.spotify.com/track/curto")).toBeNull();
    expect(parseSpotifyLink("qualquer coisa")).toBeNull();
  });

  it("monta o link de volta da faixa", () => {
    expect(spotifyTrackUrl(ID)).toBe(`https://open.spotify.com/track/${ID}`);
  });
});

describe("faixa da Web API para a lista do DJ", () => {
  const images = [
    { url: "https://i.scdn.co/image/big", width: 640 },
    { url: "https://i.scdn.co/image/mid", width: 300 },
    { url: "https://i.scdn.co/image/small", width: 64 },
  ];

  it("usa título, artistas, duração e a menor capa com pelo menos 200 px", () => {
    const t = toTrackInput({ type: "track", id: ID, name: "Música", duration_ms: 1234, artists: [{ name: "A" }, { name: "B" }], album: { images } });
    expect(t).toEqual({ provider: "spotify", source: ID, title: "Música", duration: 1234, artist: "A, B", image: "https://i.scdn.co/image/mid" });
  });

  it("usa a capa do álbum para faixas que vêm sem ela", () => {
    expect(toTrackInput({ id: ID, name: "x", duration_ms: 1 }, { images })?.image).toBe("https://i.scdn.co/image/mid");
  });

  it("deixa de fora episódios, arquivos locais e itens sem id", () => {
    expect(toTrackInput({ type: "episode", id: ID, name: "x", duration_ms: 1 })).toBeNull();
    expect(toTrackInput({ type: "track", id: null, name: "x", duration_ms: 1, is_local: true })).toBeNull();
    expect(toTrackInput(null)).toBeNull();
  });
});
