export function resolveCoverUrl(coverUrl: string | null): string | null {
  if (!coverUrl) return null;
  if (coverUrl === '/IMG_4274.jpeg' || coverUrl === 'IMG_4274.jpeg') {
    return `${import.meta.env.BASE_URL}IMG_4274.jpeg`;
  }
  return coverUrl;
}
