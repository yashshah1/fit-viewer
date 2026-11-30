# fit-viewer

Drop a Garmin `.fit` or `.gpx` export of a half or full marathon into the page to see:

- fastest 5k and 10k
- fastest half-marathon stretch (full marathon only)
- first half vs second half, and whether it was a negative split

Each split can be measured on the watch's recorded distance or scaled to the official race distance. Hovering a split highlights that part of the course on an OpenStreetMap map.

Files are decoded in the browser: `.fit` with Garmin's [`@garmin/fitsdk`](https://github.com/garmin/fit-javascript-sdk), `.gpx` with the browser's XML parser. GPX files carry no distance field, so distance is summed from GPS points and reads a little higher than the watch's own figure. Nothing is uploaded or stored, except that the race's start and finish, rounded to about a kilometre, and its date and time are sent to [Open-Meteo](https://open-meteo.com/) to look up the weather during the race.

## Development

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # vitest, for src/lib
npm run build
```

Sample race files for tests live in `fixtures/`.
