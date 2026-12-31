# fit-viewer

Drop a Garmin `.fit` or `.gpx` export of a half or full marathon into the page to see:

- fastest 5k and 10k
- fastest half-marathon stretch (full marathon only)
- first half vs second half, and whether it was a negative split

Each split can be measured on the watch's recorded distance or scaled to the official race distance. Hovering a split highlights that part of the course on an OpenStreetMap map.

Compare a race with up to five others at once: other years, other runners, or a ghost at a pace you choose. Races on the same course are lined up by GPS position, so every split, and the gap at every point, compares the same stretch of road. Or compare them at the same race time and press play to watch every runner move over the map, with the order as it changes.

At `/compare` you can put any races side by side, whatever course they were on: pace with the hills and the heat taken out, heart rate, and metres per heartbeat, grouped by distance.

At `/plan` you can turn a race into a plan for the next one. Start from a race you've run, and every climb, descent and aid station gets a slider for going faster or slower than last time, against a goal time. Or start from the GPX of a course you haven't run: the plan begins at an even effort for your goal, with the race's aid stations typed in and the forecast's heat allowed for. Add gels and notes, then print it as a race-day sheet.

Files are decoded in the browser: `.fit` with Garmin's [`@garmin/fitsdk`](https://github.com/garmin/fit-javascript-sdk), `.gpx` with the browser's XML parser. GPX files carry no distance field, so distance is summed from GPS points and reads a little higher than the watch's own figure. Nothing is uploaded or stored, except that the race's start and finish, rounded to about a kilometre, and its date and time are sent to [Open-Meteo](https://open-meteo.com/) to look up the weather during the race. Planning a course does the same with its start and finish and the race's date, once you enter a start time, to get the forecast.

## Development

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # vitest, for src/lib
npm run build
```

Sample race files for tests live in `fixtures/`.
