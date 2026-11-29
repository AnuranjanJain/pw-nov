<div align="center">
  <img src="docs/assets/saans-glow.gif" width="900" alt="Saans, the Delhi-NCR urban air quality assistant">
  <p><strong>Plan around winter smog with advice that fits your household.</strong></p>
  <p><a href="https://pw-nov-saans.vercel.app/"><strong>Open Saans</strong></a> · <a href="#video-walkthrough"><strong>Watch the walkthrough</strong></a> · <a href="#run-locally"><strong>Run locally</strong></a></p>
</div>

## Overview

Saans is a Delhi-NCR winter smog assistant for **Challenge 6 · Urban Air Quality Assistant**. Enter a city or choose a sample. Saans helps you compare forecast hours, plan a fixed school pickup, reduce indoor smoke, and find public transport options.

| Air outlook | Household plan | Ask Saans |
| --- | --- | --- |
| Compare hourly AQI, source, and timestamps. | Adapt advice for sensitive people, school schedules, transport, and purifier access. | Get a Gemini explanation or hear the recommendation read by Vasudha. |

> [!IMPORTANT]
> The public city search uses modeled **US AQI** from Open-Meteo and Copernicus CAMS. The three labeled sample scenarios use **India CPCB AQI**. Their numbers and categories should be interpreted on their own scales.

## Video walkthrough

