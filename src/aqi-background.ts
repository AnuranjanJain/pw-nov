import { category } from './air.ts';

type Band = ReturnType<typeof category>;
type Background = { desktop: string; mobile: string };

function artwork(slug: string): Background {
  const path = `/aqi-backgrounds/${slug}`;
  return { desktop: `${path}.webp`, mobile: `${path}-mobile.webp` };
}

export const aqiBackgrounds = {
  Good: artwork('good'),
  Satisfactory: artwork('satisfactory'),
  Moderate: artwork('moderate'),
  Poor: artwork('poor'),
  'Very poor': { desktop: '/delhi-dawn.webp', mobile: '/delhi-dawn-mobile.webp' },
  Severe: artwork('severe'),
} satisfies Record<Band, Background>;
