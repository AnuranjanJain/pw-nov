import { areas, choices, makePlan, sampleAir, topics, type Area, type LiveAir, type Profile, type Topic } from '../src/air.ts';

export function isArea(value: unknown): value is Area {
  return typeof value === 'string' && Object.hasOwn(areas, value);
}

function isTopic(value: unknown): value is Topic {
  return typeof value === 'string' && Object.hasOwn(topics, value);
}

const profileFields = Object.entries(choices);

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== profileFields.length) return false;
  const fields = value as Record<string, unknown>;
  return profileFields.every(([key, options]) =>
    Object.hasOwn(fields, key) && (options as readonly unknown[]).includes(fields[key]));
}

export function recommendation(body: unknown, readPlan: (token: string) => LiveAir | undefined) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 3) return;
  const { area, planToken, profile, topic } = body as Record<string, unknown>;
  if (!isProfile(profile) || !isTopic(topic)) return;
  if (isArea(area) && planToken === undefined) {
    const action = makePlan(profile, sampleAir(area)).find((item) => item.id === topic);
    if (action) return { action, topic, voiceIntro: `Here is your sample air quality recommendation for ${areas[area].name}.` };
  } else if (area === undefined && typeof planToken === 'string') {
    const air = readPlan(planToken);
    if (!air) return { expired: true } as const;
    const action = makePlan(profile, air).find((item) => item.id === topic);
    if (action) return { action, topic, voiceIntro: 'Here is your recommendation for the current city air outlook.' };
  }
}
