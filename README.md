# Redline — AI Resume Analyzer

Static frontend (HTML/CSS/JS, PDF text extraction client-side via pdf.js) +
one Netlify Function (`netlify/functions/analyze.js`) that calls the
Anthropic Messages API server-side, so your API key never reaches the browser.

## Why you can't just get a link from me

I can build and hand you the full project, but I can't push it to *your*
GitHub or click "Deploy" inside *your* Netlify account — that requires your
credentials. The steps below take about 5 minutes and end with a live
`https://your-site.netlify.app` URL.

## 1. Get an Anthropic API key

Console → https://console.anthropic.com/settings/keys → Create Key.
This is separate from a claude.ai subscription; API usage is billed
per-token (this app's calls run a few cents per 100 analyses on Sonnet).

## 2. Push this folder to GitHub

```bash
cd resume-analyzer
git init
git add .
git commit -m "Resume analyzer"
gh repo create resume-analyzer --public --source=. --push
# or manually: create a repo on github.com, then
# git remote add origin <your-repo-url> && git branch -M main && git push -u origin main
```

## 3. Import into Netlify

1. https://app.netlify.com → **Add new site → Import an existing project**
2. Pick the GitHub repo you just pushed
3. Build settings: leave **Build command** empty, **Publish directory** = `.`
   (already set in `netlify.toml`, so Netlify should auto-detect it)
4. Before the first deploy (or right after, then redeploy), go to
   **Site configuration → Environment variables** and add:
   - `ANTHROPIC_API_KEY` = `sk-ant-...` (your key from step 1)
5. Deploy. Netlify gives you a working `https://<random-name>.netlify.app`
   link immediately — rename it under **Site configuration → Site details →
   Change site name** if you want a nicer subdomain.

## 4. (Optional) Test locally first

```bash
npm install -g netlify-cli
netlify login
netlify link          # or: netlify init
netlify env:set ANTHROPIC_API_KEY sk-ant-...
netlify dev            # serves site + functions on http://localhost:8888
```

`netlify dev` runs the function locally, so `/.netlify/functions/analyze`
resolves without any deploy.

## How it works

- `index.html` / `styles.css` / `script.js` — static frontend, no build step.
- User pastes resume text or uploads a `.pdf`/`.txt`; PDFs are parsed
  client-side with `pdf.js` (text-layer extraction — scanned/image-only PDFs
  won't extract cleanly since there's no OCR step here).
- `script.js` POSTs `{ resumeText, jobDescription }` to
  `/.netlify/functions/analyze`.
- The function injects both into a system+user prompt instructing Claude to
  return strict JSON (score, ATS score, strengths/weaknesses, keyword gaps
  vs. the job description, rewritten bullets, formatting red flags), calls
  `api.anthropic.com/v1/messages` with your server-side key, parses the JSON,
  and returns it.
- The frontend renders that JSON into the report pane. No database, no
  auth, no data retention — each request is stateless.

## Things worth knowing / limitations

- **Cost control**: resume text is truncated to 15k chars, job description to
  6k, `max_tokens` capped at 2200 — keeps runaway costs bounded, but very long
  resumes get cut off. Raise the limits in `analyze.js` if needed.
- **Model choice**: `analyze.js` uses `claude-sonnet-5`. Swap to
  `claude-haiku-4-5-20251001` for a cheaper/faster option if you're expecting
  high volume, or `claude-opus-4-8` for deeper analysis at higher cost.
- **No OCR**: image-based/scanned PDF resumes will extract as empty or
  garbled text. Add a note in the UI or swap in an OCR step if that's a
  real case for your users.
- **Rate limiting**: none is implemented. If you expect public traffic,
  add IP-based throttling in the function (e.g. Netlify's rate-limiting
  add-on, or a simple in-memory/Upstash counter) to avoid key abuse — right
  now anyone who finds the URL can spend your API credits.
- **CORS**: the function allows `*` by default since frontend and function
  are same-origin in normal deploys; tighten `Access-Control-Allow-Origin`
  if you ever call it cross-origin.
