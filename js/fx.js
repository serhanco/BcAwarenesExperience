/* ============================================================
   SYMPHONY OF TOUCH — Visual effects
   A living background (WebGL silk), floating light with depth, ripples of light
   on every piano note, a 3D piano that leans towards the pointer, tilting cards
   and a confetti finale. Plain WebGL and Canvas 2D, no libraries, so phones
   load nothing extra. Everything degrades gracefully: without WebGL the CSS
   gradient stays, and with "reduce motion" the page keeps its look but stays still.
   ============================================================ */

'use strict';

window.FX = (function () {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

    // Brand palettes the background drifts between as the story moves on
    // (base, light sheen, deep fold). Kept close to Acıbadem pink.
    const MOODS = {
        awareness: [[0.933, 0.396, 0.518], [0.976, 0.655, 0.737], [0.800, 0.235, 0.388]],
        science:   [[0.922, 0.392, 0.540], [0.968, 0.655, 0.775], [0.760, 0.235, 0.420]],
        care:      [[0.945, 0.420, 0.505], [0.985, 0.700, 0.720], [0.820, 0.270, 0.360]]
    };
    function moodForStep(step) {
        if (step >= 6 && step <= 7) return MOODS.science;   // technology, diagnosis
        if (step >= 8 && step <= 10) return MOODS.care;     // doctors, treatment, journey
        return MOODS.awareness;
    }

    // ─── Pointer / tilt source ──────────────────────────────
    // -1..1 on both axes. Mouse on desktop, finger position on touch screens
    // (eases back to centre), and device tilt where the browser offers it
    // without a permission prompt.
    const ptr = { x: 0, y: 0, tx: 0, ty: 0, lastTouch: 0 };
    function setTarget(clientX, clientY) {
        ptr.tx = (clientX / window.innerWidth) * 2 - 1;
        ptr.ty = (clientY / window.innerHeight) * 2 - 1;
    }
    window.addEventListener('mousemove', e => setTarget(e.clientX, e.clientY), { passive: true });
    window.addEventListener('touchstart', e => {
        const t = e.touches[0];
        if (t) { setTarget(t.clientX, t.clientY); ptr.lastTouch = performance.now(); }
    }, { passive: true });
    window.addEventListener('touchmove', e => {
        const t = e.touches[0];
        if (t) { setTarget(t.clientX, t.clientY); ptr.lastTouch = performance.now(); }
    }, { passive: true });
    let hasOrientation = false;
    window.addEventListener('deviceorientation', e => {
        if (e.gamma == null || e.beta == null) return;
        hasOrientation = true;
        if (performance.now() - ptr.lastTouch < 1500) return;
        ptr.tx = Math.max(-1, Math.min(1, e.gamma / 30));
        ptr.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
    }, { passive: true });

    // ─── WebGL silk background ──────────────────────────────
    const VERT = 'attribute vec2 a; varying vec2 v; void main(){ v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
    const FRAG = `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
        precision highp float;
        #else
        precision mediump float;
        #endif
        varying vec2 v;
        uniform vec2 uRes;
        uniform float uTime;
        uniform vec2 uPtr;
        uniform vec3 uBase, uLight, uDeep;
        uniform vec3 uP0, uP1, uP2;   // light ripples: xy in uv, z = age in seconds (< 0 = off)

        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
            float s = 0.0, a = 0.5;
            for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
            return s;
        }
        float ring(vec3 P, vec2 p, float asp) {
            if (P.z < 0.0) return 0.0;
            vec2 c = vec2(P.x * asp, P.y);
            float d = distance(p, c) - P.z * 0.8;
            return exp(-d * d * 160.0) * exp(-P.z * 1.5);
        }
        void main() {
            float asp = uRes.x / uRes.y;
            vec2 p = vec2(v.x * asp, v.y);
            float t = uTime * 0.03;
            vec2 par = uPtr * 0.05;

            // Domain-warped noise folds the colour like draped silk
            vec2 q = vec2(fbm(p * 1.2 + par + vec2(0.0, t)), fbm(p * 1.2 + par + vec2(5.2, 1.3) - t));
            vec2 r = vec2(fbm(p * 1.5 + 2.6 * q + vec2(1.7, 9.2) + t * 1.3), fbm(p * 1.5 + 2.6 * q + vec2(8.3, 2.8) - t * 1.1));
            float f = fbm(p * 1.25 + 2.2 * r);
            float folds = sin((p.x * 0.9 - p.y * 1.3 + f * 3.4 + t * 1.5) * 3.14159);
            float sheen = pow(max(folds, 0.0), 3.0);

            vec3 col = mix(uDeep, uBase, smoothstep(0.18, 0.62, f));
            col = mix(col, uLight, sheen * 0.34 + smoothstep(0.62, 0.95, f) * 0.24);

            // A soft light that follows the pointer
            vec2 lp = vec2((0.5 + uPtr.x * 0.35) * asp, 0.62 - uPtr.y * 0.25);
            float ld = distance(p, lp);
            col += vec3(1.0, 0.86, 0.91) * 0.08 * exp(-ld * ld * 2.2);

            // Ripples of light from piano notes
            float rg = ring(uP0, p, asp) + ring(uP1, p, asp) + ring(uP2, p, asp);
            col += vec3(1.0, 0.92, 0.96) * rg * 0.3;

            float vg = smoothstep(1.15, 0.25, distance(v, vec2(0.5, 0.55)));
            col *= mix(0.84, 1.0, vg);
            gl_FragColor = vec4(col, 1.0);
        }`;

    const bg = {
        canvas: null, gl: null, prog: null, u: {}, ok: false,
        mood: MOODS.awareness.map(c => c.slice()), moodTarget: MOODS.awareness,
        pulses: [{ x: 0, y: 0, t: -1 }, { x: 0, y: 0, t: -1 }, { x: 0, y: 0, t: -1 }], nextPulse: 0
    };

    function initBackground() {
        bg.canvas = document.getElementById('bgCanvas');
        if (!bg.canvas) return;
        let gl = null;
        try {
            gl = bg.canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
        } catch (e) { gl = null; }
        if (!gl) return;
        const compile = (type, src) => {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(sh)); return null; }
            return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, VERT);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG);
        if (!vs || !fs) return;
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        ['uRes', 'uTime', 'uPtr', 'uBase', 'uLight', 'uDeep', 'uP0', 'uP1', 'uP2'].forEach(k => { bg.u[k] = gl.getUniformLocation(prog, k); });
        bg.gl = gl;
        bg.prog = prog;
        bg.ok = true;
        bg.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); bg.ok = false; bg.canvas.classList.remove('ready'); });
        resizeBackground();
    }

    function resizeBackground() {
        if (!bg.ok) return;
        // The silk is soft, so it is drawn at a low resolution and scaled up:
        // cheap on phones, and it looks the same.
        const w = window.innerWidth, h = window.innerHeight;
        const scale = Math.min(1, 560 / Math.max(w, h));
        bg.canvas.width = Math.max(2, Math.round(w * scale));
        bg.canvas.height = Math.max(2, Math.round(h * scale));
        bg.gl.viewport(0, 0, bg.canvas.width, bg.canvas.height);
    }

    function drawBackground(time, dt) {
        if (!bg.ok) return;
        const gl = bg.gl, u = bg.u;
        const k = Math.min(1, dt * 1.6);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) bg.mood[i][j] += (bg.moodTarget[i][j] - bg.mood[i][j]) * k;
        gl.uniform2f(u.uRes, bg.canvas.width, bg.canvas.height);
        gl.uniform1f(u.uTime, time);
        gl.uniform2f(u.uPtr, ptr.x, ptr.y);
        gl.uniform3fv(u.uBase, bg.mood[0]);
        gl.uniform3fv(u.uLight, bg.mood[1]);
        gl.uniform3fv(u.uDeep, bg.mood[2]);
        ['uP0', 'uP1', 'uP2'].forEach((name, i) => {
            const p = bg.pulses[i];
            const age = p.t < 0 ? -1 : time - p.t;
            gl.uniform3f(u[name], p.x, p.y, age > 3 ? -1 : age);
        });
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        if (!bg.canvas.classList.contains('ready')) bg.canvas.classList.add('ready');
    }

    // ─── Floating light, sparkles and confetti (Canvas 2D) ───
    const fx = { canvas: null, ctx: null, dpr: 1, w: 0, h: 0, orbs: [], sparks: [], confetti: [], sprite: null, pinkSprite: null };

    function makeSprite(r, g, b) {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const x = c.getContext('2d');
        const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
        grd.addColorStop(0.35, `rgba(${r},${g},${b},0.55)`);
        grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
        x.fillStyle = grd;
        x.fillRect(0, 0, 64, 64);
        return c;
    }

    function initParticles() {
        fx.canvas = document.getElementById('fxCanvas');
        if (!fx.canvas) return;
        fx.ctx = fx.canvas.getContext('2d');
        fx.sprite = makeSprite(255, 255, 255);
        fx.pinkSprite = makeSprite(255, 214, 228);
        resizeParticles();
    }

    function resizeParticles() {
        if (!fx.canvas) return;
        fx.dpr = Math.min(window.devicePixelRatio || 1, 2);
        fx.w = window.innerWidth;
        fx.h = window.innerHeight;
        fx.canvas.width = Math.round(fx.w * fx.dpr);
        fx.canvas.height = Math.round(fx.h * fx.dpr);
        const count = Math.round(Math.min(64, Math.max(26, (fx.w * fx.h) / 20000)));
        while (fx.orbs.length < count) fx.orbs.push(newOrb(true));
        fx.orbs.length = count;
    }

    // Each orb has a depth z (0 far … 1 near): near ones are larger, softer,
    // rise faster and move more with the pointer, which reads as depth.
    function newOrb(anywhere) {
        const z = Math.random();
        return {
            x: Math.random() * fx.w,
            y: anywhere ? Math.random() * fx.h : fx.h + 40,
            z,
            r: 3 + z * z * 34 + Math.random() * 3,
            vy: -(5 + z * 16),
            vx: 0,
            sway: Math.random() * Math.PI * 2,
            a: 0.05 + (1 - z) * 0.11 + Math.random() * 0.05,
            pink: Math.random() < 0.35
        };
    }

    function stepParticles(dt, time) {
        const ctx = fx.ctx;
        if (!ctx) return;
        ctx.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
        ctx.clearRect(0, 0, fx.w, fx.h);

        // Orbs
        for (const o of fx.orbs) {
            o.vx *= Math.pow(0.12, dt);
            o.y += (o.vy + (o.vyBoost || 0)) * dt;
            o.vyBoost = (o.vyBoost || 0) * Math.pow(0.12, dt);
            o.x += (o.vx + Math.sin(time * 0.4 + o.sway) * (4 + o.z * 6)) * dt;
            if (o.y < -60) Object.assign(o, newOrb(false));
            if (o.x < -60) o.x = fx.w + 50;
            if (o.x > fx.w + 60) o.x = -50;
            const px = o.x - ptr.x * o.z * 28;
            const py = o.y - ptr.y * o.z * 18;
            const s = o.r * 2;
            ctx.globalAlpha = o.a;
            ctx.drawImage(o.pink ? fx.pinkSprite : fx.sprite, px - o.r, py - o.r, s, s);
        }

        // Sparkles: four-point stars that fly out and fade
        for (let i = fx.sparks.length - 1; i >= 0; i--) {
            const p = fx.sparks[i];
            p.life -= dt;
            if (p.life <= 0) { fx.sparks.splice(i, 1); continue; }
            p.vx *= Math.pow(0.25, dt);
            p.vy = p.vy * Math.pow(0.25, dt) + 40 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            const k = p.life / p.max;
            ctx.globalAlpha = Math.min(1, k * 1.6);
            ctx.drawImage(fx.sprite, p.x - p.s * 2, p.y - p.s * 2, p.s * 4, p.s * 4);
            ctx.fillStyle = '#fff';
            const l = p.s * (1.5 + k);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - l); ctx.lineTo(p.x + p.s * 0.28, p.y); ctx.lineTo(p.x, p.y + l); ctx.lineTo(p.x - p.s * 0.28, p.y);
            ctx.closePath(); ctx.fill();
            ctx.beginPath();
            ctx.moveTo(p.x - l, p.y); ctx.lineTo(p.x, p.y + p.s * 0.28); ctx.lineTo(p.x + l, p.y); ctx.lineTo(p.x, p.y - p.s * 0.28);
            ctx.closePath(); ctx.fill();
        }

        // Confetti: petals and ribbon strips that tumble in 3D as they fall
        for (let i = fx.confetti.length - 1; i >= 0; i--) {
            const c = fx.confetti[i];
            c.life -= dt;
            c.vx *= Math.pow(0.5, dt);
            c.vy += 420 * dt;
            c.vy *= Math.pow(0.6, dt);
            c.x += (c.vx + Math.sin(c.phase * 0.7) * 30) * dt;
            c.y += c.vy * dt;
            c.phase += c.spin * dt;
            c.rot += c.rotSpeed * dt;
            if (c.life <= 0 || c.y > fx.h + 40) { fx.confetti.splice(i, 1); continue; }
            ctx.globalAlpha = Math.min(1, c.life * 1.5);
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.rotate(c.rot);
            ctx.scale(1, Math.cos(c.phase));
            ctx.fillStyle = c.color;
            if (c.petal) {
                ctx.beginPath();
                ctx.ellipse(0, 0, c.size * 0.55, c.size, 0, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillRect(-c.size * 0.3, -c.size, c.size * 0.6, c.size * 2);
            }
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }

    function sparkle(x, y, count, speed) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const v = speed * (0.4 + Math.random() * 0.8);
            const life = 0.6 + Math.random() * 0.6;
            fx.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, s: 1.5 + Math.random() * 2.5, life, max: life });
        }
    }

    // Push nearby orbs away from the struck key, like a shock wave
    function shove(x, y, radius, force) {
        for (const o of fx.orbs) {
            const dx = o.x - x, dy = o.y - y;
            const d = Math.hypot(dx, dy);
            if (d > radius || d < 1) continue;
            const k = (1 - d / radius) * force;
            o.vx += (dx / d) * k;
            o.vyBoost = (o.vyBoost || 0) + (dy / d) * k;
        }
    }

    // ─── 3D piano and tilting cards ─────────────────────────
    // The piano leans towards the mouse only while the mouse is over it, and
    // settles flat (transform: none) otherwise, so the key visual stays crisp
    // while people read. Every note gives it a small press.
    const piano = { el: null, col: null, press: 0, hover: false, hx: 0, hy: 0, rx: 0, ry: 0, flat: true };

    function initPianoHover() {
        piano.el = document.getElementById('pianoSvg');
        piano.col = document.getElementById('pianoColumn');
        if (!piano.col) return;
        piano.col.addEventListener('pointermove', e => {
            if (e.pointerType !== 'mouse') return;
            const r = piano.col.getBoundingClientRect();
            piano.hover = true;
            piano.hx = ((e.clientX - r.left) / r.width) * 2 - 1;
            piano.hy = ((e.clientY - r.top) / r.height) * 2 - 1;
        }, { passive: true });
        piano.col.addEventListener('pointerleave', () => { piano.hover = false; });
    }

    function updatePiano(dt) {
        if (!piano.el) return;
        piano.press = Math.max(0, piano.press - dt * 4.5);
        const tx = piano.hover ? piano.hx * 8 : 0;
        const ty = piano.hover ? -piano.hy * 5 : 0;
        const k = 1 - Math.pow(0.004, dt);
        piano.ry += (tx - piano.ry) * k;
        piano.rx += (ty - piano.rx) * k;
        const press = Math.sin(Math.min(1, piano.press) * Math.PI) * 0.018;
        const still = Math.abs(piano.rx) < 0.03 && Math.abs(piano.ry) < 0.03 && press === 0;
        if (still) {
            if (!piano.flat) { piano.el.style.transform = 'none'; piano.flat = true; piano.rx = piano.ry = 0; }
            return;
        }
        piano.flat = false;
        piano.el.style.transform = `rotateX(${piano.rx.toFixed(2)}deg) rotateY(${piano.ry.toFixed(2)}deg) scale(${(1 - press).toFixed(4)})`;
    }

    function initCardTilt() {
        const sel = '.stat-card, .doctor-card, .journey-stat, .age-row, .myth-card, .quiz-question';
        const apply = () => {
            document.querySelectorAll(sel).forEach(el => el.classList.toggle('tilt', finePointer.matches && !reduce.matches));
        };
        apply();
        if (finePointer.addEventListener) finePointer.addEventListener('change', apply);
        let active = null;
        document.addEventListener('pointermove', e => {
            if (e.pointerType !== 'mouse') return;
            const card = e.target.closest && e.target.closest('.tilt');
            if (active && active !== card) reset(active);
            active = card;
            if (!card) return;
            const r = card.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
            card.classList.add('tilting');
            card.style.setProperty('--ry', `${((px - 0.5) * 10).toFixed(2)}deg`);
            card.style.setProperty('--rx', `${((0.5 - py) * 10).toFixed(2)}deg`);
            card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
            card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
        }, { passive: true });
        document.addEventListener('pointerleave', () => { if (active) reset(active); active = null; });
        function reset(card) {
            card.classList.remove('tilting');
            card.style.setProperty('--rx', '0deg');
            card.style.setProperty('--ry', '0deg');
        }
    }

    // ─── Main loop ──────────────────────────────────────────
    let last = 0, start = 0, bgAccum = 1, running = false, raf = 0;

    function frame(now) {
        raf = requestAnimationFrame(frame);
        if (!start) start = now;
        const dt = Math.min(0.05, (now - (last || now)) / 1000);
        last = now;
        const time = (now - start) / 1000;

        // Ease the pointer; on touch screens drift back to centre after a touch
        if (!finePointer.matches && !hasOrientation && now - ptr.lastTouch > 1200) {
            ptr.tx *= Math.pow(0.3, dt);
            ptr.ty *= Math.pow(0.3, dt);
        }
        const k = 1 - Math.pow(0.02, dt);
        ptr.x += (ptr.tx - ptr.x) * k;
        ptr.y += (ptr.ty - ptr.y) * k;

        // The silk moves slowly, so 30 frames a second is plenty
        bgAccum += dt;
        if (bgAccum >= 1 / 30) { drawBackground(time, bgAccum); bgAccum = 0; }
        stepParticles(dt, time);
        updatePiano(dt);
    }

    function startLoop() {
        if (running) return;
        running = true;
        last = 0;
        raf = requestAnimationFrame(frame);
    }
    function stopLoop() {
        running = false;
        cancelAnimationFrame(raf);
    }

    // Still frame for "reduce motion": the look stays, nothing moves
    function drawStill() {
        drawBackground(12, 1);
        stepParticles(0, 0);
    }

    function init() {
        initBackground();
        initParticles();
        initCardTilt();
        initPianoHover();
        if (reduce.matches) drawStill(); else startLoop();
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stopLoop(); else if (!reduce.matches) startLoop();
        });
        let rt = 0;
        window.addEventListener('resize', () => {
            clearTimeout(rt);
            rt = setTimeout(() => { resizeBackground(); resizeParticles(); if (reduce.matches) drawStill(); }, 120);
        });
        if (reduce.addEventListener) reduce.addEventListener('change', () => { if (reduce.matches) { stopLoop(); drawStill(); } else startLoop(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    // ─── Public API (called from app.js) ─────────────────────
    return {
        // A piano note: a ripple of light and a shock wave from the key
        pulse(x, y) {
            piano.press = 1;
            if (reduce.matches) return;
            const time = (performance.now() - start) / 1000;
            const p = bg.pulses[bg.nextPulse];
            bg.nextPulse = (bg.nextPulse + 1) % bg.pulses.length;
            p.x = x / window.innerWidth;
            p.y = 1 - y / window.innerHeight;
            p.t = time;
            shove(x, y, Math.max(fx.w, fx.h) * 0.45, 120);
            sparkle(x, y, 7, 150);
        },
        // The welcome button: a bigger bloom of light
        burst(x, y) {
            if (reduce.matches) return;
            const time = (performance.now() - start) / 1000;
            bg.pulses.forEach((p, i) => { p.x = x / window.innerWidth; p.y = 1 - y / window.innerHeight; p.t = time - i * 0.18; });
            shove(x, y, Math.max(fx.w, fx.h) * 0.8, 260);
            sparkle(x, y, 26, 320);
        },
        // Slides drift the background between palettes
        setMood(step) {
            bg.moodTarget = moodForStep(step);
            if (reduce.matches) setTimeout(drawStill, 0);
        },
        // Form sent: confetti of pink and white petals and ribbon strips
        celebrate(x, y) {
            if (reduce.matches) return;
            const colors = ['#ffffff', '#ffe0ea', '#ffb3c8', '#ff8fb0', '#ee6584', '#d6336c'];
            for (let i = 0; i < 150; i++) {
                const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
                const v = 380 + Math.random() * 520;
                fx.confetti.push({
                    x: x + (Math.random() - 0.5) * 60, y,
                    vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                    size: 4 + Math.random() * 5,
                    rot: Math.random() * Math.PI, rotSpeed: (Math.random() - 0.5) * 8,
                    phase: Math.random() * Math.PI * 2, spin: 6 + Math.random() * 8,
                    color: colors[i % colors.length],
                    petal: Math.random() < 0.45,
                    life: 4 + Math.random() * 1.5
                });
            }
            sparkle(x, y, 20, 260);
        }
    };
})();
