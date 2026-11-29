import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Air, LiveAir } from '../src/air.ts';
import { isAir, maxPlanTokenLength } from '../src/air-response.ts';

const minute = 60_000;

export function createPlanContext(secret?: string) {
  const key = secret && createHmac('sha256', secret).update('saans:live-plan:v1').digest();
  const sign = (payload: string) => createHmac('sha256', key || '').update(payload).digest('base64url');

  return {
    attach(air: Air, now = Date.now()): Air {
      if (!key || air.source === 'sample') return air;
      const maxAge = air.source === 'google' ? 120 : 180;
      const expires = Math.min(now + 15 * minute, Date.parse(air.current.at) + maxAge * minute);
      if (expires <= now) return air;
      const { current, forecast, source } = air;
      const payload = Buffer.from(JSON.stringify({ expires, current, forecast, source })).toString('base64url');
      const planToken = `${payload}.${sign(payload)}`;
      return planToken.length <= maxPlanTokenLength ? { ...air, planToken } : air;
    },

    read(token: string, now = Date.now()): LiveAir | undefined {
      if (!key || token.length > maxPlanTokenLength) return;
      const match = /^([\w-]+)\.([\w-]{43})$/.exec(token);
      if (!match) return;
      const [, payload, signature] = match;
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) return;
      // Only snapshots created by attach() get past the signature check.
      const snapshot: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!isAir(snapshot) || snapshot.source === 'sample') return;
      const { expires } = snapshot as Air & { expires?: number };
      if (typeof expires !== 'number' || expires <= now) return;
      return { current: snapshot.current, forecast: snapshot.forecast, source: snapshot.source };
    },
  };
}
