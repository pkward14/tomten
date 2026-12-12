# tomten app

One home-screen app for PK's whole life system: Today, Home, Money, Body, Book and System. The Coach lives inside it at `coach/` and is opened from the Body screen.

The app holds no data. It reads the record sheets (Household admin, Fitness Database, System, THF revision checklist) from Ragnar's Supabase record through `public.app_read` (gated by a device key), and re-reads every 15 seconds while it is open.

## Files

- `index.html`, `style.css`, `app.js`: the app.
- `manifest.webmanifest`, `sw.js`, `icons/`: make it installable and keep the shell available offline.
- The backend is Supabase (project in Ragnar's System book): `public.app_read`, `public.app_write`, `public.home_blocks_for`, and the `ragnar-ask` edge function. No script backend.
- `coach/`: copy of the Coach app (`index.html`, `poses.json`, `routines.json`, icons) from the Drive "Coach" folder.

## Publishing (once)

1. Site: push this folder to the GitLab project tomten1/tomten; .gitlab-ci.yml publishes it with GitLab Pages.
2. Open `https://tomten1.gitlab.io/tomten/#k=<device key>` once on each device, then Share > Add to Home Screen.
3. The Coach has no sync URL now; finished sessions go to Claude with Copy for Claude.

## Privacy

The code is public; the data is not. Anyone who has the device key can read what the backend returns, so the setup link stays private. Use Connection > Forget on a device to remove it.
