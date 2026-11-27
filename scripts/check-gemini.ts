import { defaults, makePlan, sampleAir } from '../src/air.ts';
import { explain } from '../server/providers.ts';

const key = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite';

if (!key) {
  console.error('GEMINI_API_KEY is missing. Set it in the local .env file or environment.');
  process.exitCode = 1;
} else {
  const action = makePlan(defaults, sampleAir('delhi'))[0];
  let providerStatus: number | undefined;
  let networkFailure = false;
  const request: typeof fetch = async (url, options) => {
    try {
      const response = await fetch(url, options);
      providerStatus = response.status;
      return response;
    } catch (error) {
      networkFailure = true;
      throw error;
    }
  };
  const answer = await explain(action, action.id, key, model, request);
  if (answer.source === 'gemini') {
    console.log('Gemini returned a valid explanation for the Delhi sample.');
  } else {
    const reason = networkFailure ? 'network error or timeout'
      : providerStatus === 200 ? 'response did not match the explanation format'
      : providerStatus ? `HTTP ${providerStatus}` : 'invalid model identifier';
    console.error(`Gemini check failed (${reason}).`);
    process.exitCode = 1;
  }
}
