# Junk

After decades of activity in space, humanity has littered Earth's orbit with thousands of pieces of space junk. A [recent article in the New Yorker](https://www.newyorker.com/magazine/2020/09/28/the-elusive-peril-of-space-junk) outlines the implications this junk has on our exploration of space.

In this visualization I have tried to flip the perception of junk from excessive to minimalist. Using data from space-track.org, I have mapped the orbits of the catalogued pieces of space junk into a minimalist wind chime. Each green circle is a piece of debris that will chime as it enters or exits the browser window. Their radius and octave are determined by the size classification from the data (small, medium, large), their speed is determined by their period (the time it takes them to orbit the Earth), and the radius of the orbit is determined by their apogee, or the furthest point their orbit takes them from Earth. Each piece keeps its own pitch: D, E, G# or B.

Clicking on a piece of debris will freeze it in time, with a second click it will resume its orbit. Hovering names it. The Debris list does the same from the keyboard.

The equation for calculating the path of an orbit was taken from [this Stack Exchange answer](https://codereview.stackexchange.com/questions/211796/basic-orbiting-planets-in-p5-js).

h/t to Craig for setting me straight with the preprocessing / order of operations.

## Data

The data was taken from the [Geosynchronous Report](https://www.space-track.org/basicspacedata/query/class/satcat/format/html/orderby/NORAD_CAT_ID/PERIOD/1430--1450/CURRENT/Y/DECAY/null-val) on [space-track.org](https://www.space-track.org/) and preprocessed to only include objects classified as "DEBRIS". (A login is required to access the report.)

Here is an example of the data provided per piece of junk:
```
{
	"INTLDES": "1963-031A",
	"NORAD_CAT_ID": "634",
	"OBJECT_TYPE": "PAYLOAD",
	"SATNAME": "SYNCOM 2 (A 26)",
	"COUNTRY": "US",
	"LAUNCH": "1963-07-26",
	"SITE": "AFETR",
	"DECAY": null,
	"PERIOD": "1435.79",
	"INCLINATION": "34.04",
	"APOGEE": "35806",
	"PERIGEE": "35755",
	"COMMENT": null,
	"COMMENTCODE": null,
	"RCSVALUE": "0",
	"RCS_SIZE": "LARGE",
	"FILE": "7448",
	"LAUNCH_YEAR": "1963",
	"LAUNCH_NUM": "31",
	"LAUNCH_PIECE": "A",
	"CURRENT": "Y",
	"OBJECT_NAME": "SYNCOM 2 (A 26)",
	"OBJECT_ID": "1963-031A",
	"OBJECT_NUMBER": "634"
}
```

## How it's built

No dependencies and no build step: `index.html`, `style.css` and `junk.js` (canvas + Web Audio).

- `data/debris.json` is what the page loads. It is generated, don't edit it by hand.
- `data/raw/` holds the untouched space-track exports.
- `python3 tools/build-data.py [raw file]` rebuilds `data/debris.json` from a raw export.
- `python3 tools/refresh.py` logs in to space-track, saves today's report to `data/raw/` and rebuilds. It reads `SPACETRACK_USER` and `SPACETRACK_PASS` from the environment or `/etc/junk/spacetrack.env`.
- `tools/og.svg` is the source of the share image: `rsvg-convert -w 1200 -h 630 tools/og.svg -o og.png`.

The first version of this piece (p5.js) is in the git history before the rebuild.

## See it live

https://junk.vaguespac.es/
