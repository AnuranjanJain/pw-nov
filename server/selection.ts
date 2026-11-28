import { areas, choices, makePlan, sampleAir, topics, type Area, type Profile, type Topic } from '../src/air.ts';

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

export function sampleRecommendation(body: unknown) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 3) return;
  const { area, profile, topic } = body as Record<string, unknown>;
  if (!isArea(area) || !isProfile(profile) || !isTopic(topic)) return;
  const action = makePlan(profile, sampleAir(area)).find((item) => item.id === topic);
  if (action) return { action, area, topic };
}
