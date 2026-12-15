export interface JamendoTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  streamUrl: string;
  license: string;
}

interface JamendoRawTrack {
  id: string;
  name: string;
  artist_name: string;
  duration: number;
  audio: string;
  license_ccurl?: string;
}

interface JamendoSearchResponse {
  headers?: {
    status?: string;
    error_message?: string;
  };
  results?: JamendoRawTrack[];
}

const JAMENDO_API_URL = "https://api.jamendo.com/v3.0/tracks/";
const STORAGE_KEY = "djmyx_jamendo_client_id";

export function getSavedJamendoClientId(): string {
  const envId = import.meta.env.VITE_JAMENDO_CLIENT_ID;
  if (typeof envId === "string" && envId.trim().length > 0) {
    return envId.trim();
  }
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  }
  return "";
}

export function saveJamendoClientId(clientId: string): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, clientId.trim());
  }
}

export async function searchJamendoTracks(
  query: string,
  clientId: string,
): Promise<JamendoTrack[]> {
  const trimmedQuery = query.trim();
  const trimmedKey = clientId.trim();
  if (!trimmedQuery || !trimmedKey) return [];

  const params = new URLSearchParams({
    client_id: trimmedKey,
    format: "json",
    limit: "8",
    namesearch: trimmedQuery,
    audioformat: "mp32",
  });

  const response = await fetch(`${JAMENDO_API_URL}?${params.toString()}`);
  if (!response.ok) {
    throw new Error("No se pudo conectar con la API de Jamendo.");
  }

  const payload = (await response.json()) as JamendoSearchResponse;
  if (payload.headers?.status === "failed") {
    throw new Error(
      payload.headers.error_message || "Client ID de Jamendo no válido.",
    );
  }

  const items = payload.results ?? [];
  return items
    .filter((item) => Boolean(item.audio))
    .map((item) => ({
      id: item.id,
      title: item.name,
      artist: item.artist_name || "Artista Creative Commons",
      duration: item.duration ?? 0,
      streamUrl: item.audio,
      license: item.license_ccurl ? "Creative Commons" : "Jamendo Free",
    }));
}
