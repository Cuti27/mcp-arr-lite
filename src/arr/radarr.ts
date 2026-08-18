import type { ArrClient } from './client.js';
import type { Indexer } from './indexer.js';

export interface LookupResult {
  id?: number;
  tmdbId?: number;
  title: string;
  year?: number;
  overview?: string;
  remotePoster?: string;
  images?: Array<{ coverType: string; url: string }>;
  qualityProfileId?: number;
  rootFolderPath?: string;
  [key: string]: unknown;
}

export interface Release {
  guid: string;
  title?: string;
  indexerId?: number;
  indexer?: string;
  quality?: { quality?: { id?: number; name?: string } };
  size?: number;
  downloadUrl?: string;
  [key: string]: unknown;
}

export function posterUrl(result: LookupResult): string | undefined {
  if (result.remotePoster) return result.remotePoster;
  const poster = result.images?.find((i) => i.coverType === 'poster');
  return poster?.url;
}

export async function lookupMovie(client: ArrClient, term: string): Promise<LookupResult[]> {
  return client.get<LookupResult[]>('/api/v3/movie/lookup', { term });
}

export async function addMovie(
  client: ArrClient,
  input: {
    tmdbId: number;
    title: string;
    qualityProfileId: number;
    rootFolderPath: string;
    monitored: boolean;
    search: boolean;
  }
): Promise<LookupResult> {
  return client.post<LookupResult>('/api/v3/movie', {
    tmdbId: input.tmdbId,
    title: input.title,
    qualityProfileId: input.qualityProfileId,
    rootFolderPath: input.rootFolderPath,
    monitored: input.monitored,
    addOptions: { searchForMovie: input.search },
  });
}

export interface QualityProfile {
  id: number;
  name: string;
  [key: string]: unknown;
}

export interface RootFolder {
  id: number;
  path: string;
  accessible?: boolean;
  [key: string]: unknown;
}

export async function getQualityProfiles(client: ArrClient): Promise<QualityProfile[]> {
  return client.get<QualityProfile[]>('/api/v3/qualityprofile');
}

export async function getRootFolders(client: ArrClient): Promise<RootFolder[]> {
  return client.get<RootFolder[]>('/api/v3/rootfolder');
}

export async function resolveMovieProfile(
  client: ArrClient,
  qualityProfileId?: number
): Promise<number> {
  if (qualityProfileId) return qualityProfileId;
  const profiles = await getQualityProfiles(client);
  if (profiles.length === 0) throw new Error('No quality profiles configured in Radarr');
  return profiles[0].id;
}

export async function resolveMovieRootFolder(
  client: ArrClient,
  rootFolderPath?: string
): Promise<string> {
  if (rootFolderPath) return rootFolderPath;
  const folders = await getRootFolders(client);
  if (folders.length === 0) throw new Error('No root folders configured in Radarr');
  return folders[0].path;
}

export async function searchMovieReleases(
  client: ArrClient,
  movieId: number,
  indexerId?: number
): Promise<Release[]> {
  return client.get<Release[]>('/api/v3/release', { movieId, indexerId });
}

export async function grabMovieRelease(client: ArrClient, guid: string, indexerId?: number): Promise<void> {
  await client.postNoContent('/api/v3/release', { guid, indexerId });
}
