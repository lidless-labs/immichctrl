import { getAlbumInfo, getAllAlbums, searchAssets } from "@immich/sdk";

const ALBUM_ASSET_PAGE_SIZE = 1000;

type Album = Awaited<ReturnType<typeof getAlbumInfo>>;
type AlbumAsset = Awaited<ReturnType<typeof searchAssets>>["assets"]["items"][number];

export async function getAlbumAssets(albumId: string, assetCount: number): Promise<AlbumAsset[]> {
  const assets: AlbumAsset[] = [];
  let page: number | undefined;
  const requestedPages = new Set<number>();

  for (;;) {
    if (page !== undefined) {
      if (requestedPages.has(page)) {
        throw new Error(`Album ${albumId} asset search repeated page ${page}.`);
      }
      requestedPages.add(page);
    }
    const result = await searchAssets({
      metadataSearchDto: {
        albumIds: [albumId],
        size: ALBUM_ASSET_PAGE_SIZE,
        ...(page !== undefined ? { page } : {}),
      },
    });
    const pageAssets = result.assets.items;
    if (pageAssets.length === 0) break;
    assets.push(...pageAssets);
    const nextPage = result.assets.nextPage;
    if (nextPage === null || nextPage === undefined) break;
    const parsedPage = Number.parseInt(nextPage, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new Error(`Album ${albumId} asset search returned invalid nextPage ${nextPage}.`);
    }
    page = parsedPage;
  }

  if (assets.length < assetCount) {
    throw new Error(`Album ${albumId} reports ${assetCount} assets, but album search returned ${assets.length}.`);
  }

  return assets;
}

type AlbumWithContract = Album & {
  owner?: Album["albumUsers"][number]["user"];
  ownerId?: string;
  assets?: AlbumAsset[];
};

export async function getAlbumWithAssets(id: string, withoutAssets = false): Promise<AlbumWithContract> {
  const album = await getAlbumInfo({ id });
  const owner = album.albumUsers.find((user) => user.role === "owner")?.user ?? album.albumUsers[0]?.user;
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
