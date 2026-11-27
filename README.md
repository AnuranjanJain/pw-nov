# Saans

Saans is a Delhi-NCR winter smog assistant for **Challenge 6 · Urban Air Quality Assistant**. It turns an outdoor air reading into a daily plan for households, with practical choices for activity, indoor air, and travel.

## Run locally

Requires Node.js 22.18+ and npm.

```sh
npm ci
npm run dev          # http://127.0.0.1:4173
npm test             # rules and provider failure cases
npm run build        # TypeScript checks and production frontend
npm start            # serve the production build and API
```

The sample experience runs without a key. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to try Gemini. Keep the key on the server. The default model is `gemini-3.1-flash-lite`; set `GEMINI_MODEL` to override it. Run `npm run check:gemini` from the repository root to verify a real provider response without printing the key. Restart the dev server after saving `.env`. If the service cannot respond, the answer is labeled as rule-based.

## Vasudha voice playback

Set `GNANI_API_KEY` in your local `.env` and restart Saans. With sample air data selected, open **Ask Saans** and choose **Listen to the recommendation with Vasudha**. The server derives the same recommendation shown in the plan and sends its script to [Gnani Timbre v3.0](https://docs.gnani.ai/api/TTS/tts-inference) in Indian English. Voice playback is available when the key is configured. For the public Vercel demo, add the key as a sensitive Production environment variable and redeploy.

## Judge walkthrough

1. Open the New Delhi sample and scrub the outlook to compare hours. Toggle **2D view** to see the same readings without the skyline.
2. Under **Your plan for today**, select **Child or sensitive household**, then **Fixed school pickup** and **No purifier**. Watch the priorities and indoor alternative change.
3. Open **Impact and alternatives**. Exposure reduction and avoided tailpipe emissions are distinct effects. Saans does not estimate health outcomes or citywide impacts.
4. Use **Ask Saans** to explain a recommendation, then copy the community checklist. The checklist omits household selections.

## Approach and assumptions

- `src/air.ts` contains the shared decision logic, area list, and synthetic sample scenarios dated 15 January 2025. The displayed index is India CPCB, where higher values indicate poorer air. The selected activity period informs which lower forecast reading is suggested. A fixed schedule preserves the trip, and a lower forecast is never described as safe.
- `src/main.tsx` is the React interface. `server/` validates requests, derives recommendations, and calls Google services. Gemini sees a preset question and the selected advice. It does not select actions, alter readings, or receive a user's raw profile or identity.
- Optional live mode uses Google Maps Air Quality for the three fixed area centers. Set `ENABLE_GOOGLE_AIR=true` and `GOOGLE_MAPS_API_KEY` only after confirming billing, attribution, and quotas. Unavailable or stale current data falls back to labeled samples. A missing forecast leaves the current reading visible. Live readings are explained locally from the displayed data, while Gemini explains sample scenarios.
- Air quality is a location-level estimate. Saans does not measure indoor air or estimate an individual's exposure. General guidance draws on [CPCB](https://airquality.cpcb.gov.in/AQI_India/), [WHO](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication), and the [EPA](https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home).
- The opening film uses an original AI-generated Delhi dawn still, animated as a six-second camera push with FFmpeg. It is an illustration rather than footage of an observed pollution event.

## Deploy and submit

### Vercel

The included Vite configuration builds the dashboard into `dist` and routes the `/api` endpoints to Node functions backed by the same Express app used locally. Link the checkout to a Vercel project, add `GEMINI_API_KEY` as a sensitive Production environment variable, set `SAANS_RELEASE_COMMIT` to the full Git commit SHA, and run `vercel deploy --prod`. Keep local `.env` files out of deployment uploads.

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

The public preview should show a Gemini explanation for the sample using **Ask Saans**. Review the browser console and verify the rules fallback before submitting. Run `npm run check:release -- GITHUB_REPO_URL PUBLIC_PREVIEW_URL` to verify the published commit, branch count, repository size, and live Gemini response on the public preview.

Publish only `main` in a public GitHub repository. Keep the tracked files and Git history below 10 MB, and exclude dependencies, build outputs, and local secrets. Include the public repository URL and preview URL as appropriate after confirming the official submission instructions.
