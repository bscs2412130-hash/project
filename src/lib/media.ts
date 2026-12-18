import sunStruckCover from '@/IMG_4274.jpeg';

export function resolveCoverUrl(coverUrl: string | null): string | null {
  if (!coverUrl) return null;
  if (coverUrl === '/IMG_4274.jpeg' || coverUrl === 'IMG_4274.jpeg') return sunStruckCover;
  return coverUrl;
}
