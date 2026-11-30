// Junk Minimalism — a wind chime of space debris.
// The view looks along Earth's axis at the equatorial plane. Earth's centre
// sits far below the window, so only one stretch of the belt crosses the
// screen. Fragments are placed from their published orbital elements. Entering and leaving the
// window rings a bell.

(() => {
    'use strict';

    const COLOR = { field: '#c8b40a', earth: '#ffc0cb', junk: '#00ff7f', held: '#ffa500', ink: '#1a1700' };
    const DOT_RADIUS = { SMALL: 5, MEDIUM: 10, LARGE: 15 };
    const HIT_RADIUS = 24;               // generous target for fingers
    const TIME_SCALE = 120;              // orbit time runs this much faster than the clock: a day in 12 min
    const EARTH_RADIUS = 6378.137;       // km
    const MU = 398600.4418;              // km^3/s^2, Earth's gravitational parameter
    const RAD = Math.PI / 180;

    // Space weather tints the sky. Each reading fades its own colour in from
    // the mustard field: nothing at or below `rest`, everything at `full`.
    const SKY = {
        ap: { rest: 10, full: 100, log: true, stops: ['#c8b40a', '#7fb24a', '#1fa392'] },   // geomagnetic activity -> teal
        isn: { rest: 100, full: 200, stops: ['#c8b40a', '#d9941a', '#d4621a'] },            // sunspot number -> burnt orange
        f81: { rest: 130, full: 190, stops: ['#c8b40a', '#d98a6a', '#c26aa8'] },            // 81-day solar flux -> orchid
    };
    const GEO_ALTITUDE = 35786;          // km, the geostationary belt
    const ALTITUDE_KNEE = 500;           // km either side of the belt drawn roughly to scale
    const PITCHES = [62, 64, 68, 71];    // D, E, G#, B as MIDI notes in octave 4
    const OCTAVE = { SMALL: 1, MEDIUM: 0, LARGE: -1 };
    const COUNTRY = {
        US: 'United States', CIS: 'USSR / Russia', PRC: 'China', CA: 'Canada', ESA: 'ESA',
        ITSO: 'Intelsat', EUME: 'EUMETSAT', FR: 'France', JPN: 'Japan', IND: 'India', UK: 'United Kingdom',
        GER: 'Germany', IT: 'Italy', EUTE: 'Eutelsat', SES: 'SES', AB: 'Arabsat',
    };

    const canvas = document.getElementById('sky');
    const ctx = canvas.getContext('2d');
    const header = document.querySelector('.bar');
    const soundBtn = document.getElementById('sound');
    const motionBtn = document.getElementById('motion');
    const statusEl = document.getElementById('status');
    const piecesEl = document.getElementById('pieces');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const moreContrast = window.matchMedia('(prefers-contrast: more)');

    let pieces = [];
    let parents = {};
    let carded = null;
    let lastHeld = null;
    let pulses = [];
    let view = { w: 0, h: 0, cx: 0, cy: 0, earth: 0, rMin: 0, rMax: 0 };
    let playing = !reducedMotion.matches;
    let hovered = null;
    let pointer = null;
    let lastFrame = 0;
    let simTime = Date.now() / 1000;     // seconds; runs at TIME_SCALE
    let skyTop = 0;                      // right ascension at the top of the screen
    let floor = 0;
    let span = 1;
    let sky = null;                      // { heat, aurora, dusk } as rgb, or null for a flat field
    let skyClock = 0;

    // ---------- layout ----------

    function layout() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const earth = Math.max(w, h * 0.75);          // Earth's radius in px
        const cap = h * 0.16;                         // how much Earth shows
        const top = Math.max(header.getBoundingClientRect().bottom + 28, h * 0.1);
        const surface = h - cap;
        const rMin = earth + Math.min(h * 0.09, (surface - top) * 0.25);
        const rMax = Math.max(rMin + 40, earth + (surface - top));
        view = { w, h, cx: w / 2, cy: surface + earth, earth, rMin, rMax };

        for (const p of pieces) {
            place(p);
            p.visible = inView(p);
        }
    }

    // Distance from the belt on a log scale, so a few hundred km and tens of
    // thousands of km can share one screen.
    function lift(altitude) {
        const d = altitude - GEO_ALTITUDE;
        return Math.sign(d) * Math.log1p(Math.abs(d) / ALTITUDE_KNEE);
    }

    // Two-body propagation from the fragment's elements to the current
    // simulated time: where it is on its ellipse, how far out, and which way
    // that points once the tilted orbit is laid flat on the equatorial plane.
    function place(p) {
        const o = p.orbit;
        const t = simTime - p.lag;
        const M = o.ma + o.n * (t - o.epoch);
        let E = M;
        for (let i = 0; i < 8; i++) {
            E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
        }
        const nu = 2 * Math.atan2(Math.sqrt(1 + o.e) * Math.sin(E / 2), Math.sqrt(1 - o.e) * Math.cos(E / 2));
        const km = o.a * (1 - o.e * Math.cos(E));
        const u = o.argp + nu;
        const ra = o.raan + Math.atan2(Math.cos(o.i) * Math.sin(u), Math.cos(u));
        const r = view.rMin + ((lift(km - EARTH_RADIUS) - floor) / span) * (view.rMax - view.rMin);
        const angle = ra - skyTop - Math.PI / 2;
        p.x = view.cx + r * Math.cos(angle);
        p.y = view.cy + r * Math.sin(angle);
    }

    // Greenwich sidereal angle: the direction in the sky that is over the
    // prime meridian at a given moment.
    function siderealAngle(seconds) {
        const days = seconds / 86400 + 2440587.5 - 2451545.0;
        return ((280.46061837 + 360.98564736629 * days) % 360) * RAD;
    }

    function orbitOf(d) {
        if (d.el) {
            const n = d.el.n * 2 * Math.PI / 86400;
            return {
                known: true,
                epoch: Date.parse(d.el.epoch.slice(0, 23) + 'Z') / 1000,
                n,
                a: Math.cbrt(MU / (n * n)),
                e: d.el.e,
                i: d.el.i * RAD,
                raan: d.el.raan * RAD,
                argp: d.el.argp * RAD,
                ma: d.el.ma * RAD,
            };
        }
        // No published elements: keep the catalogued size, shape and tilt of
        // the orbit and place the fragment on it at random.
        const near = EARTH_RADIUS + d.perigee;
        const far = EARTH_RADIUS + d.apogee;
        const turn = () => Math.random() * Math.PI * 2;
        return {
            known: false,
            epoch: simTime,
            n: 2 * Math.PI / (d.period * 60),
            a: (near + far) / 2,
            e: (far - near) / (far + near),
            i: (d.inclination || 0) * RAD,
            raan: turn(), argp: turn(), ma: turn(),
        };
    }

    function inView(p) {
        return p.x > -p.r && p.x < view.w + p.r && p.y > -p.r && p.y < view.h + p.r;
    }

    // ---------- data ----------

    function prepare(rows) {
        // The page opens on the stretch of the belt that is over the prime
        // meridian right now.
        simTime = Date.now() / 1000;
        skyTop = siderealAngle(simTime);
        const orbits = rows.map(orbitOf);
        floor = Math.min(...orbits.map(o => lift(o.a * (1 - o.e) - EARTH_RADIUS)));
        const ceiling = Math.max(...orbits.map(o => lift(o.a * (1 + o.e) - EARTH_RADIUS)));
        span = (ceiling - floor) || 1;

        // Pitch follows inclination: the flattest quarter of the orbits ring the
        // lowest note, the most tilted quarter the highest.
        const byTilt = rows.slice().sort((a, b) => (a.inclination || 0) - (b.inclination || 0));
        const note = new Map(byTilt.map((d, i) =>
            [d.id, PITCHES[Math.min(PITCHES.length - 1, Math.floor(i * PITCHES.length / rows.length))]]));

        pieces = rows.map((d, index) => {
            const size = DOT_RADIUS[d.size] ? d.size : 'SMALL';
            return {
                data: d,
                size,
                r: DOT_RADIUS[size],
                orbit: orbits[index],
                lag: 0,              // simulated seconds this fragment has spent held
                midi: note.get(d.id) + 12 * OCTAVE[size],
                held: false,
                visible: false,
                x: 0, y: 0,
                button: null,
            };
        });

        document.getElementById('tagline').textContent =
            `A wind chime made of ${pieces.length} pieces of space debris.`;
        buildList();
        layout();
    }

    function describe(d) {
        const year = d.launch ? d.launch.slice(0, 4) : null;
        const country = COUNTRY[d.country] || d.country;
        const km = n => Math.round(n).toLocaleString('en-US');
        return [
            [country, year && `launched ${year}`].filter(Boolean).join(' · '),
            [`${km(d.perigee)} to ${km(d.apogee)} km up`, d.inclination != null && `tilted ${d.inclination.toFixed(1)}°`]
                .filter(Boolean).join(' · '),
            d.el ? `tracked ${d.el.epoch.slice(0, 10)}` : 'position not published, placed at random',
        ];
    }

    // ---------- list dialog ----------

    function buildList() {
        piecesEl.textContent = '';
        for (const p of pieces) {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('aria-pressed', 'false');
            const parent = parents[p.data.parent];
            const thumb = document.createElement(parent ? 'img' : 'span');
            thumb.className = 'thumb';
            if (parent) {
                thumb.src = parent.image;
                thumb.alt = '';
                thumb.loading = 'lazy';
                thumb.width = 56;
                thumb.height = 56;
            }
            const text = document.createElement('span');
            text.className = 'text';
            const name = document.createElement('span');
            name.className = 'name';
            name.textContent = p.data.name;
            const meta = document.createElement('span');
            meta.className = 'meta';
            meta.textContent = describe(p.data).join(' · ');
            text.append(name, meta);
            if (parent) {
                const from = document.createElement('span');
                from.className = 'meta';
                from.textContent = `Pictured: ${parent.caption}`;
                text.append(from);
            }
            const state = document.createElement('span');
            state.className = 'state';
            state.textContent = 'Drifting';
            btn.append(thumb, text, state);
            btn.addEventListener('click', () => toggleHold(p));
            li.append(btn);
            piecesEl.append(li);
            p.button = btn;
        }
    }

    function toggleHold(p) {
        p.held = !p.held;
        if (p.held) lastHeld = p;
        if (p.button) {
            p.button.setAttribute('aria-pressed', String(p.held));
            p.button.querySelector('.state').textContent = p.held ? 'Held' : 'Drifting';
        }
        statusEl.textContent = `${p.data.name} ${p.held ? 'held' : 'released'}.`;
    }

    // ---------- parent photo card ----------

    const card = document.getElementById('card');
    const cardImg = card.querySelector('img');
    const cardName = card.querySelector('.card-name');
    const cardCaption = card.querySelector('.card-caption');
    const cardCredit = card.querySelector('.card-credit');

    // Shows what the hovered fragment came off, or failing that the fragment
    // most recently held.
    function updateCard() {
        let p = hovered;
        if (!p && lastHeld && lastHeld.held) p = lastHeld;
        if (p && !parents[p.data.parent]) p = null;
        if (p === carded) return;
        carded = p;
        if (!p) {
            card.hidden = true;
            return;
        }
        const parent = parents[p.data.parent];
        cardImg.src = parent.image;
        cardName.textContent = `From: ${parent.name}`;
        cardCaption.textContent = parent.caption;
        cardCredit.textContent = `${parent.credit} · ${parent.license}`;
        card.hidden = false;
    }

    function buildCredits() {
        const list = document.getElementById('credits');
        list.textContent = '';
        for (const parent of Object.values(parents)) {
            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = parent.source;
            link.textContent = parent.name;
            li.append(link, `: ${parent.credit}, `);
            if (parent.licenseUrl) {
                const lic = document.createElement('a');
                lic.href = parent.licenseUrl;
                lic.textContent = parent.license;
                li.append(lic);
            } else {
                li.append(parent.license.toLowerCase());
            }
            li.append('.');
            list.append(li);
        }
    }

    // ---------- sound ----------

    let audio = null;
    let soundOn = false;

    function startAudio() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        const ac = new AC();
        const master = ac.createGain();
        master.gain.value = 0.5;
        const squash = ac.createDynamicsCompressor();
        master.connect(squash).connect(ac.destination);

        // A soft synthetic room: decaying noise as the impulse response.
        const seconds = 3.5;
        const impulse = ac.createBuffer(2, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const data = impulse.getChannelData(ch);
            for (let i = 0; i < data.length; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
            }
        }
        const room = ac.createConvolver();
        room.buffer = impulse;
        const wet = ac.createGain();
        wet.gain.value = 0.3;
        room.connect(wet).connect(master);

        return { ac, master, room };
    }

    // A struck-bar voice: a fundamental plus inharmonic overtones that die
    // away faster the higher they are.
    const PARTIALS = [[1, 1, 3.4], [2.76, 0.4, 1.7], [5.4, 0.18, 0.9], [8.93, 0.07, 0.45]];

    function chime(p, entering) {
        if (!soundOn || !audio) return;
        const { ac, master, room } = audio;
        const now = ac.currentTime;
        const midi = p.midi - (entering ? 0 : 12);
        const freq = 440 * Math.pow(2, (midi - 69) / 12);
        const bus = ac.createGain();
        bus.gain.value = 0.26;
        let out = bus;
        if (ac.createStereoPanner) {
            const pan = ac.createStereoPanner();
            pan.pan.value = Math.max(-0.8, Math.min(0.8, (p.x / view.w) * 2 - 1));
            bus.connect(pan);
            out = pan;
        }
        out.connect(master);
        out.connect(room);

        for (const [ratio, level, decay] of PARTIALS) {
            const f = freq * ratio;
            if (f > 12000) continue;
            const osc = ac.createOscillator();
            const env = ac.createGain();
            osc.type = 'sine';
            osc.frequency.value = f;
            env.gain.setValueAtTime(0.0001, now);
            env.gain.exponentialRampToValueAtTime(level, now + 0.006);
            env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
            osc.connect(env).connect(bus);
            osc.start(now);
            osc.stop(now + decay + 0.05);
        }
    }

    soundBtn.addEventListener('click', () => {
        if (!audio) audio = startAudio();
        if (!audio) {
            soundBtn.textContent = 'No sound here';
            soundBtn.disabled = true;
            return;
        }
        soundOn = !soundOn;
        if (soundOn) audio.ac.resume();
        audio.master.gain.setTargetAtTime(soundOn ? 0.5 : 0, audio.ac.currentTime, 0.05);
        soundBtn.textContent = soundOn ? 'Mute' : 'Start sound';
        soundBtn.classList.toggle('primary', !soundOn);
        statusEl.textContent = soundOn ? 'Sound on.' : 'Sound muted.';
    });

    // ---------- motion ----------

    function setPlaying(next) {
        playing = next;
        motionBtn.textContent = playing ? 'Pause' : 'Play';
        statusEl.textContent = playing ? 'Orbits moving.' : 'Orbits paused.';
    }
    motionBtn.textContent = playing ? 'Pause' : 'Play';
    motionBtn.addEventListener('click', () => setPlaying(!playing));

    function step(dt) {
        simTime += dt * TIME_SCALE;
        for (const p of pieces) {
            if (p.held) {
                p.lag += dt * TIME_SCALE;
                continue;
            }
            place(p);
            const now = inView(p);
            if (now !== p.visible) {
                p.visible = now;
                chime(p, now);
                pulses.push({ p, age: 0 });
            }
        }
    }

    // ---------- sky ----------

    const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const css = c => `rgb(${c.map(Math.round).join(',')})`;
    const ease = t => t * t * (3 - 2 * t);

    function strength(key, value) {
        const s = SKY[key];
        if (!(value > s.rest)) return 0;
        const t = s.log
            ? Math.log(value / s.rest) / Math.log(s.full / s.rest)
            : (value - s.rest) / (s.full - s.rest);
        return Math.min(1, t);
    }

    function tint(key, value) {
        const t = strength(key, value);
        const [a, b, c] = SKY[key].stops.map(rgb);
        return t < 0.5 ? blend(a, b, t * 2) : blend(b, c, (t - 0.5) * 2);
    }

    // The reading for right now: today's row and the last finished 3-hour slot.
    function currentWeather(doc) {
        if (!doc || !doc.days) return null;
        const now = new Date();
        const key = d => d.toISOString().slice(0, 10);
        const today = doc.days[key(now)];
        const yesterday = doc.days[key(new Date(now.getTime() - 86400000))];
        const dates = Object.keys(doc.days).sort();
        const day = today || doc.days[dates[dates.length - 1]];
        if (!day) return null;
        const slot = Math.floor(now.getUTCHours() / 3) - 1;
        let ap = day.apAvg;
        if (today && slot >= 0) ap = today.ap[slot];
        else if (today && yesterday) ap = yesterday.ap[7];
        return { ap, isn: day.isn, f81: day.f81 };
    }

    function setSky(reading) {
        const params = new URLSearchParams(window.location.search);
        const merged = Object.assign({}, reading);
        // ?ap=144&isn=168&f81=150 previews any day's sky.
        for (const key of Object.keys(SKY)) {
            if (params.has(key) && isFinite(Number(params.get(key)))) merged[key] = Number(params.get(key));
        }
        if (!Object.keys(merged).length) return;
        const active = Object.keys(SKY).some(key => strength(key, merged[key]) > 0);
        sky = active
            ? { heat: tint('isn', merged.isn), aurora: tint('ap', merged.ap), dusk: tint('f81', merged.f81) }
            : null;
        const note = document.getElementById('sky-note');
        if (note) {
            const pct = key => Math.round(strength(key, merged[key]) * 100);
            const show = v => (v == null ? 'unknown' : v);
            note.textContent = `Right now: geomagnetic index ${show(merged.ap)} (${pct('ap')}% teal), ` +
                `sunspot number ${show(merged.isn)} (${pct('isn')}% orange), ` +
                `81-day solar flux ${show(merged.f81)} (${pct('f81')}% orchid).` +
                (active ? '' : ' All three are at rest, so the sky is plain mustard.');
        }
    }

    // Soft rings centred on the Earth, the same shape as the orbits: orange at
    // the horizon, teal through the belt, orchid far out. The blend is eased
    // at every step and breathes slowly so no band has an edge.
    function skyFill() {
        if (!sky) return COLOR.field;
        const wave = (period, phase = 0) => Math.sin(skyClock * 2 * Math.PI / period + phase);
        const band = view.rMax - view.earth;
        const from = view.earth + band * (-0.2 + 0.08 * wave(31));
        const to = view.earth + band * (1.15 + 0.1 * wave(43, 1));
        const middle = 0.5 + 0.1 * wave(37, 2);
        const cx = view.cx + view.w * 0.04 * wave(53, 3);
        const g = ctx.createRadialGradient(cx, view.cy, Math.max(0, from), cx, view.cy, to);
        for (let i = 0; i <= 14; i++) {
            const t = i / 14;
            g.addColorStop(t, css(t < middle
                ? blend(sky.heat, sky.aurora, ease(t / middle))
                : blend(sky.aurora, sky.dusk, ease((t - middle) / (1 - middle)))));
        }
        return g;
    }

    // ---------- drawing ----------

    function draw(dt) {
        const { w, h } = view;
        if (playing) skyClock += dt;
        ctx.fillStyle = skyFill();
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = COLOR.earth;
        ctx.beginPath();
        ctx.arc(view.cx, view.cy, view.earth, 0, Math.PI * 2);
        ctx.fill();

        // A ring opens where a fragment crosses the edge, so the chime is
        // visible as well as audible.
        pulses = pulses.filter(pulse => pulse.age < 1.4);
        for (const pulse of pulses) {
            pulse.age += dt;
            const k = Math.min(pulse.age / 1.4, 1);
            ctx.strokeStyle = COLOR.ink;
            ctx.globalAlpha = (1 - k) * 0.7;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pulse.p.x, pulse.p.y, pulse.p.r + 6 + k * 34, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        for (const p of pieces) {
            if (!p.visible) continue;
            ctx.fillStyle = p.held ? COLOR.held : COLOR.junk;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            if (moreContrast.matches) {
                ctx.strokeStyle = COLOR.ink;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
            if (p.held) {
                // Held is shown by a ring and a label, not by colour alone.
                ctx.strokeStyle = COLOR.ink;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r + 5, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        for (const p of pieces) {
            if (p.visible && (p.held || p === hovered)) label(p);
        }
    }

    function label(p) {
        const pad = 12;
        const lines = [p.data.name + (p.held ? ' (held)' : ''), ...describe(p.data)];
        ctx.textBaseline = 'middle';
        ctx.font = '700 14px "Helvetica Neue", Helvetica, Arial, sans-serif';
        const w1 = ctx.measureText(lines[0]).width;
        ctx.font = '400 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
        const width = Math.max(w1, ...lines.slice(1).map(line => ctx.measureText(line).width));

        let x = p.x + p.r + pad;
        if (x + width > view.w - 8) x = p.x - p.r - pad - width;
        x = Math.max(8, Math.min(x, view.w - width - 8));
        // If the label had to slide over the dot, lift it clear instead.
        const overlaps = x < p.x + p.r + 4 && x + width > p.x - p.r - 4;
        const y = Math.max(20, Math.min(overlaps ? p.y - p.r - 65 : p.y - 26, view.h - 65));

        ctx.fillStyle = COLOR.ink;
        ctx.font = '700 14px "Helvetica Neue", Helvetica, Arial, sans-serif';
        ctx.fillText(lines[0], x, y);
        ctx.font = '400 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
        lines.slice(1).forEach((line, i) => ctx.fillText(line, x, y + 18 + i * 17));
    }

    // ---------- pointer ----------

    function pieceAt(x, y) {
        let best = null;
        let bestDist = Infinity;
        for (const p of pieces) {
            if (!p.visible) continue;
            const d = Math.hypot(p.x - x, p.y - y);
            if (d <= Math.max(p.r, HIT_RADIUS) && d < bestDist) {
                best = p;
                bestDist = d;
            }
        }
        return best;
    }

    canvas.addEventListener('pointermove', e => {
        pointer = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    });
    canvas.addEventListener('pointerleave', () => { pointer = null; });
    canvas.addEventListener('click', e => {
        const p = pieceAt(e.clientX, e.clientY);
        if (p) toggleHold(p);
    });

    // ---------- dialogs ----------

    for (const [trigger, id] of [['open-list', 'list'], ['open-about', 'about']]) {
        const dialog = document.getElementById(id);
        const opener = document.getElementById(trigger);
        opener.addEventListener('click', () => {
            if (typeof dialog.showModal === 'function') dialog.showModal();
            else dialog.setAttribute('open', '');
        });
        dialog.querySelector('[data-close]').addEventListener('click', () => {
            if (typeof dialog.close === 'function') dialog.close();
            else dialog.removeAttribute('open');
        });
        // Click on the backdrop closes too.
        dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener('close', () => opener.focus());
    }

    // ---------- hide UI ----------

    // Hiding the UI leaves only the sky. Press I (or Escape) to bring it back.
    // For touch and mouse there is a Show UI button, but it stays invisible
    // until you tap or click empty sky, then fades again.
    const hideBtn = document.getElementById('hide-ui');
    const showBtn = document.getElementById('show-ui');
    let idleTimer = 0;

    function wake() {
        if (showBtn.hidden) return;
        showBtn.classList.remove('idle');
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => showBtn.classList.add('idle'), 3000);
    }

    function setUiHidden(hidden, viaKey) {
        header.hidden = hidden;
        showBtn.hidden = !hidden;
        layout();
        clearTimeout(idleTimer);
        if (!hidden) {
            hideBtn.focus();
        } else if (viaKey) {
            // Keyboard users have the key to come back, so show nothing at all.
            showBtn.classList.add('idle');
            if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        } else {
            showBtn.focus();
            wake();
        }
        statusEl.textContent = hidden ? 'Interface hidden. Press I or Escape to show it.' : 'Interface shown.';
    }

    hideBtn.addEventListener('click', () => setUiHidden(true, false));
    showBtn.addEventListener('click', () => setUiHidden(false, false));
    canvas.addEventListener('click', e => {
        if (!pieceAt(e.clientX, e.clientY)) wake();
    });
    window.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
        const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
        if (typing) return;
        if (e.key === 'i' || e.key === 'I') setUiHidden(!header.hidden, true);
        else if (e.key === 'Escape' && header.hidden) setUiHidden(false, true);
    });

    // ---------- run ----------

    function frame(t) {
        const dt = Math.min((t - lastFrame) / 1000 || 0, 0.1);
        lastFrame = t;
        if (playing) step(dt);
        hovered = pointer ? pieceAt(pointer.x, pointer.y) : null;
        canvas.style.cursor = hovered ? 'pointer' : 'default';
        updateCard();
        draw(dt);
        requestAnimationFrame(frame);
    }

    window.addEventListener('resize', layout);
    reducedMotion.addEventListener('change', e => { if (e.matches) setPlaying(false); });

    layout();
    requestAnimationFrame(frame);

    // data/live.json is refreshed daily on the server; data/debris.json is the
    // snapshot committed with the code, used wherever the live file is absent.
    const load = url => fetch(url).then(res => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json();
    });

    load('data/weather.json').then(currentWeather, () => null).then(reading => setSky(reading || {}));

    load('data/live.json')
        .catch(() => load('data/debris.json'))
        .then(doc => {
            const rows = Array.isArray(doc) ? doc : doc.pieces;
            parents = doc.parents || {};
            prepare(rows);
            buildCredits();
            const note = document.getElementById('data-note');
            if (note) {
                const located = rows.filter(d => d.el).length;
                note.textContent = `${rows.length} fragments are in the sky` +
                    (doc.updated ? `, as catalogued on ${doc.updated}` : '') +
                    `. ${located} are placed from published tracking; the other ${rows.length - located} have no published position and are placed at random on their known orbits.`;
            }
        })
        .catch(err => {
            document.getElementById('tagline').textContent = 'The debris data could not be loaded. Try reloading.';
            console.error('junk: data failed to load', err);
        });
})();
