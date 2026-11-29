import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { securityHeaders } from '../server/security.ts';
import { defaults } from '../src/air.ts';

async function fetchOk(url: URL, options?: RequestInit) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(25_000) });
  assert.ok(response.ok, `HTTP ${response.status} from ${url.origin}${url.pathname}`);
  return response;
}

const [repositoryArg, previewArg] = process.argv.slice(2);
try {
  assert.ok(repositoryArg && previewArg, 'Usage: npm run check:release -- GITHUB_REPO_URL PUBLIC_PREVIEW_URL');
  const repository = new URL(repositoryArg);
  const preview = new URL(previewArg);
  assert.equal(repository.origin, 'https://github.com');
  assert.match(repository.pathname, /^\/[\w.-]+\/[\w.-]+\/?$/);
  assert.equal(preview.protocol, 'https:', 'The judging preview must use HTTPS');

  const github = `https://api.github.com/repos${repository.pathname.replace(/\/$|\.git$/g, '')}`;
  const expectedCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const githubRequest = process.env.GH_TOKEN
    ? { headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` } } : undefined;
  const [repoResponse, branchesResponse] = await Promise.all([
    fetchOk(new URL(github), githubRequest),
    fetchOk(new URL(`${github}/branches?per_page=2`), githubRequest),
  ]);
  const repo = await repoResponse.json();
  const branches = await branchesResponse.json();
  assert.equal(repo.private, false, 'GitHub repository must be public');
  assert.equal(repo.default_branch, 'main');
  assert.ok(repo.size < 10_000, 'GitHub reports the repository at or above 10 MB');
  assert.deepEqual(branches.map((branch: { name: string }) => branch.name), ['main'], 'GitHub must contain exactly one branch');
  assert.equal(branches[0].commit.sha, expectedCommit, 'Public main must match the current local commit');
  console.log(`Public main verified at ${expectedCommit.slice(0, 8)}. GitHub reports ${repo.size} KB.`);

  const page = await fetchOk(new URL('/', preview));
  assert.match(await page.text(), /Saans/);
  for (const [header, value] of Object.entries(securityHeaders)) {
    assert.equal(page.headers.get(header), value, `Public page is missing the expected ${header} header`);
  }
  const poster = await fetchOk(new URL('/delhi-dawn.webp', preview));
  assert.match(poster.headers.get('content-type') ?? '', /^image\/webp/);
  await poster.body?.cancel();
  const config = await (await fetchOk(new URL('/api/config', preview))).json();
  assert.equal(config.commit, expectedCommit, 'The public preview must report the released commit');
  assert.equal(config.gemini, true, 'Gemini must be configured on the public preview');
  const air = await (await fetchOk(new URL('/api/air?area=delhi&mode=sample', preview))).json();
  assert.equal(air.source, 'sample');
  let assistantContext: { area: string } | { planToken: string } = { area: 'delhi' };
  if (config.liveProvider === 'open-meteo') {
    const city = await (await fetchOk(new URL('/api/city', preview), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Noida, Uttar Pradesh' }),
    })).json();
    assert.match(city.locationName, /^Noida/);
    assert.equal(city.air.source, 'open-meteo');
    assert.ok(Number.isInteger(city.air.current.aqi));
    assert.ok(Number.isFinite(Date.parse(city.air.current.at)));
    assert.equal(typeof city.air.planToken, 'string', 'The live reading must support Ask Saans');
    assistantContext = { planToken: city.air.planToken };
    console.log(`Public live city search returned modeled US AQI for ${city.locationName}.`);
  }
  const request: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...assistantContext,
      profile: { ...defaults, schedule: 'Fixed school pickup', household: 'Child or sensitive household', purifier: 'No purifier' },
      topic: 'outdoor',
    }),
  };
  const answer = await (await fetchOk(new URL('/api/explain', preview), request)).json();
  assert.equal(answer.source, 'gemini', 'The public preview returned the rules fallback');
  assert.ok(typeof answer.text === 'string' && answer.text.trim());
  console.log(`Public Gemini explained the ${'planToken' in assistantContext ? 'live city' : 'sample'} school-pickup plan.`);

  if (config.voice) {
    const voice = await fetchOk(new URL('/api/voice', preview), request);
    assert.match(voice.headers.get('content-type') ?? '', /^audio\/mpeg/);
    const bytes = (await voice.arrayBuffer()).byteLength;
    assert.ok(bytes > 128 && bytes < 400_000, 'Voice output must be a bounded audio file');
    console.log(`Public Vasudha playback returned ${bytes} bytes of MP3 audio.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Release check failed');
  process.exitCode = 1;
}