[![Animated preview of the 56-second Saans walkthrough](docs/assets/demo-preview.gif)](https://pw-nov-saans.vercel.app/demo/)

[Play the captioned video](https://pw-nov-saans.vercel.app/demo/) · [Download MP4](https://pw-nov-saans.vercel.app/demo/saans-walkthrough.mp4) · [Read the transcript](docs/walkthrough-transcript.md)

The recording follows the Delhi sample from the forecast to a fixed school pickup, then demonstrates Gemini and Vasudha.

## Screenshots

| Live city search | A plan for a severe day |
| --- | --- |
| ![Mumbai model lookup with the US AQI and model time](docs/assets/live-city.webp) | ![Noida sample with fixed school pickup and no purifier recommendations](docs/assets/personalized-plan.webp) |

<details>
<summary>See Ask Saans with Gemini and Vasudha</summary>

![Ask Saans panel showing the explanation and audio controls](docs/assets/assistant.webp)

</details>

## Run locally

Requires Node.js 22.18+ and npm.

```sh
npm ci
npm run dev          # http://127.0.0.1:4173
npm run lint         # TypeScript lint checks
npm test             # rules, API, media budget, and provider failure cases
npm run test:coverage # line and branch coverage for shared rules and server modules
npm run build        # TypeScript checks and production frontend
npm start            # serve the production build and API
```

The sample experience runs without a key. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to try Gemini. Keep the key on the server. The default model is `gemini-3.1-flash-lite`; set `GEMINI_MODEL` to override it. Run `npm run check:gemini` from the repository root to verify a real provider response without printing the key. Restart the dev server after saving `.env`. If the service cannot respond, the answer is labeled as rule-based.

## Search a city for live AQI

The public demo uses [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) and Copernicus CAMS for current model estimates and hourly forecasts. Searches are limited to Indian towns and cities, with location data from [GeoNames](https://www.geonames.org/). The model reports **US AQI** and can cover an area much larger than a neighbourhood. The initial demo and the optional Google air provider use **India CPCB AQI**. Saans uses the category thresholds appropriate to each scale.

To run the noncommercial model demo locally, set `ENABLE_OPEN_METEO=true` and leave `ENABLE_GOOGLE_AIR=false`. A configured Google provider takes precedence. To use Google instead, in `.env` (or Vercel’s Production environment variables), set:

```dotenv
GOOGLE_MAPS_API_KEY=your_server_key
ENABLE_GOOGLE_AIR=true
```

In the key’s Google Cloud project, link an active billing account and enable both **Geocoding API** and **Air Quality API**. Restrict the server key to these APIs and set provider quotas. A browser-referrer-only key will not work for server requests. Restart locally or redeploy after setting the variables. Under **Search an Indian city**, enter a city such as `Mumbai` or `Mumbai, Maharashtra` and select **Get AQI**. The page displays the resolved city, the provider’s AQI scale and timestamp, and the forecast when available. An unrecognized city or unavailable reading leaves the previous view in place. The sample scenarios remain selectable. [Geocoding setup](https://developers.google.com/maps/documentation/geocoding/get-api-key) · [Air Quality billing](https://developers.google.com/maps/documentation/air-quality/usage-and-billing)

## Vasudha voice playback

Set `GNANI_API_KEY` in your local `.env` and restart Saans. Open **Ask Saans** in a live or sample plan and choose **Listen to the recommendation with Vasudha**. The server derives the same recommendation shown in the plan and sends its script to [Gnani Timbre v3.0](https://docs.gnani.ai/api/TTS/tts-inference) in Indian English. Voice playback is available when the key is configured. For the public Vercel demo, add the key as a sensitive Production environment variable and redeploy.

## Judge walkthrough

1. Search for `Noida, Uttar Pradesh` and check the source, AQI scale, and reading time. Compare the available forecast hours. For a repeatable severe scenario, return to samples and choose Noida at India CPCB AQI 438.
2. Under **Your plan for today**, select **Child or sensitive household**, then **Fixed school pickup** and **No purifier**. Watch the priorities and indoor alternative change.
3. Open **Impact and alternatives**. Exposure reduction and avoided tailpipe emissions are distinct effects. Saans does not estimate health outcomes or citywide impacts.
4. Open **Plan a transit trip in Google Maps** to start a transit route from the selected area. Enter your destination on Google Maps.
5. Use **Ask Saans** to explain the school pickup plan with Gemini or hear it with Vasudha. Then copy the community checklist. It includes the selected area, timestamp, and forecast but leaves out household selections.

## Approach and assumptions

- `src/air.ts` contains the shared decision logic, area list, and synthetic sample scenarios dated 15 January 2025. The samples use India CPCB, where higher values indicate poorer air. The plan identifies lower forecast readings inside the selected activity period and clearly labels any suggestion outside it. It preserves fixed pickup times.
- `src/App.tsx` coordinates the dashboard. Separate components handle the opening film, forecast controls, daily plan, assistant, and community checklist. `src/air.ts` keeps the decisions reusable across the browser and server. `server/` validates requests and calls the configured providers. For live readings, the server signs the validated AQI snapshot for up to 15 minutes. Ask Saans uses it to recompute the plan without fetching AQI again. Gemini receives the preset question and selected advice. If the snapshot expires, refresh the city reading to resume Gemini or voice. The page continues to show the rule-based plan.
- Optional live mode uses Google Maps Air Quality for a searched Indian city or one of the three preset areas. Set `ENABLE_GOOGLE_AIR=true` and `GOOGLE_MAPS_API_KEY` only after confirming billing, attribution, and quotas. Unavailable or stale current data falls back to labeled samples. A missing forecast leaves the current reading visible.
- Air quality is a location-level estimate. Saans does not measure indoor air or estimate an individual's exposure. General guidance draws on [CPCB](https://airquality.cpcb.gov.in/AQI_India/), [WHO](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication), and the [EPA](https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home).
- The opening film uses an original AI-generated Delhi dawn still, animated as a six-second camera push with FFmpeg. The same scene has six AQI illustrations. The hero picks one based on the severity band for the current AQI scale, even for other cities. These images are illustrative and do not show real-time visibility.

## Google services and availability

| Service | Where it is used | Public demo behavior |
| --- | --- | --- |
| Gemini Developer API | **Ask Saans** explains a server-selected recommendation | Live, with a rules fallback |
| Google Maps URLs | **Greener travel** opens transit directions from the selected area | Enabled without a Maps key |
| Google Maps Geocoding API | Resolves a submitted Indian city to a city-centre location | Available when Maps is configured |
| Google Maps Air Quality API | Fetches current conditions and hourly forecasts in the India CPCB index | Optional. The app starts with a labeled sample even when live search is configured. |
| Open-Meteo / Copernicus CAMS | Indian city search, modeled current US AQI, PM₂.₅, and six forecast hours when available | Enabled for the public noncommercial demo. The interface and shared checklist name the source and scale. |

The sample flow, Open-Meteo lookup, and Google Maps transit links work with no keys. To enable live air data on another deployment, restrict the server key to Geocoding and Air Quality, set quotas, and confirm billing. Gemini and Gnani credentials stay on the server.

## Verification and security

The current release passed automated unit, HTTP, and browser checks. The coverage report measures the shared rules and server modules.

Install the Playwright Chromium browser once, then run the browser suite. Set `CHROMIUM_EXECUTABLE` if using an existing Chrome or Chromium binary.

```sh
npx playwright install chromium
npm run test:e2e
npx playwright install firefox webkit
npm run test:cross-browser
```

The browser tests cover severe smog, fixed pickup, provider outage fallback, spoken recommendations, keyboard navigation, reduced motion, and axe WCAG A/AA checks. The HTTP tests check stale and fresh Maps data, duplicate Gemini requests, voice rate limits, and malformed or cross-site requests. GitHub Actions runs lint, coverage, and browser tests across Chromium, Firefox, and WebKit. Every Vercel build runs lint and the backend and rules suite with 95% line and 80% branch coverage gates. The public release check verifies the deployed commit, security headers, and live provider outputs.

Production sends a restrictive Content Security Policy, blocks framing, and disables browser access to the camera, microphone, and geolocation. Paid endpoints accept only JSON containing the app’s known choices. Shared results are stored in bounded per-instance memory. There are no accounts or stored user profiles.

## Efficiency checks

| Measure | First submission | Updated |
| --- | ---: | ---: |
| Opening video | 439,022 bytes | 201,072 bytes |
| Mobile opening poster | 122,734 bytes | 22,980 bytes |
| Film and poster on mobile | 561,756 bytes | 224,052 bytes |

The page preloads a screen-sized poster for the default sample and fetches only the active background. The film is available for the default New Delhi sample. It waits until it is visible and the browser can start it, pauses offscreen, and is skipped in reduced-motion or data-saving mode. Tests cap the mobile opening assets at 250 KB and the uncompressed first-load JavaScript and CSS at 285 KB. Vasudha returns a complete 64 kbps MP3 file in a single response. The same pickup recommendation produced an 86,784-byte MP3 in a live local check.

Each active server instance coalesces concurrent requests for identical AI outputs and retains successful results for up to ten minutes. Gemini explanations and MP3 audio are bounded by item count, and audio is also bounded by size. Rules fallbacks and provider errors remain retryable. Cache hits use no provider quota. Optional Google Maps Air Quality responses are outside this cache. Successful open-data estimates are reused for five minutes on each instance; stale and failed results are never stored.

## Deploy and submit

### Vercel

The included Vite configuration builds the dashboard into `dist` and routes the `/api` endpoints to Node functions backed by the same Express app used locally. Link the checkout to a Vercel project, add `GEMINI_API_KEY` as a sensitive Production environment variable, set `ENABLE_OPEN_METEO=true` for the noncommercial model demo, set `SAANS_RELEASE_COMMIT` to the full Git commit SHA, and run `vercel deploy --prod`. Keep local `.env` files out of deployment uploads.

### Cloud Run

Build the included Dockerfile for Google Cloud Run. Use request-based billing with zero minimum instances and a low maximum (start with one), put the Gemini key in Secret Manager, and set a budget alert and provider quotas before allowing public traffic. Keep live Google Maps data disabled for the first judging demo. The application limits provider requests per active instance.

For a billing-enabled project, create a Secret Manager secret named `saans-gemini-api-key`. Grant the dedicated Cloud Run service account Secret Accessor on that secret. After authenticating `gcloud`, deploy from the repository root:

```sh
gcloud run deploy saans --source=. --project=PROJECT_ID --region=asia-south1 \
  --service-account=saans-runtime@PROJECT_ID.iam.gserviceaccount.com \
  --allow-unauthenticated --min=0 --max=1 --cpu-throttling \
  --update-env-vars="ENABLE_GOOGLE_AIR=false,SAANS_RELEASE_COMMIT=$(git rev-parse HEAD)" \
  --update-secrets=GEMINI_API_KEY=saans-gemini-api-key:latest
```

The public preview should show a Gemini explanation for a searched city using **Ask Saans**. Review the browser console and verify the rules fallback before submitting. Run `npm run check:release -- GITHUB_REPO_URL PUBLIC_PREVIEW_URL` to verify the published commit, branch count, repository size, and live Gemini and optional Vasudha responses on the public preview.

Publish only `main` in a public GitHub repository. Keep the tracked files and Git history below 10 MB, and exclude dependencies, build outputs, and local secrets. Include the public repository URL and preview URL as appropriate after confirming the official submission instructions.
