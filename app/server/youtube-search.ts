import { cleanTitle, validLiveChannel } from "../shared/validate.ts";
import type { VideoSearchResult } from "../shared/protocol.ts";

export function youtubeSearch(apiKey: string): (query: string) => Promise<VideoSearchResult[]> {
  return async (query) => {
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    url.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      videoSyndicated: "true",
      maxResults: "8",
      fields: "items(id/videoId,snippet(title,channelTitle,liveBroadcastContent))",
      q: query,
    }).toString();
    const response = await fetch(url, {
      headers: { "X-Goog-Api-Key": apiKey },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("YouTube indisponível");
    const data = await response.json() as { items?: {
      id?: { videoId?: unknown };
      snippet?: { title?: unknown; channelTitle?: unknown; liveBroadcastContent?: string };
    }[] };
    if (!Array.isArray(data.items)) throw new Error("Resposta inválida do YouTube");
    const results: VideoSearchResult[] = [];
    for (const item of data.items) {
      if (item?.snippet?.liveBroadcastContent && item.snippet.liveBroadcastContent !== "none") continue;
      const video = validLiveChannel("youtube", item?.id?.videoId);
      const title = cleanTitle(item?.snippet?.title);
      if (video && title) results.push({ id: video.channel, title, channel: cleanTitle(item.snippet?.channelTitle) ?? "" });
    }
    return results;
  };
}
