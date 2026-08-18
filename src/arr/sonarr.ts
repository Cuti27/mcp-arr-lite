import type { ArrClient } from './client.js';
import type { Indexer } from './indexer.js';

export interface LookupResult {
  id?: number;
  tvdbId?: number;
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

export interface Episode {
  id: number;
  title?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  [key: string]: unknown;
}

export function posterUrl(result: LookupResult): string | undefined {
  if (result.remotePoster) return result.remotePoster;
  const poster = result.images?.find((i) => i.coverType === 'poster');
  return poster?.url;
}

export async function lookupSeries(client: ArrClient, term: string): Promise<LookupResult[]> {
  return client.get<LookupResult[]>('/api/v3/series/lookup', { term });
}

export async function addSeries(
  client: ArrClient,
  input: {
    tvdbId: number;
    title: string;
    qualityProfileId: number;
    rootFolderPath: string;
    monitored: boolean;
    search: boolean;
    languageProfileId?: number;
    seasonFolder?: boolean;
  }
): Promise<LookupResult> {
  return client.post<LookupResult>('/api/v3/series', {
    tvdbId: input.tvdbId,
    title: input.title,
    qualityProfileId: input.qualityProfileId,
    rootFolderPath: input.rootFolderPath,
    monitored: input.monitored,
    languageProfileId: input.languageProfileId,
    seasonFolder: input.seasonFolder,
    addOptions: { searchForMissingEpisodes: input.search },
  });
}

export async function getSeriesEpisodes(client: ArrClient, seriesId: number): Promise<Episode[]> {
  return client.get<Episode[]>('/api/v3/episode', { seriesId });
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

export async function resolveSeriesProfile(
  client: ArrClient,
  qualityProfileId?: number
): Promise<number> {
  if (qualityProfileId) return qualityProfileId;
  const profiles = await getQualityProfiles(client);
  if (profiles.length === 0) throw new Error('No quality profiles configured in Sonarr');
  return profiles[0].id;
}

export async function resolveSeriesRootFolder(
  client: ArrClient,
  rootFolderPath?: string
): Promise<string> {
  if (rootFolderPath) return rootFolderPath;
  const folders = await getRootFolders(client);
  if (folders.length === 0) throw new Error('No root folders configured in Sonarr');
  return folders[0].path;
}

export async function searchSeriesReleases(
  client: ArrClient,
  episodeIds: number[],
  indexerId?: number
): Promise<Release[]> {
  return client.get<Release[]>('/api/v3/release', {
    episodeId: episodeIds.length === 1 ? episodeIds[0] : undefined,
    episodeIds: episodeIds.length > 1 ? episodeIds.join(',') : undefined,
    indexerId,
  });
}

export async function grabSeriesRelease(client: ArrClient, guid: string, indexerId?: number): Promise<void> {
  await client.postNoContent('/api/v3/release', { guid, indexerId });
}
