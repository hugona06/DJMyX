export interface AudiusTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  streamUrl: string;
}

interface AudiusRawTrack {
  id: string;
  title: string;
  duration: number;
  user?: {
    name?: string;
  };
}

interface AudiusSearchResponse {
  data?: AudiusRawTrack[];
}

const AUDIUS_HOST = "https://discoveryprovider.audius.co";
const APP_NAME = "DJMyx";

export async function searchAudiusTracks(
  query: string,
): Promise<AudiusTrack[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const endpoint = `${AUDIUS_HOST}/v1/tracks/search?query=${encodeURIComponent(trimmed)}&app_name=${APP_NAME}`;
  const response = await fetch(endpoint);
  if (!response.ok) {
    throw new Error("No se pudo consultar el catálogo de Audius.");
  }

  const payload = (await response.json()) as AudiusSearchResponse;
  const items = payload.data ?? [];

  return items.slice(0, 8).map((track) => ({
    id: track.id,
    title: track.title,
    artist: track.user?.name ?? "Artista independiente",
    duration: track.duration ?? 0,
    streamUrl: `${AUDIUS_HOST}/v1/tracks/${encodeURIComponent(track.id)}/stream?app_name=${APP_NAME}`,
  }));
}
