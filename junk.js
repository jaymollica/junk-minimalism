// Junk — a wind chime of space debris.
// Each fragment circles an Earth whose centre sits far below the window, so
// only the top of every orbit crosses the screen. Entering and leaving the
// window rings a bell.

(() => {
    'use strict';

    const COLOR = { field: '#c8b40a', earth: '#ffc0cb', junk: '#00ff7f', held: '#ffa500', ink: '#1a1700' };
    const DOT_RADIUS = { SMALL: 5, MEDIUM: 10, LARGE: 15 };
    const HIT_RADIUS = 24;               // generous target for fingers
    const REVOLUTION = [240, 660];       // seconds per lap, fastest to slowest
    const PITCHES = [62, 64, 68, 71];    // D, E, G#, B as MIDI notes in octave 4
    const OCTAVE = { SMALL: 1, MEDIUM: 0, LARGE: -1 };
    const COUNTRY = {
        US: 'United States', CIS: 'USSR / Russia', PRC: 'China', CA: 'Canada', ESA: 'ESA',
        ITSO: 'Intelsat', FR: 'France', JPN: 'Japan', IND: 'India', UK: 'United Kingdom',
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
    let pulses = [];
    let view = { w: 0, h: 0, cx: 0, cy: 0, earth: 0, rMin: 0, rMax: 0 };
    let playing = !reducedMotion.matches;
    let hovered = null;
    let pointer = null;
    let lastFrame = 0;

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
            p.orbit = view.rMin + p.altitude * (view.rMax - view.rMin);
            place(p);
            p.visible = inView(p);
        }
    }

    function place(p) {
        p.x = view.cx + p.orbit * Math.cos(p.angle);
        p.y = view.cy + p.orbit * Math.sin(p.angle);
    }

    function inView(p) {
        return p.x > -p.r && p.x < view.w + p.r && p.y > -p.r && p.y < view.h + p.r;
    }

    // ---------- data ----------

    function prepare(rows) {
        const apogees = rows.map(d => d.apogee);
        const periods = rows.map(d => d.period);
        const aMin = Math.min(...apogees);
        const aMax = Math.max(...apogees);
        const pMin = Math.min(...periods);
        const pMax = Math.max(...periods);
        // Most debris sits within a few hundred km of the geostationary belt and
        // a couple of strays ride far above it; a log scale keeps both readable.
        const lift = a => Math.log1p((a - aMin) / 300);
        const liftMax = lift(aMax) || 1;

        pieces = rows.map(d => {
            const size = DOT_RADIUS[d.size] ? d.size : 'SMALL';
            const slow = pMax > pMin ? (d.period - pMin) / (pMax - pMin) : 0.5;
            const lap = REVOLUTION[0] + slow * (REVOLUTION[1] - REVOLUTION[0]);
            return {
                data: d,
                size,
                r: DOT_RADIUS[size],
                altitude: lift(d.apogee) / liftMax,
                angle: Math.random() * Math.PI * 2,
                speed: (Math.PI * 2) / lap,
                midi: PITCHES[d.id % PITCHES.length] + 12 * OCTAVE[size],
                held: false,
                visible: false,
                orbit: 0, x: 0, y: 0,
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
        return [country, year && `launched ${year}`, `apogee ${Math.round(d.apogee).toLocaleString('en-US')} km`]
            .filter(Boolean).join(' · ');
    }

    // ---------- list dialog ----------

    function buildList() {
        piecesEl.textContent = '';
        for (const p of pieces) {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('aria-pressed', 'false');
            const text = document.createElement('span');
            const name = document.createElement('span');
            name.className = 'name';
            name.textContent = p.data.name;
            const meta = document.createElement('span');
            meta.className = 'meta';
            meta.textContent = describe(p.data);
            text.append(name, meta);
            const state = document.createElement('span');
            state.className = 'state';
            state.textContent = 'Drifting';
            btn.append(text, state);
            btn.addEventListener('click', () => toggleHold(p));
            li.append(btn);
            piecesEl.append(li);
            p.button = btn;
        }
    }

    function toggleHold(p) {
        p.held = !p.held;
        if (p.button) {
            p.button.setAttribute('aria-pressed', String(p.held));
            p.button.querySelector('.state').textContent = p.held ? 'Held' : 'Drifting';
        }
        statusEl.textContent = `${p.data.name} ${p.held ? 'held' : 'released'}.`;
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
        bus.gain.value = 0.32;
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
        for (const p of pieces) {
            if (p.held) continue;
            p.angle = (p.angle + p.speed * dt) % (Math.PI * 2);
            place(p);
            const now = inView(p);
            if (now !== p.visible) {
                p.visible = now;
                chime(p, now);
                pulses.push({ p, age: 0 });
            }
        }
    }

    // ---------- drawing ----------

    function draw(dt) {
        const { w, h } = view;
        ctx.fillStyle = COLOR.field;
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
        const lines = [p.data.name + (p.held ? ' (held)' : ''), describe(p.data)];
        ctx.textBaseline = 'middle';
        ctx.font = '700 14px "Helvetica Neue", Helvetica, Arial, sans-serif';
        const w1 = ctx.measureText(lines[0]).width;
        ctx.font = '400 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
        const width = Math.max(w1, ctx.measureText(lines[1]).width);

        let x = p.x + p.r + pad;
        if (x + width > view.w - 8) x = p.x - p.r - pad - width;
        x = Math.max(8, Math.min(x, view.w - width - 8));
        // If the label had to slide over the dot, lift it clear instead.
        const overlaps = x < p.x + p.r + 4 && x + width > p.x - p.r - 4;
        const y = Math.max(20, Math.min(overlaps ? p.y - p.r - 30 : p.y - 9, view.h - 30));

        ctx.fillStyle = COLOR.ink;
        ctx.font = '700 14px "Helvetica Neue", Helvetica, Arial, sans-serif';
        ctx.fillText(lines[0], x, y);
        ctx.font = '400 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
        ctx.fillText(lines[1], x, y + 18);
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

    // ---------- run ----------

    function frame(t) {
        const dt = Math.min((t - lastFrame) / 1000 || 0, 0.1);
        lastFrame = t;
        if (playing) step(dt);
        hovered = pointer ? pieceAt(pointer.x, pointer.y) : null;
        canvas.style.cursor = hovered ? 'pointer' : 'default';
        draw(dt);
        requestAnimationFrame(frame);
    }

    window.addEventListener('resize', layout);
    reducedMotion.addEventListener('change', e => { if (e.matches) setPlaying(false); });

    layout();
    requestAnimationFrame(frame);

    fetch('data/debris.json')
        .then(res => {
            if (!res.ok) throw new Error(res.status);
            return res.json();
        })
        .then(doc => {
            const rows = Array.isArray(doc) ? doc : doc.pieces;
            prepare(rows);
            const note = document.getElementById('data-note');
            if (note) {
                note.textContent = `${rows.length} fragments are in the sky` +
                    (doc.updated ? `, as catalogued on ${doc.updated}.` : '.');
            }
        })
        .catch(err => {
            document.getElementById('tagline').textContent = 'The debris data could not be loaded. Try reloading.';
            console.error('junk: data failed to load', err);
        });
})();
