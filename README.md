# MemeHunter

Multi-platform meme hunter, old-meme archive searcher, video fallback + clip cutter, approval board, and Antigravity humor-update bridge — built to deploy free on **Vercel** from GitHub (`port-boogiesaur/MemeHunter`).

## Features
- **Search Everywhere**: Reddit mirrors & subreddits, Facebook meme mirrors + web image search, TikTok comments/clips, X/Twitter memes, and **Old/Classic Memes (`archive.org` + KnowYourMeme + 2010s subreddits)**.
- **Video Fallback & Clip Cutter**: Automatically falls back to YouTube & Internet Archive `.mp4` videos when image hits are low (or in `Videos Only` mode). Mark `Start (s)` and `End (s)` on any video card to approve just the good clip; `scripts/sync-agent.mjs` trims it with `ffmpeg`.
- **Humor Brain & Agent Sync**: Submit plain-English requests on the website (`Add Humor / Update Searcher`) to create an immediate live draft rule and queue an update in `data/humor-requests.json` (plus an optional GitHub Issue) for Antigravity to refine and push back.
- **Approve / Decline Queue**: Saves approved images/clips + multi-voice TTS scripts directly into `data/approved-memes.json` ready for `caldruki-voice-maker` and `caldruki-video-editor`.

## Deploy Free on Vercel
1. Push this repo to `https://github.com/port-boogiesaur/MemeHunter.git`.
2. In **Vercel -> Add New Project -> Import `port-boogiesaur/MemeHunter`**, deploy with default settings (no build command needed; `/api/*` + `/public` are auto-detected).
3. In **Vercel Project -> Settings -> Environment Variables**, add:
   - `GITHUB_TOKEN`: A free GitHub Fine-Grained Personal Access Token for `port-boogiesaur/MemeHunter` with `Contents: Read and write` (and optional `Issues: Read and write`).
   - `GITHUB_REPO`: `port-boogiesaur/MemeHunter` (optional; default).
4. Redeploy once. Every approval, decline, and humor update now commits straight to your GitHub repo.

## Local Development & Agent Sync
```powershell
node .\server.mjs          # Run local website on http://localhost:4321
node .\scripts\sync-agent.mjs  # Pull latest GitHub approvals, trim video clips, show pending humor requests
```
