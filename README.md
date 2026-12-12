# tomten app

One home-screen app for PK's whole life system: Today, Home, Money, Body, Book and System. The Coach lives inside it at `coach/` and is opened from the Body screen.

The app holds no data. It reads the record sheets (Household admin, Fitness Database, System, THF revision checklist) through one Apps Script web app that runs as PK, and re-reads every minute while it is open.

## Files

- `index.html`, `style.css`, `app.js`: the app.
- `manifest.webmanifest`, `sw.js`, `icons/`: make it installable and keep the shell available offline.
- The backend (`Code.gs`) is kept privately in PK's Apps Script project, not in this repository, because it holds the access key.
- `coach/`: copy of the Coach app (`index.html`, `poses.json`, `routines.json`, icons) from the Drive "Coach" folder.

## Publishing (once)

1. Backend: script.google.com, new project, paste `Code.gs` (private copy), Deploy > New deployment > Web app, Execute as Me, access Anyone. Copy the URL.
2. Site: push this folder to the GitLab project tomten1/tomten; .gitlab-ci.yml publishes it with GitLab Pages.
3. Open `https://tomten1.gitlab.io/tomten/#u=<web app URL>&k=<key>` once on each device, then Share > Add to Home Screen.
4. In the Coach's settings, set its Sync URL to the same web app URL plus `?k=<key>`.

## Privacy

The code is public; the data is not. Anyone who has both the web app URL and the key can read what the backend returns, so the setup link stays private. Use Connection > Forget on a device to remove it.
