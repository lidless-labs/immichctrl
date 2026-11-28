import { getAlbumInfo, getAllAlbums, searchAssets } from "@immich/sdk";

const ALBUM_ASSET_PAGE_SIZE = 1000;

type Album = Awaited<ReturnType<typeof getAlbumInfo>>;
type AlbumAsset = Awaited<ReturnType<typeof searchAssets>>["assets"]["items"][number];

export async function getAlbumAssets(albumId: string, assetCount: number): Promise<AlbumAsset[]> {
  const assets: AlbumAsset[] = [];
  let page = 1;
  let total: number | undefined;

  do {
    const result = await searchAssets({
      metadataSearchDto: { albumIds: [albumId], size: ALBUM_ASSET_PAGE_SIZE, page },
    });
    if (total === undefined) {
      total = result.assets.total;
      if (assetCount > 0 && total === 0) {
        throw new Error(`Album ${albumId} reports ${assetCount} assets, but album search returned none.`);
      }
    } else if (result.assets.total !== total) {
      throw new Error(`Album ${albumId} asset search total changed during pagination.`);
    }

    const pageAssets = result.assets.items;
    if (pageAssets.length === 0 && assets.length < total) {
      throw new Error(`Album ${albumId} asset search stopped at ${assets.length} of ${total} assets.`);
    }
    assets.push(...pageAssets);
    if (assets.length > total) {
      throw new Error(`Album ${albumId} asset search returned more than its reported total of ${total}.`);
    }
    page += 1;
  } while (assets.length < (total ?? 0));

  return assets;
}

type AlbumWithContract = Album & {
  owner?: Album["albumUsers"][number]["user"];
  ownerId?: string;
  assets?: AlbumAsset[];
};

export async function getAlbumWithAssets(id: string, withoutAssets = false): Promise<AlbumWithContract> {
  const album = await getAlbumInfo({ id });
  const owner = album.albumUsers[0]?.user;
  const summary: AlbumWithContract = {
    ...album,
    ...(owner ? { owner, ownerId: owner.id } : {}),
  };
  if (withoutAssets) return summary;
  return { ...summary, assets: await getAlbumAssets(id, album.assetCount) };
}

export async function buildAssetAlbumIndex(): Promise<Map<string, { id: string; name: string }[]>> {
  const map = new Map<string, { id: string; name: string }[]>();
  const albums = await getAllAlbums({});
  for (const album of albums) {
    const assets = await getAlbumAssets(album.id, album.assetCount);
    for (const asset of assets) {
      const memberships = map.get(asset.id) ?? [];
      memberships.push({ id: album.id, name: album.albumName });
      map.set(asset.id, memberships);
    }
  }
  return map;
}
