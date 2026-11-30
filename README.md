# Junk Minimalism

After decades of activity in space, humanity has littered Earth's orbit with thousands of pieces of space junk. A [recent article in the New Yorker](https://www.newyorker.com/magazine/2020/09/28/the-elusive-peril-of-space-junk) outlines the implications this junk has on our exploration of space.

In this visualization I have tried to flip the perception of junk from excessive to minimalist. Using data from space-track.org, I have mapped the orbits of the catalogued pieces of space junk into a minimalist wind chime. Each green circle is a piece of debris that will chime as it enters or exits the browser window. Their radius and octave are determined by the size classification from the data (small, medium, large), and their position and speed are real: each piece is propagated (simple two-body motion) from its latest published orbital elements, with time running 120 times fast so a day passes in twelve minutes. The view looks along Earth's axis at the equatorial plane and opens on the stretch of the belt over the prime meridian at that moment. Distances from Earth are log-compressed around the geostationary belt. Pieces with no published elements keep their catalogued orbit and are placed on it at random. Their pitch is determined by their inclination, the tilt of the orbit away from the equator: the flattest quarter ring D, then E, then G#, and the most tilted quarter ring B.

Clicking on a piece of debris will freeze it in time, with a second click it will resume its orbit. Hovering names it. The Debris list does the same from the keyboard.

The equation for calculating the path of an orbit was taken from [this Stack Exchange answer](https://codereview.stackexchange.com/questions/211796/basic-orbiting-planets-in-p5-js).

h/t to Craig for setting me straight with the preprocessing / order of operations.

## What it looks like

A calm day at a quiet Sun: plain mustard.

![Green dots scattered above a pink Earth on a flat mustard field](screenshots/calm.jpg)

The sky is space weather. Three readings each fade their own colour in from the mustard field, as soft rings centred on the Earth:

| Colour | Reading | Starts above | Full at |
|---|---|---|---|
| Teal, through the belt | Geomagnetic activity (3-hour ap index) | 10 | 100 |
| Burnt orange, at the horizon | Sunspot number | 100 | 200 |
| Orchid, far out | 81-day average of solar radio flux (F10.7) | 130 | 190 |

Any readings can be previewed by adding them to the URL as `ap`, `isn` and `f81`. These use the real numbers from three days:

**Geomagnetic storm, 20 January 2026**: [junk.vaguespac.es/?ap=144&isn=168&f81=150](https://junk.vaguespac.es/?ap=144&isn=168&f81=150)

![The same scene with a teal band through the debris, orange at the horizon and at the top](screenshots/storm.jpg)

**Superstorm, 11 May 2024**: [junk.vaguespac.es/?ap=271&isn=173&f81=164](https://junk.vaguespac.es/?ap=271&isn=173&f81=164)

![A stronger teal band with orchid creeping in at the top](screenshots/superstorm.jpg)

**Active Sun, quiet magnetic field** (invented readings, typical of solar maximum): [junk.vaguespac.es/?ap=5&isn=220&f81=190](https://junk.vaguespac.es/?ap=5&isn=220&f81=190)

![Orange at the horizon and orchid at the top, with mustard between](screenshots/solar-max.jpg)

Holding a piece names it and shows what it came off:

![A held fragment labelled Titan 3C Transtage debris, with a photo of a Transtage in the corner](screenshots/held.jpg)

Press `I` to hide the interface and leave only the sky.

## Data

The data comes from [CelesTrak's satellite catalog](https://celestrak.org/satcat/) (`https://celestrak.org/pub/satcat.csv`, no login needed), filtered to objects classified as debris that are still in orbit around Earth with a period of 1300 to 1600 minutes: the geostationary belt plus the graveyard and drift orbits either side of it. The first version of this piece used the narrower 1430 to 1450 minute band of the Geosynchronous Report on [space-track.org](https://www.space-track.org/).

CelesTrak gives a radar cross-section in square metres rather than a size class, so sizes are bucketed with space-track's thresholds: under 0.1 m² is small, 0.1 to 1 m² is medium, over 1 m² is large. Many fragments have no measurement and are drawn small.

Here is an example of the data per piece of junk:
```
{
	"id": 11581,
	"name": "EKRAN 2 DEB",
	"designator": "1977-092H",
	"country": "CIS",
	"launch": "1977-09-20",
	"size": "LARGE",
	"sizeMeasured": true,
	"apogee": 35841.0,
	"perigee": 35694.0,
	"period": 1435.12,
	"inclination": 3.72
}
```

## How it's built

No dependencies and no build step: `index.html`, `style.css` and `junk.js` (canvas + Web Audio).

- The page loads `data/live.json` if it exists and falls back to `data/debris.json`. Both are generated, don't edit them by hand.
- `python3 tools/refresh.py` downloads the current CelesTrak catalog and orbital elements and writes `data/live.json`, which is not in git. A daily cron job runs it on the server.
- Every run also writes `data/weather.json` (not in git): sunspot number, 81-day solar flux and 3-hourly geomagnetic readings from CelesTrak's space weather file. `--weather` refreshes only that, and a second cron job runs it every three hours. These tint the sky; without the file the sky stays mustard. Add `?ap=144&isn=168&f81=150` to the URL to preview any readings.
- `python3 tools/refresh.py --snapshot` writes `data/debris.json`, the snapshot committed with the code.
- `data/parents.json` and `img/parents/` hold a picture, caption and credit for the satellite or rocket stage each fragment came off, where a freely licensed one exists on Wikimedia Commons. `PARENT_RULES` in `tools/refresh.py` matches fragments to them by catalog name.
- `data/raw/satcat-2020.json` is the original 2020 space-track export, kept for the record.
- `og.jpg` is the share image: a 1200×630 capture of the page with the interface hidden, on the 20 January 2026 storm readings.

The first version of this piece (p5.js) is in the git history before the rebuild.

## See it live

https://junk.vaguespac.es/
