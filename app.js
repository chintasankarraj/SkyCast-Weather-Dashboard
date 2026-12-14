/* =========================================================
   SkyCast — Atmospheric Weather Cockpit
   Core Engine, Canvas FX, Geocoding & Telemetry
========================================================= */

const API_KEY = "f8c8ea05c27d362281e2d2ca41801051";
const WEATHER_API = "https://api.openweathermap.org/data/2.5";
const GEO_API = "https://api.openweathermap.org/geo/1.0";
const OPEN_METEO_API = "https://api.open-meteo.com/v1/forecast";

// =====================================================
// APPLICATION STATE
// =====================================================

const state = {
    unit: localStorage.getItem("skycast_unit") || "metric", // 'metric' | 'imperial'
    themeMode: localStorage.getItem("skycast_theme") || "auto", // 'auto' | 'night'
    chartMode: "temp", // 'temp' | 'precip' | 'wind'
    mapLayer: "precipitation_new", // 'precipitation_new' | 'clouds_new' | 'temp_new' | 'wind_new'
    selectedDayKey: null,
    selectedHourIdx: null,
    cityTimezone: 0,
    currentData: null,
    forecastData: null,
    aqiData: null,
    uvData: null,
    lastSyncedAt: null,
    pinnedTempCache: {}, // label -> tempC
    recentSearches: JSON.parse(localStorage.getItem("skycast_recent") || "[]"),
    favorites: JSON.parse(localStorage.getItem("skycast_favorites") || "[]"),
    suggestions: [],
    activeSuggestionIdx: -1,
    clockTimer: null,
};

let weatherChart = null;
let leafletMap = null;
let leafletWeatherLayer = null;
let leafletMarker = null;

// =====================================================
// DOM REFERENCES
// =====================================================

const dom = {
    bg: document.getElementById("weatherBackground"),
    canvas: document.getElementById("weatherCanvas"),
    cityInput: document.getElementById("city"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    searchBtn: document.getElementById("searchBtn"),
    suggestionsList: document.getElementById("searchSuggestions"),
    locationBtn: document.getElementById("locationBtn"),
    unitC: document.getElementById("unitC"),
    unitF: document.getElementById("unitF"),
    themeBtn: document.getElementById("themeBtn"),
    themeIcon: document.getElementById("themeIcon"),
    soundBtn: document.getElementById("soundBtn"),
    soundIcon: document.getElementById("soundIcon"),
    soundLabel: document.getElementById("soundLabel"),
    volumePopover: document.getElementById("volumePopover"),
    volumeSlider: document.getElementById("volumeSlider"),
    volumeValue: document.getElementById("volumeValue"),
    favoritesBar: document.getElementById("favoritesBar"),
    favoritesList: document.getElementById("favoritesList"),
    recentBar: document.getElementById("recentBar"),
    historyList: document.getElementById("historyList"),
    loader: document.getElementById("loader"),
    cityName: document.getElementById("cityName"),
    favToggleBtn: document.getElementById("favToggleBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    shareBtn: document.getElementById("shareBtn"),
    localTime: document.getElementById("localTime"),
    coordBadge: document.getElementById("coordBadge"),
    updatedBadge: document.getElementById("updatedBadge"),
    alertBanner: document.getElementById("alertBanner"),
    currentDiv: document.getElementById("current"),
    weatherInsight: document.getElementById("weatherInsight"),
    chartCanvas: document.getElementById("tempChart"),
    chartSubtitle: document.getElementById("chartSubtitle"),
    daylightDuration: document.getElementById("daylightDuration"),
    sunInfo: document.getElementById("sunInfo"),
    aqiBadge: document.getElementById("aqiBadge"),
    aqiInfo: document.getElementById("aqiInfo"),
    metricsGrid: document.getElementById("metricsGrid"),
    hourlyForecast: document.getElementById("hourlyForecast"),
    hourlyPrev: document.getElementById("hourlyPrev"),
    hourlyNext: document.getElementById("hourlyNext"),
    forecastDiv: document.getElementById("forecast"),
    mapSubtitle: document.getElementById("mapSubtitle"),
    mapLegend: document.getElementById("mapLegend"),
    recenterMapBtn: document.getElementById("recenterMapBtn"),
    toastContainer: document.getElementById("toastContainer"),
};

// =====================================================
// ATMOSPHERIC PARTICLE CANVAS ENGINE
// =====================================================

const WeatherFX = (() => {
    const ctx = dom.canvas.getContext("2d");
    let width = 0;
    let height = 0;
    let particles = [];
    let mode = "clear-day";
    let lightningAlpha = 0;
    let nextLightning = 0;
    let animId = null;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        dom.canvas.width = width * dpr;
        dom.canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        initParticles();
    }

    function initParticles() {
        particles = [];
        if (prefersReducedMotion) return;

        if (mode === "rain" || mode === "thunder") {
            const count = mode === "thunder" ? 150 : 100;
            for (let i = 0; i < count; i++) {
                particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    len: 14 + Math.random() * 18,
                    speed: 11 + Math.random() * 9,
                    opacity: 0.15 + Math.random() * 0.35,
                    drift: -1.6 - Math.random() * 0.8,
                });
            }
        } else if (mode === "snow" || mode === "snow-flurries") {
            const count = mode === "snow" ? 120 : 60;
            for (let i = 0; i < count; i++) {
                const isCrystal = i % 5 === 0;
                particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    r: isCrystal ? 4 + Math.random() * 4 : 1.5 + Math.random() * 3.5,
                    speedY: (mode === "snow" ? 0.7 : 0.45) + Math.random() * 1.4,
                    driftX: (Math.random() - 0.35) * 0.4,
                    phase: Math.random() * Math.PI * 2,
                    rot: Math.random() * Math.PI * 2,
                    rotSpeed: (Math.random() - 0.5) * 0.02,
                    opacity: 0.35 + Math.random() * 0.58,
                    isCrystal,
                });
            }
        } else if (mode === "clear-night" || mode === "deep-night") {
            for (let i = 0; i < 110; i++) {
                particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height * 0.85,
                    r: 0.6 + Math.random() * 1.7,
                    twinkleSpeed: 0.015 + Math.random() * 0.03,
                    phase: Math.random() * Math.PI * 2,
                });
            }
        } else if (mode === "clear-day") {
            for (let i = 0; i < 28; i++) {
                particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    r: 2 + Math.random() * 18,
                    vx: (Math.random() - 0.5) * 0.25,
                    vy: -0.15 - Math.random() * 0.25,
                    opacity: 0.03 + Math.random() * 0.06,
                });
            }
        } else {
            // clouds / mist
            for (let i = 0; i < 14; i++) {
                particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height * 0.75,
                    w: 180 + Math.random() * 260,
                    h: 60 + Math.random() * 90,
                    vx: 0.15 + Math.random() * 0.35,
                    opacity: mode === "mist" ? 0.06 + Math.random() * 0.06 : 0.035 + Math.random() * 0.045,
                });
            }
        }
    }

    function setMode(newMode) {
        if (mode === newMode && particles.length > 0) return;
        mode = newMode;
        lightningAlpha = 0;
        initParticles();
    }

    function tick(now) {
        ctx.clearRect(0, 0, width, height);

        if (!prefersReducedMotion) {
            if (mode === "rain" || mode === "thunder") {
                if (mode === "thunder") {
                    if (now > nextLightning) {
                        lightningAlpha = 0.28;
                        nextLightning = now + 4500 + Math.random() * 7500;
                        if (typeof WeatherAudio !== "undefined") {
                            setTimeout(() => WeatherAudio.triggerThunder(), 220);
                        }
                    }
                    if (lightningAlpha > 0.005) {
                        ctx.fillStyle = `rgba(224, 231, 255, ${lightningAlpha})`;
                        ctx.fillRect(0, 0, width, height);
                        lightningAlpha *= 0.86;
                    }
                }

                ctx.lineWidth = 1.25;
                ctx.lineCap = "round";
                for (const p of particles) {
                    ctx.strokeStyle = `rgba(186, 230, 253, ${p.opacity})`;
                    ctx.beginPath();
                    ctx.moveTo(p.x, p.y);
                    ctx.lineTo(p.x + p.drift, p.y + p.len);
                    ctx.stroke();

                    p.x += p.drift * 0.5;
                    p.y += p.speed;
                    if (p.y > height + 20) {
                        p.y = -25;
                        p.x = Math.random() * (width + 60);
                    }
                }
            } else if (mode === "snow" || mode === "snow-flurries") {
                for (const p of particles) {
                    p.phase += 0.02;
                    p.rot += p.rotSpeed;
                    p.y += p.speedY;
                    p.x += Math.sin(p.phase) * 0.65 + p.driftX;
                    if (p.y > height + 14) {
                        p.y = -14;
                        p.x = Math.random() * width;
                    }
                    if (p.x > width + 14) p.x = -14;
                    if (p.x < -14) p.x = width + 14;

                    if (p.isCrystal) {
                        ctx.save();
                        ctx.translate(p.x, p.y);
                        ctx.rotate(p.rot);
                        ctx.strokeStyle = `rgba(240, 249, 255, ${p.opacity})`;
                        ctx.lineWidth = 1.1;
                        for (let arm = 0; arm < 3; arm++) {
                            ctx.beginPath();
                            ctx.moveTo(-p.r, 0);
                            ctx.lineTo(p.r, 0);
                            ctx.stroke();
                            ctx.rotate(Math.PI / 3);
                        }
                        ctx.restore();
                    } else {
                        ctx.fillStyle = `rgba(248, 250, 252, ${p.opacity})`;
                        ctx.beginPath();
                        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            } else if (mode === "clear-night" || mode === "deep-night") {
                for (const p of particles) {
                    p.phase += p.twinkleSpeed;
                    const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase));
                    ctx.fillStyle = `rgba(248, 250, 252, ${alpha})`;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                    ctx.fill();
                }
            } else if (mode === "clear-day") {
                for (const p of particles) {
                    p.x += p.vx;
                    p.y += p.vy;
                    if (p.y < -30) {
                        p.y = height + 30;
                        p.x = Math.random() * width;
                    }
                    ctx.fillStyle = `rgba(255, 251, 235, ${p.opacity})`;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                    ctx.fill();
                }
            } else {
                for (const p of particles) {
                    p.x += p.vx;
                    if (p.x - p.w > width) p.x = -p.w;
                    const grad = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, p.w * 0.6);
                    grad.addColorStop(0, `rgba(226, 232, 240, ${p.opacity})`);
                    grad.addColorStop(1, "rgba(226, 232, 240, 0)");
                    ctx.fillStyle = grad;
                    ctx.beginPath();
                    ctx.ellipse(p.x, p.y, p.w * 0.6, p.h * 0.5, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        animId = requestAnimationFrame(tick);
    }

    function start() {
        resize();
        window.addEventListener("resize", resize);
        if (!animId) animId = requestAnimationFrame(tick);
    }

    return { start, setMode };
})();

// =====================================================
// PROCEDURAL WEB AUDIO AMBIENT SOUNDSCAPE ENGINE
// =====================================================

const WeatherAudio = (() => {
    let ctx = null;
    let masterGain = null;
    let pinkNoiseBuffer = null;
    let enabled = false;
    let volume = Number(localStorage.getItem("skycast_volume") ?? 0.55);
    let currentScene = { condition: "Clear", isDay: true, windMs: 3 };
    let activeSources = [];
    let ambientTimer = null;

    function ensureContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;

        if (!ctx) {
            ctx = new AudioCtx();
            masterGain = ctx.createGain();
            masterGain.gain.setValueAtTime(0, ctx.currentTime);
            masterGain.connect(ctx.destination);
            pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 4);
        }

        if (ctx.state === "suspended") {
            ctx.resume();
        }
        return true;
    }

    function createPinkNoiseBuffer(audioCtx, seconds = 4) {
        const length = audioCtx.sampleRate * seconds;
        const buffer = audioCtx.createBuffer(2, length, audioCtx.sampleRate);

        for (let ch = 0; ch < 2; ch++) {
            const output = buffer.getChannelData(ch);
            let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
            for (let i = 0; i < length; i++) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
                b6 = white * 0.115926;
            }
        }
        return buffer;
    }

    function clearLayers() {
        clearTimeout(ambientTimer);
        ambientTimer = null;
        activeSources.forEach((node) => {
            try {
                node.stop?.();
                node.disconnect?.();
            } catch {
                // Ignore already-stopped nodes
            }
        });
        activeSources = [];
    }

    function addNoiseLoop(filterType, freq, q, gainLevel, lfoConfig = null) {
        if (!ctx || !pinkNoiseBuffer) return;

        const src = ctx.createBufferSource();
        src.buffer = pinkNoiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(freq, ctx.currentTime);
        if (q) filter.Q.setValueAtTime(q, ctx.currentTime);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainLevel, ctx.currentTime);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        if (lfoConfig) {
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.type = "sine";
            lfo.frequency.setValueAtTime(lfoConfig.rate, ctx.currentTime);
            lfoGain.gain.setValueAtTime(lfoConfig.depth, ctx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(lfoConfig.target === "gain" ? gain.gain : filter.frequency);
            lfo.start();
            activeSources.push(lfo);
        }

        src.start();
        activeSources.push(src);
    }

    function triggerThunder() {
        if (!enabled || !ctx || !pinkNoiseBuffer) return;
        const c = (currentScene.condition || "").toLowerCase();
        if (!c.includes("thunder")) return;

        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = pinkNoiseBuffer;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.setValueAtTime(220, now);
        lowpass.frequency.exponentialRampToValueAtTime(48, now + 3.6);

        const rumbleGain = ctx.createGain();
        rumbleGain.gain.setValueAtTime(0.001, now);
        rumbleGain.gain.linearRampToValueAtTime(0.85, now + 0.14);
        rumbleGain.gain.exponentialRampToValueAtTime(0.28, now + 1.1);
        rumbleGain.gain.linearRampToValueAtTime(0.45, now + 1.45);
        rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 4.2);

        src.connect(lowpass);
        lowpass.connect(rumbleGain);
        rumbleGain.connect(masterGain);

        src.start(now);
        src.stop(now + 4.3);
    }

    function scheduleNightCricket() {
        if (!enabled || !ctx) return;
        const c = (currentScene.condition || "").toLowerCase();
        if (currentScene.isDay || c.includes("rain") || c.includes("thunder") || c.includes("snow")) return;

        const now = ctx.currentTime;
        const pulses = 3 + Math.floor(Math.random() * 2);
        for (let i = 0; i < pulses; i++) {
            const t = now + i * 0.055;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(4150 + Math.random() * 140, t);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.022, t + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
            osc.connect(g);
            g.connect(masterGain);
            osc.start(t);
            osc.stop(t + 0.042);
        }

        ambientTimer = setTimeout(scheduleNightCricket, 2200 + Math.random() * 3400);
    }

    function getSceneLabel(condition, isDay, windMs) {
        const c = (condition || "").toLowerCase();
        if (c.includes("thunder")) return "Thunder";
        if (c.includes("drizzle")) return "Drizzle";
        if (c.includes("rain")) return "Rain";
        if (c.includes("snow")) return "Snow";
        if (c.includes("mist") || c.includes("fog") || c.includes("haze")) return "Mist";
        if (windMs >= 8) return "Wind";
        if (c.includes("cloud")) return "Breeze";
        return isDay ? "Breeze" : "Night Air";
    }

    function buildScene() {
        if (!enabled || !ctx) return;
        clearLayers();

        const { condition, isDay, windMs } = currentScene;
        const c = (condition || "").toLowerCase();
        const windGain = Math.min(0.42, Math.max(0.06, (windMs || 2) * 0.026));

        if (c.includes("thunder")) {
            // Heavy rain + wind + thunder claps
            addNoiseLoop("lowpass", 1350, 0.7, 0.48);
            addNoiseLoop("bandpass", 2400, 1.4, 0.14, { rate: 0.35, depth: 0.05, target: "gain" });
            addNoiseLoop("bandpass", 280, 2.0, Math.max(windGain, 0.2), { rate: 0.14, depth: 140, target: "freq" });
            triggerThunder();
        } else if (c.includes("rain") || c.includes("drizzle")) {
            const isDrizzle = c.includes("drizzle");
            addNoiseLoop("lowpass", isDrizzle ? 1750 : 1150, 0.7, isDrizzle ? 0.24 : 0.4);
            addNoiseLoop("bandpass", 2600, 1.3, isDrizzle ? 0.09 : 0.13, { rate: 0.3, depth: 0.04, target: "gain" });
            addNoiseLoop("bandpass", 250, 1.8, windGain * 0.7, { rate: 0.11, depth: 90, target: "freq" });
        } else if (c.includes("snow") || c.includes("mist") || c.includes("fog") || c.includes("haze")) {
            // Soft hushed winter / misty air
            addNoiseLoop("lowpass", 360, 0.6, 0.22);
            addNoiseLoop("bandpass", 220, 2.4, windGain * 0.85, { rate: 0.09, depth: 80, target: "freq" });
        } else {
            // Clear or Cloudy: natural sweeping outdoor breeze (+ night crickets after sunset)
            addNoiseLoop("bandpass", 280, 2.1, windGain, { rate: 0.1, depth: 130, target: "freq" });
            addNoiseLoop("lowpass", 480, 0.7, 0.07);
            if (!isDay && c.includes("clear")) {
                ambientTimer = setTimeout(scheduleNightCricket, 900);
            }
        }
    }

    function updateButtonUI() {
        if (!dom.soundBtn) return;
        const label = enabled
            ? getSceneLabel(currentScene.condition, currentScene.isDay, currentScene.windMs)
            : "Sound";
        dom.soundBtn.classList.toggle("active", enabled);
        dom.soundBtn.setAttribute("aria-pressed", String(enabled));
        dom.soundIcon.textContent = enabled ? "🔊" : "🔇";
        dom.soundLabel.textContent = label;
        dom.volumePopover.classList.toggle("hidden", !enabled);
    }

    function toggle() {
        if (!enabled) {
            if (!ensureContext()) {
                showToast("Web Audio API is not supported in this browser.", "error");
                return;
            }
            enabled = true;
            buildScene();
            masterGain.gain.cancelScheduledValues(ctx.currentTime);
            masterGain.gain.setValueAtTime(masterGain.gain.value, ctx.currentTime);
            masterGain.gain.linearRampToValueAtTime(volume, ctx.currentTime + 0.7);
            const sceneName = getSceneLabel(currentScene.condition, currentScene.isDay, currentScene.windMs);
            showToast(`Ambient ${sceneName.toLowerCase()} soundscape enabled`, "success");
        } else {
            enabled = false;
            clearTimeout(ambientTimer);
            if (ctx && masterGain) {
                const now = ctx.currentTime;
                masterGain.gain.cancelScheduledValues(now);
                masterGain.gain.setValueAtTime(masterGain.gain.value, now);
                masterGain.gain.linearRampToValueAtTime(0, now + 0.45);
                setTimeout(() => {
                    if (!enabled) clearLayers();
                }, 500);
            }
        }
        updateButtonUI();
    }

    function setVolume(val01) {
        volume = Math.min(1, Math.max(0, val01));
        localStorage.setItem("skycast_volume", String(volume));
        if (enabled && ctx && masterGain) {
            masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.08);
        }
    }

    function setWeather(condition, isDay, windMs) {
        currentScene = { condition, isDay, windMs };
        if (enabled) {
            buildScene();
        }
        updateButtonUI();
    }

    function initUI() {
        const pct = Math.round(volume * 100);
        if (dom.volumeSlider) dom.volumeSlider.value = String(pct);
        if (dom.volumeValue) dom.volumeValue.textContent = `${pct}%`;
        updateButtonUI();
    }

    return { initUI, toggle, setVolume, setWeather, triggerThunder };
})();

// =====================================================
// UNIT & FORMATTING HELPERS
// =====================================================

function formatTemp(celsiusValue, includeUnit = false) {
    const val = state.unit === "imperial" ? (celsiusValue * 9) / 5 + 32 : celsiusValue;
    const rounded = Math.round(val);
    return includeUnit ? `${rounded}°${state.unit === "imperial" ? "F" : "C"}` : `${rounded}°`;
}

function convertTempNumber(celsiusValue) {
    return state.unit === "imperial"
        ? Number(((celsiusValue * 9) / 5 + 32).toFixed(1))
        : Number(celsiusValue.toFixed(1));
}

function formatWindSpeed(msValue) {
    if (state.unit === "imperial") {
        return `${(msValue * 2.23694).toFixed(1)} mph`;
    }
    return `${(msValue * 3.6).toFixed(1)} km/h`;
}

function convertWindNumber(msValue) {
    return state.unit === "imperial"
        ? Number((msValue * 2.23694).toFixed(1))
        : Number((msValue * 3.6).toFixed(1));
}

function formatVisibility(meters) {
    if (typeof meters !== "number") return "N/A";
    if (state.unit === "imperial") {
        return `${(meters / 1609.34).toFixed(1)} mi`;
    }
    return `${(meters / 1000).toFixed(1)} km`;
}

function getWindCompass(deg = 0) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
}

function getWindDirectionFull(deg = 0) {
    const names = [
        "North",
        "Northeast",
        "East",
        "Southeast",
        "South",
        "Southwest",
        "West",
        "Northwest",
    ];
    return names[Math.round(deg / 45) % 8];
}

function calculateDewPointC(tempC, humidity) {
    const a = 17.27;
    const b = 237.7;
    const alpha = (a * tempC) / (b + tempC) + Math.log(Math.max(humidity, 1) / 100);
    return (b * alpha) / (a - alpha);
}

function formatLocalTimeFromOffset(unixSec, tzOffsetSec, options = {}) {
    const d = new Date((unixSec + tzOffsetSec) * 1000);
    return d.toLocaleTimeString("en-US", {
        timeZone: "UTC",
        ...options,
    });
}

function formatLocalDateKey(unixSec, tzOffsetSec) {
    const d = new Date((unixSec + tzOffsetSec) * 1000);
    return d.toISOString().split("T")[0];
}

function isDaytimeAt(unixSec, sunrise, sunset) {
    if (!sunrise || !sunset) return true;
    return unixSec >= sunrise && unixSec < sunset;
}

// =====================================================
// CUSTOM ANIMATED SVG WEATHER ICONS
// =====================================================

function getWeatherSVG(conditionMain = "Clear", isDay = true, className = "") {
    const c = conditionMain.toLowerCase();

    if (c.includes("thunder")) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g class="svg-float">
                <path d="M18 40H47C51.9706 40 56 35.9706 56 31C56 26.3127 52.4112 22.4628 47.8339 22.0391C46.3519 16.8226 41.5567 13 35.8571 13C28.9926 13 23.4286 18.5641 23.4286 25.4286C23.4286 25.8179 23.4465 26.2031 23.4815 26.5834C19.7882 27.186 17 30.3917 17 34.2143C17 37.4097 19.6863 40 23 40H18Z" fill="#94A3B8"/>
                <path d="M18 40H47C51.9706 40 56 35.9706 56 31C56 26.3127 52.4112 22.4628 47.8339 22.0391C46.3519 16.8226 41.5567 13 35.8571 13C28.9926 13 23.4286 18.5641 23.4286 25.4286C23.4286 25.8179 23.4465 26.2031 23.4815 26.5834C19.7882 27.186 17 30.3917 17 34.2143C17 37.4097 19.6863 40 23 40Z" fill="url(#cloudDarkGrad)" opacity="0.9"/>
            </g>
            <path class="svg-bolt" d="M35 38L28 49H34L31 58L42 45H35.5L39 38H35Z" fill="#FDE047"/>
            <defs>
                <linearGradient id="cloudDarkGrad" x1="17" y1="13" x2="54" y2="40" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#E2E8F0"/>
                    <stop offset="1" stop-color="#64748B"/>
                </linearGradient>
            </defs>
        </svg>`;
    }

    if (c.includes("rain") || c.includes("drizzle")) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g class="svg-float">
                <path d="M18 39H47C51.9706 39 56 34.9706 56 30C56 25.3127 52.4112 21.4628 47.8339 21.0391C46.3519 15.8226 41.5567 12 35.8571 12C28.9926 12 23.4286 17.5641 23.4286 24.4286C23.4286 24.8179 23.4465 25.2031 23.4815 25.5834C19.7882 26.186 17 29.3917 17 33.2143C17 36.4097 19.6863 39 23 39H18Z" fill="#E2E8F0"/>
            </g>
            <line class="svg-drop" x1="25" y1="44" x2="23" y2="52" stroke="#60A5FA" stroke-width="3" stroke-linecap="round"/>
            <line class="svg-drop-2" x1="34" y1="44" x2="32" y2="53" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/>
            <line class="svg-drop-3" x1="43" y1="44" x2="41" y2="52" stroke="#60A5FA" stroke-width="3" stroke-linecap="round"/>
        </svg>`;
    }

    if (c.includes("snow")) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g class="svg-float">
                <path d="M18 38H47C51.9706 38 56 33.9706 56 29C56 24.3127 52.4112 20.4628 47.8339 20.0391C46.3519 14.8226 41.5567 11 35.8571 11C28.9926 11 23.4286 16.5641 23.4286 23.4286C23.4286 23.8179 23.4465 24.2031 23.4815 24.5834C19.7882 25.186 17 28.3917 17 32.2143C17 35.4097 19.6863 38 23 38H18Z" fill="#F1F5F9"/>
            </g>
            <circle class="svg-drop" cx="25" cy="47" r="2.6" fill="#E0F2FE"/>
            <circle class="svg-drop-2" cx="34" cy="49" r="3" fill="#FFFFFF"/>
            <circle class="svg-drop-3" cx="43" cy="46" r="2.6" fill="#E0F2FE"/>
        </svg>`;
    }

    if (c.includes("mist") || c.includes("fog") || c.includes("haze") || c.includes("smoke") || c.includes("dust")) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g class="svg-float">
                <line x1="12" y1="24" x2="52" y2="24" stroke="#CBD5E1" stroke-width="4" stroke-linecap="round" opacity="0.75"/>
                <line x1="16" y1="33" x2="48" y2="33" stroke="#E2E8F0" stroke-width="4" stroke-linecap="round"/>
                <line x1="10" y1="42" x2="50" y2="42" stroke="#94A3B8" stroke-width="4" stroke-linecap="round" opacity="0.8"/>
            </g>
        </svg>`;
    }

    if (c.includes("cloud")) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            ${isDay ? `<circle cx="23" cy="24" r="9" fill="#FBBF24"/>` : `<path d="M27 16C21.5 16.5 17.5 21.5 18 27C18.5 31.5 22 35 26.5 35.5C23 33.5 21 29.5 21.5 25C22 21 24.2 18 27 16Z" fill="#FDE68A"/>`}
            <g class="svg-float">
                <path d="M19 46H48C52.9706 46 57 41.9706 57 37C57 32.3127 53.4112 28.4628 48.8339 28.0391C47.3519 22.8226 42.5567 19 36.8571 19C29.9926 19 24.4286 24.5641 24.4286 31.4286C24.4286 31.8179 24.4465 32.2031 24.4815 32.5834C20.7882 33.186 18 36.3917 18 40.2143C18 43.4097 20.6863 46 24 46H19Z" fill="#F8FAFC" fill-opacity="0.94"/>
            </g>
        </svg>`;
    }

    // Clear Day vs Clear Night
    if (!isDay) {
        return `
        <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g class="svg-float">
                <path d="M39.5 15C30.3873 15 23 22.3873 23 31.5C23 40.6127 30.3873 48 39.5 48C44.0872 48 48.2371 46.1292 51.2302 43.1066C49.6877 43.5249 48.0652 43.75 46.3906 43.75C36.6479 43.75 28.75 35.8521 28.75 26.1094C28.75 21.8555 30.2557 17.9539 32.7629 14.9061C34.9182 14.9679 37.1819 15 39.5 15Z" fill="#FDE68A"/>
            </g>
            <circle cx="48" cy="20" r="2" fill="#FEF08A"/>
            <circle cx="17" cy="20" r="1.5" fill="#E2E8F0" opacity="0.8"/>
            <circle cx="52" cy="30" r="1.5" fill="#FEF08A" opacity="0.85"/>
        </svg>`;
    }

    return `
    <svg class="${className}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g class="svg-spin-slow">
            <line x1="32" y1="6" x2="32" y2="12" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="32" y1="52" x2="32" y2="58" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="6" y1="32" x2="12" y2="32" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="52" y1="32" x2="58" y2="32" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="13.6" y1="13.6" x2="17.8" y2="17.8" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="46.2" y1="46.2" x2="50.4" y2="50.4" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="50.4" y1="13.6" x2="46.2" y2="17.8" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
            <line x1="17.8" y1="46.2" x2="13.6" y2="50.4" stroke="#FDE047" stroke-width="3.2" stroke-linecap="round"/>
        </g>
        <circle cx="32" cy="32" r="14" fill="url(#sunCoreGrad)"/>
        <defs>
            <radialGradient id="sunCoreGrad" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(27 27) rotate(45) scale(24)">
                <stop stop-color="#FEF08A"/>
                <stop offset="1" stop-color="#F59E0B"/>
            </radialGradient>
        </defs>
    </svg>`;
}

// =====================================================
// TOAST & LOADER
// =====================================================

function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${type === "error" ? "⚠️" : type === "success" ? "✓" : "ℹ️"}</span><span>${message}</span>`;
    dom.toastContainer.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateX(16px)";
        toast.style.transition = "all 0.25s ease";
        setTimeout(() => toast.remove(), 260);
    }, 3400);
}

function setLoading(isLoading) {
    dom.loader.classList.toggle("hidden", !isLoading);
}

// =====================================================
// ATMOSPHERE & THEME ENGINE
// =====================================================

function isSnowZoneClimate(conditionMain = "", description = "", tempC = 15, lat = 0) {
    const c = conditionMain.toLowerCase();
    const desc = description.toLowerCase();
    if (c.includes("snow") || desc.includes("sleet") || desc.includes("blizzard")) return "snow";
    if (!c.includes("rain") && !c.includes("drizzle") && !c.includes("thunder")) {
        if (tempC <= 0 || (Math.abs(lat) >= 60 && tempC <= 2)) return "snow-flurries";
    }
    return null;
}

function applyAtmosphere(conditionMain = "Clear", isDay = true, meta = {}) {
    dom.bg.className = "";
    const c = conditionMain.toLowerCase();
    const snowType = isSnowZoneClimate(conditionMain, meta.description || "", meta.tempC ?? 15, meta.lat ?? 0);

    if (state.themeMode === "night") {
        dom.bg.classList.add("bg-deep-night");
        const nightFx =
            c.includes("thunder") ? "thunder" :
            c.includes("rain") || c.includes("drizzle") ? "rain" :
            snowType || "deep-night";
        WeatherFX.setMode(nightFx);
        dom.themeIcon.textContent = "🌙";
        return;
    }

    dom.themeIcon.textContent = "✨";

    if (c.includes("thunder")) {
        dom.bg.classList.add("bg-thunder");
        WeatherFX.setMode("thunder");
    } else if (c.includes("rain") || c.includes("drizzle")) {
        dom.bg.classList.add("bg-rain");
        WeatherFX.setMode("rain");
    } else if (snowType) {
        dom.bg.classList.add(isDay ? "bg-snow" : "bg-snow-night");
        WeatherFX.setMode(snowType);
    } else if (c.includes("mist") || c.includes("fog") || c.includes("haze") || c.includes("smoke")) {
        dom.bg.classList.add("bg-mist");
        WeatherFX.setMode("mist");
    } else if (c.includes("cloud")) {
        dom.bg.classList.add(isDay ? "bg-clouds-day" : "bg-clouds-night");
        WeatherFX.setMode("clouds");
    } else {
        dom.bg.classList.add(isDay ? "bg-clear-day" : "bg-clear-night");
        WeatherFX.setMode(isDay ? "clear-day" : "clear-night");
    }
}

// =====================================================
// DATA FETCHING (CURRENT + FORECAST + AQI + GEO)
// =====================================================

async function fetchWeatherByCity(cityQuery) {
    const clean = cityQuery.trim();
    if (!clean) {
        showToast("Please enter a city name.", "error");
        return;
    }

    setLoading(true);
    try {
        const [currentRes, forecastRes] = await Promise.all([
            fetch(`${WEATHER_API}/weather?q=${encodeURIComponent(clean)}&appid=${API_KEY}&units=metric`),
            fetch(`${WEATHER_API}/forecast?q=${encodeURIComponent(clean)}&appid=${API_KEY}&units=metric`),
        ]);

        const currentJson = await currentRes.json();
        const forecastJson = await forecastRes.json();

        if (Number(currentJson.cod) !== 200 || Number(forecastJson.cod) !== 200) {
            setLoading(false);
            showToast(currentJson.message ? `City error: ${currentJson.message}` : "City not found.", "error");
            return;
        }

        await finalizeWeatherPayload(currentJson, forecastJson);
    } catch (err) {
        console.error(err);
        setLoading(false);
        showToast("Network error while fetching weather data.", "error");
    }
}

async function fetchWeatherByCoords(lat, lon, displayLabel = null) {
    setLoading(true);
    try {
        const [currentRes, forecastRes] = await Promise.all([
            fetch(`${WEATHER_API}/weather?lat=${lat}&lon=${lon}&appid=${API_KEY}&units=metric`),
            fetch(`${WEATHER_API}/forecast?lat=${lat}&lon=${lon}&appid=${API_KEY}&units=metric`),
        ]);

        const currentJson = await currentRes.json();
        const forecastJson = await forecastRes.json();

        if (Number(currentJson.cod) !== 200 || Number(forecastJson.cod) !== 200) {
            setLoading(false);
            showToast("Unable to load weather for that location.", "error");
            return;
        }

        if (displayLabel) {
            currentJson._displayLabel = displayLabel;
        }

        await finalizeWeatherPayload(currentJson, forecastJson);
    } catch (err) {
        console.error(err);
        setLoading(false);
        showToast("Network error while fetching location weather.", "error");
    }
}

async function finalizeWeatherPayload(currentJson, forecastJson) {
    state.currentData = currentJson;
    state.forecastData = forecastJson;
    state.cityTimezone = currentJson.timezone || forecastJson.city?.timezone || 0;
    state.selectedDayKey = null;
    state.selectedHourIdx = null;
    state.lastSyncedAt = new Date();

    const { lat, lon } = currentJson.coord;

    // Fetch AQI and UV Index in parallel without blocking main render if either fails
    const [aqiSettled, uvSettled] = await Promise.allSettled([
        fetch(`${WEATHER_API}/air_pollution?lat=${lat}&lon=${lon}&appid=${API_KEY}`).then((r) => r.json()),
        fetch(`${OPEN_METEO_API}?latitude=${lat}&longitude=${lon}&current=uv_index&daily=uv_index_max&timezone=auto`).then((r) => r.json()),
    ]);

    state.aqiData = aqiSettled.status === "fulfilled" ? aqiSettled.value?.list?.[0] || null : null;
    if (uvSettled.status === "fulfilled" && uvSettled.value?.current) {
        state.uvData = {
            current: uvSettled.value.current.uv_index,
            max: uvSettled.value.daily?.uv_index_max?.[0] ?? null,
        };
    } else {
        state.uvData = null;
    }

    const canonicalName = `${currentJson.name}${currentJson.sys?.country ? `, ${currentJson.sys.country}` : ""}`;
    state.pinnedTempCache[canonicalName] = currentJson.main.temp;
    localStorage.setItem("skycast_lastCity", canonicalName);
    addRecentSearch({
        label: canonicalName,
        lat,
        lon,
    });

    setLoading(false);
    renderAll();
    hydratePinnedChips();
}

// =====================================================
// GEOCODING AUTOCOMPLETE
// =====================================================

let suggestTimer = null;

async function handleSearchInput() {
    const val = dom.cityInput.value.trim();
    dom.clearSearchBtn.classList.toggle("hidden", val.length === 0);

    clearTimeout(suggestTimer);
    if (val.length < 2) {
        hideSuggestions();
        return;
    }

    suggestTimer = setTimeout(async () => {
        try {
            const res = await fetch(
                `${GEO_API}/direct?q=${encodeURIComponent(val)}&limit=5&appid=${API_KEY}`
            );
            if (!res.ok) return;
            const places = await res.json();
            state.suggestions = Array.isArray(places) ? places : [];
            state.activeSuggestionIdx = -1;
            renderSuggestions();
        } catch {
            hideSuggestions();
        }
    }, 260);
}

function renderSuggestions() {
    if (!state.suggestions.length) {
        hideSuggestions();
        return;
    }

    dom.suggestionsList.innerHTML = state.suggestions
        .map((place, idx) => {
            const sub = [place.state, place.country].filter(Boolean).join(", ");
            return `
            <li class="suggestion-item ${idx === state.activeSuggestionIdx ? "active" : ""}" data-index="${idx}" role="option">
                <span class="suggestion-main">${place.name}</span>
                <span class="suggestion-sub">${sub}</span>
            </li>`;
        })
        .join("");

    dom.suggestionsList.classList.remove("hidden");
}

function hideSuggestions() {
    dom.suggestionsList.classList.add("hidden");
    dom.suggestionsList.innerHTML = "";
    state.suggestions = [];
    state.activeSuggestionIdx = -1;
}

function selectSuggestion(idx) {
    const place = state.suggestions[idx];
    if (!place) return;
    const label = `${place.name}${place.country ? `, ${place.country}` : ""}`;
    dom.cityInput.value = label;
    dom.clearSearchBtn.classList.remove("hidden");
    hideSuggestions();
    fetchWeatherByCoords(place.lat, place.lon, label);
}

// =====================================================
// SAVED FAVORITES & RECENT SEARCHES
// =====================================================

function addRecentSearch(entry) {
    state.recentSearches = state.recentSearches.filter(
        (item) => item.label.toLowerCase() !== entry.label.toLowerCase()
    );
    state.recentSearches.unshift(entry);
    if (state.recentSearches.length > 6) state.recentSearches.pop();
    localStorage.setItem("skycast_recent", JSON.stringify(state.recentSearches));
    renderPlacesBars();
}

function removeRecentSearch(label) {
    state.recentSearches = state.recentSearches.filter((item) => item.label !== label);
    localStorage.setItem("skycast_recent", JSON.stringify(state.recentSearches));
    renderPlacesBars();
}

function isCurrentCityFavorited() {
    if (!state.currentData) return false;
    const label = `${state.currentData.name}${state.currentData.sys?.country ? `, ${state.currentData.sys.country}` : ""}`;
    return state.favorites.some((f) => f.label.toLowerCase() === label.toLowerCase());
}

function toggleFavoriteCurrentCity() {
    if (!state.currentData) return;
    const label = `${state.currentData.name}${state.currentData.sys?.country ? `, ${state.currentData.sys.country}` : ""}`;

    if (isCurrentCityFavorited()) {
        state.favorites = state.favorites.filter((f) => f.label.toLowerCase() !== label.toLowerCase());
        showToast(`Unpinned ${label}`);
    } else {
        state.favorites.unshift({
            label,
            lat: state.currentData.coord.lat,
            lon: state.currentData.coord.lon,
        });
        if (state.favorites.length > 8) state.favorites.pop();
        showToast(`Pinned ${label} to favorites`, "success");
    }

    localStorage.setItem("skycast_favorites", JSON.stringify(state.favorites));
    updateFavoriteButtonUI();
    renderPlacesBars();
}

function updateFavoriteButtonUI() {
    const active = isCurrentCityFavorited();
    dom.favToggleBtn.classList.toggle("active", active);
    dom.favToggleBtn.textContent = active ? "★" : "☆";
    dom.favToggleBtn.title = active ? "Remove from pinned cities" : "Pin city to favorites";
}

function renderPlacesBars() {
    // Favorites
    if (state.favorites.length > 0) {
        dom.favoritesBar.classList.remove("hidden");
        dom.favoritesList.innerHTML = "";
        state.favorites.forEach((cityObj) => {
            const cachedTemp = state.pinnedTempCache[cityObj.label];
            const tempTag = typeof cachedTemp === "number" ? ` <span class="mono" style="opacity:0.9;">• ${formatTemp(cachedTemp)}</span>` : "";
            const chip = document.createElement("div");
            chip.className = "city-chip pinned";
            chip.innerHTML = `<span>★ ${cityObj.label}${tempTag}</span><span class="chip-remove" title="Unpin">×</span>`;
            chip.addEventListener("click", (e) => {
                if (e.target.classList.contains("chip-remove")) {
                    state.favorites = state.favorites.filter((f) => f.label !== cityObj.label);
                    localStorage.setItem("skycast_favorites", JSON.stringify(state.favorites));
                    updateFavoriteButtonUI();
                    renderPlacesBars();
                } else {
                    dom.cityInput.value = cityObj.label;
                    dom.clearSearchBtn.classList.remove("hidden");
                    if (typeof cityObj.lat === "number" && typeof cityObj.lon === "number") {
                        fetchWeatherByCoords(cityObj.lat, cityObj.lon);
                    } else {
                        fetchWeatherByCity(cityObj.label);
                    }
                }
            });
            dom.favoritesList.appendChild(chip);
        });
    } else {
        dom.favoritesBar.classList.add("hidden");
    }

    // Recent
    if (state.recentSearches.length > 0) {
        dom.recentBar.classList.remove("hidden");
        dom.historyList.innerHTML = "";
        state.recentSearches.forEach((cityObj) => {
            const chip = document.createElement("div");
            chip.className = "city-chip";
            chip.innerHTML = `<span>${cityObj.label}</span><span class="chip-remove" title="Remove">×</span>`;
            chip.addEventListener("click", (e) => {
                if (e.target.classList.contains("chip-remove")) {
                    removeRecentSearch(cityObj.label);
                } else {
                    dom.cityInput.value = cityObj.label;
                    dom.clearSearchBtn.classList.remove("hidden");
                    if (typeof cityObj.lat === "number" && typeof cityObj.lon === "number") {
                        fetchWeatherByCoords(cityObj.lat, cityObj.lon);
                    } else {
                        fetchWeatherByCity(cityObj.label);
                    }
                }
            });
            dom.historyList.appendChild(chip);
        });
    } else {
        dom.recentBar.classList.add("hidden");
    }
}

async function hydratePinnedChips() {
    const missing = state.favorites.filter(
        (f) => typeof f.lat === "number" && typeof f.lon === "number" && typeof state.pinnedTempCache[f.label] !== "number"
    );
    if (!missing.length) return;

    await Promise.allSettled(
        missing.map(async (f) => {
            const res = await fetch(`${WEATHER_API}/weather?lat=${f.lat}&lon=${f.lon}&appid=${API_KEY}&units=metric`);
            const json = await res.json();
            if (Number(json.cod) === 200 && json.main) {
                state.pinnedTempCache[f.label] = json.main.temp;
            }
        })
    );
    renderPlacesBars();
}

// =====================================================
// MASTER RENDER ORCHESTRATOR
// =====================================================

function renderAll() {
    if (!state.currentData || !state.forecastData) return;

    const current = state.currentData;
    const list = state.forecastData.list;
    const isDay = isDaytimeAt(current.dt, current.sys?.sunrise, current.sys?.sunset);

    applyAtmosphere(current.weather[0].main, isDay, {
        description: current.weather[0].description,
        tempC: current.main.temp,
        lat: current.coord.lat,
    });
    WeatherAudio.setWeather(current.weather[0].main, isDay, current.wind?.speed ?? 3);
    renderCityBanner(current);
    renderAlertBanner(current, list);
    renderHeroWeather(current, list, isDay);
    renderMetricsGrid(current, list);
    renderSunArc(current.sys);
    renderAQI();
    renderHourlyTimeline(list, current.sys);
    renderForecastOutlook(list);
    renderTelemetryChart(list);
    renderWeatherMap(current);
    renderPlacesBars();
    updateFavoriteButtonUI();
}

// =====================================================
// CITY BANNER & LIVE CLOCK
// =====================================================

function renderCityBanner(current) {
    const country = current.sys?.country ? `, ${current.sys.country}` : "";
    dom.cityName.textContent = `${current.name}${country}`;
    document.title = `${formatTemp(current.main.temp)} ${current.name} • SkyCast`;

    const lat = current.coord.lat.toFixed(2);
    const lon = current.coord.lon.toFixed(2);
    dom.coordBadge.textContent = `${Math.abs(lat)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon)}° ${lon >= 0 ? "E" : "W"}`;
    dom.coordBadge.classList.remove("hidden");

    if (state.lastSyncedAt) {
        const syncedStr = state.lastSyncedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        dom.updatedBadge.textContent = `Synced ${syncedStr}`;
        dom.updatedBadge.classList.remove("hidden");
    }

    startLiveCityClock();
}

function renderAlertBanner(current, forecastList) {
    const cond = current.weather[0].main.toLowerCase();
    const tempC = current.main.temp;
    const windKmh = current.wind.speed * 3.6;
    const vis = current.visibility ?? 10000;
    const aqi = state.aqiData?.main?.aqi ?? 1;
    const uv = state.uvData?.current ?? 0;
    const maxPop = Math.round(Math.max(...forecastList.slice(0, 3).map((s) => s.pop || 0)) * 100);

    let alert = null;

    if (cond.includes("thunder")) {
        alert = {
            severity: "severity-danger",
            badge: "Storm Advisory",
            text: "Active thunderstorm conditions detected in this region. Limit outdoor travel and monitor radar below.",
        };
    } else if (tempC >= 35) {
        alert = {
            severity: "severity-danger",
            badge: "Heat Advisory",
            text: `Extreme heat (${formatTemp(tempC, true)}). Avoid strenuous midday activity and hydrate frequently.`,
        };
    } else if (tempC <= 0) {
        alert = {
            severity: "severity-info",
            badge: "Freeze Advisory",
            text: `Sub-freezing temperatures (${formatTemp(tempC, true)}). Watch for frost or icy roads.`,
        };
    } else if (windKmh >= 40) {
        alert = {
            severity: "",
            badge: "High Wind",
            text: `Strong sustained winds (${formatWindSpeed(current.wind.speed)}). Expect gusts across exposed areas.`,
        };
    } else if (aqi >= 4) {
        alert = {
            severity: "severity-danger",
            badge: "Air Quality Alert",
            text: "Elevated air pollution levels detected. Sensitive groups should reduce prolonged outdoor exertion.",
        };
    } else if (uv >= 8) {
        alert = {
            severity: "",
            badge: "High UV",
            text: `Very high UV Index (${uv.toFixed(1)}). Broad-spectrum SPF 30+ and protective eyewear advised.`,
        };
    } else if (vis < 1500) {
        alert = {
            severity: "",
            badge: "Low Visibility",
            text: `Reduced visibility (${formatVisibility(vis)}) due to mist or fog. Drive cautiously.`,
        };
    } else if (maxPop >= 80 && cond.includes("rain")) {
        alert = {
            severity: "severity-info",
            badge: "Rain Watch",
            text: `High precipitation probability (${maxPop}%) over the next few hours.`,
        };
    }

    if (!alert) {
        dom.alertBanner.classList.add("hidden");
        dom.alertBanner.innerHTML = "";
        return;
    }

    dom.alertBanner.className = `alert-banner ${alert.severity}`.trim();
    dom.alertBanner.innerHTML = `<span class="alert-badge">${alert.badge}</span><span>${alert.text}</span>`;
    dom.alertBanner.classList.remove("hidden");
}

function startLiveCityClock() {
    clearInterval(state.clockTimer);
    const updateClock = () => {
        const nowSec = Math.floor(Date.now() / 1000);
        const d = new Date((nowSec + state.cityTimezone) * 1000);
        const formatted = d.toLocaleString("en-US", {
            timeZone: "UTC",
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
        });
        dom.localTime.textContent = `🕒 ${formatted}`;
    };
    updateClock();
    state.clockTimer = setInterval(updateClock, 15000);
}

// =====================================================
// HERO WEATHER & SMART INSIGHT
// =====================================================

function renderHeroWeather(current, forecastList, isDay) {
    const todaySlots = forecastList.slice(0, 8);
    const highC = Math.max(current.main.temp_max, ...todaySlots.map((s) => s.main.temp_max));
    const lowC = Math.min(current.main.temp_min, ...todaySlots.map((s) => s.main.temp_min));
    const dewC = calculateDewPointC(current.main.temp, current.main.humidity);
    const spreadC = Math.max(0, Math.round(highC - lowC));
    const spreadDisplay = state.unit === "imperial" ? Math.round((highC - lowC) * 1.8) : spreadC;
    const unitSymbol = state.unit === "imperial" ? "°F" : "°C";
    const phaseLabel = isDay ? "☀️ Daytime Cycle" : "🌙 Nighttime Cycle";
    const comfortLabel =
        current.main.temp >= 28 ? "Warm / Humid" :
        current.main.temp >= 18 ? "Mild & Comfortable" :
        current.main.temp >= 8 ? "Cool / Brisk" : "Cold";

    dom.currentDiv.innerHTML = `
        <div class="hero-top">
            <div class="hero-temp-block">
                <div class="current-temp">${formatTemp(current.main.temp)}</div>
                <div class="condition-badge">${current.weather[0].description}</div>
            </div>
            <div class="hero-icon-stage">
                ${getWeatherSVG(current.weather[0].main, isDay)}
            </div>
        </div>
        <div class="hero-substats">
            <div class="substat-box">
                <div class="substat-label">Feels Like</div>
                <div class="substat-val mono">${formatTemp(current.main.feels_like)}</div>
            </div>
            <div class="substat-box">
                <div class="substat-label">24h High / Low</div>
                <div class="substat-val mono">${formatTemp(highC)} / ${formatTemp(lowC)}</div>
            </div>
            <div class="substat-box">
                <div class="substat-label">Dew Point</div>
                <div class="substat-val mono">${formatTemp(dewC)}</div>
            </div>
        </div>
        <div class="hero-comfort-panel">
            <div class="comfort-row">
                <span>Thermal Comfort</span>
                <strong>${comfortLabel}</strong>
            </div>
            <div class="comfort-row">
                <span>24h Temp Swing</span>
                <strong class="mono">Δ ${spreadDisplay}${unitSymbol}</strong>
            </div>
            <div class="comfort-row">
                <span>Solar Phase</span>
                <strong>${phaseLabel}</strong>
            </div>
        </div>
    `;

    // Contextual Weather Insight
    const maxPop = Math.round(Math.max(...forecastList.slice(0, 4).map((s) => s.pop || 0)) * 100);
    const tempC = current.main.temp;
    const windKmh = current.wind.speed * 3.6;
    const cond = current.weather[0].main.toLowerCase();

    let icon = "🌤️";
    let insight = "Pleasant atmospheric conditions ahead.";

    if (cond.includes("thunder")) {
        icon = "⛈️";
        insight = "Thunderstorms nearby — best to stay indoors and avoid open areas.";
    } else if (cond.includes("rain") || maxPop >= 60) {
        icon = "☔";
        insight = `Up to ${maxPop}% chance of rain in the coming hours — bring an umbrella.`;
    } else if (cond.includes("snow") || tempC <= 2) {
        icon = "🧥";
        insight = "Freezing temperatures — wear insulated layers and watch for slick surfaces.";
    } else if (tempC >= 32) {
        icon = "💧";
        insight = "High heat index — stay hydrated and seek shade during peak afternoon hours.";
    } else if (windKmh >= 32) {
        icon = "💨";
        insight = "Breezy to gusty winds expected — secure lightweight outdoor items.";
    } else if (tempC < 15) {
        icon = "🧣";
        insight = "Crisp, cool air — a light jacket or sweater will keep you comfortable.";
    } else if (isDay && cond.includes("clear")) {
        icon = "🕶️";
        insight = "Clear skies and great visibility — ideal weather for outdoor plans.";
    } else if (!isDay && cond.includes("clear")) {
        icon = "✨";
        insight = "Calm, clear night sky — great conditions for stargazing.";
    }

    dom.weatherInsight.innerHTML = `<span>${icon}</span><span>${insight}</span>`;
    dom.weatherInsight.classList.remove("hidden");
}

// =====================================================
// 8-CARD ATMOSPHERIC & ASTRONOMICAL METRICS STRIP
// =====================================================

function getMoonPhaseInfo(date = new Date()) {
    const synodicMonth = 29.53058867;
    const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
    const daysSince = (date.getTime() - knownNewMoon) / 86400000;
    const age = ((daysSince % synodicMonth) + synodicMonth) % synodicMonth;
    const phaseRatio = age / synodicMonth;
    const illumination = Math.round(((1 - Math.cos(2 * Math.PI * phaseRatio)) / 2) * 100);

    let name = "New Moon";
    let icon = "🌑";
    if (age < 1.85) { name = "New Moon"; icon = "🌑"; }
    else if (age < 5.54) { name = "Waxing Crescent"; icon = "🌒"; }
    else if (age < 9.23) { name = "First Quarter"; icon = "🌓"; }
    else if (age < 12.92) { name = "Waxing Gibbous"; icon = "🌔"; }
    else if (age < 16.61) { name = "Full Moon"; icon = "🌕"; }
    else if (age < 20.3) { name = "Waning Gibbous"; icon = "🌖"; }
    else if (age < 23.99) { name = "Last Quarter"; icon = "🌗"; }
    else if (age < 27.68) { name = "Waning Crescent"; icon = "🌘"; }

    return { name, icon, illumination };
}

function renderMetricsGrid(current, forecastList) {
    const windDeg = Math.round(current.wind?.deg ?? 0);
    const windCompass = getWindCompass(windDeg);
    const windFull = getWindDirectionFull(windDeg);
    const windSub = current.wind?.gust
        ? `From ${windFull} (${windDeg}°) • Gusts ${formatWindSpeed(current.wind.gust)}`
        : `From ${windFull} (${windDeg}°)`;

    const humidity = current.main.humidity;
    const humidityLabel = humidity > 75 ? "Humid air" : humidity < 35 ? "Dry air" : "Comfortable";

    const pressure = current.main.pressure;
    const pressurePct = Math.min(100, Math.max(5, ((pressure - 970) / 70) * 100));
    const pressureLabel = pressure < 1005 ? "Low pressure" : pressure > 1020 ? "High pressure" : "Steady normal";

    const visMeters = current.visibility ?? 10000;
    const visLabel = visMeters >= 9000 ? "Crystal clear" : visMeters >= 4000 ? "Moderate" : "Reduced";

    const clouds = current.clouds?.all ?? 0;
    const cloudLabel = clouds < 20 ? "Mostly clear" : clouds < 65 ? "Scattered clouds" : "Overcast cover";

    const nextPop = Math.round(Math.max(...forecastList.slice(0, 3).map((s) => s.pop || 0)) * 100);
    const rainVol = current.rain?.["1h"] || forecastList[0]?.rain?.["3h"] || 0;
    const popSub = rainVol > 0 ? `${rainVol.toFixed(1)} mm expected` : nextPop > 40 ? "Umbrella advised" : "Low rain risk";

    const uvVal = state.uvData?.current;
    const uvMax = state.uvData?.max;
    const uvDisplay = typeof uvVal === "number" ? uvVal.toFixed(1) : "—";
    const uvPct = typeof uvVal === "number" ? Math.min(100, Math.max(4, (uvVal / 11) * 100)) : 0;
    const uvRisk =
        typeof uvVal !== "number" ? "Unavailable" :
        uvVal < 3 ? `Low${uvMax != null ? ` • Peak ${uvMax.toFixed(0)}` : ""}` :
        uvVal < 6 ? `Moderate${uvMax != null ? ` • Peak ${uvMax.toFixed(0)}` : ""}` :
        uvVal < 8 ? `High • SPF advised` : `Very High • Seek shade`;

    const moon = getMoonPhaseInfo(new Date());

    dom.metricsGrid.innerHTML = `
        <div class="metric-card">
            <div class="metric-top">
                <span>Wind</span>
                <div class="wind-compass" title="Wind blowing from ${windFull} (${windDeg}°)">
                    <span class="wind-compass-north">N</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="transform: rotate(${windDeg}deg); transition: transform 0.6s ease;">
                        <path d="M12 3L16.5 18L12 14.5L7.5 18L12 3Z" fill="#60A5FA"/>
                    </svg>
                </div>
            </div>
            <div class="wind-val-row">
                <div class="metric-val mono">${formatWindSpeed(current.wind.speed)}</div>
                <span class="wind-dir-badge">${windCompass} ${windDeg}°</span>
            </div>
            <div class="metric-sub">${windSub}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Humidity</span><span>💧</span></div>
            <div class="metric-val mono">${humidity}%</div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${humidity}%"></div></div>
            <div class="metric-sub">${humidityLabel}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Pressure</span><span>⏲️</span></div>
            <div class="metric-val mono">${pressure} <small style="font-size:0.75rem;font-weight:500;">hPa</small></div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${pressurePct}%"></div></div>
            <div class="metric-sub">${pressureLabel}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Visibility</span><span>👁️</span></div>
            <div class="metric-val mono">${formatVisibility(visMeters)}</div>
            <div class="metric-sub">${visLabel}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Cloud Cover</span><span>☁️</span></div>
            <div class="metric-val mono">${clouds}%</div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${clouds}%"></div></div>
            <div class="metric-sub">${cloudLabel}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Rain Chance</span><span>☔</span></div>
            <div class="metric-val mono">${nextPop}%</div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${nextPop}%"></div></div>
            <div class="metric-sub">${popSub}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>UV Index</span><span>☀️</span></div>
            <div class="metric-val mono">${uvDisplay}</div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${uvPct}%;background:linear-gradient(90deg,#22c55e,#eab308,#ef4444);"></div></div>
            <div class="metric-sub">${uvRisk}</div>
        </div>

        <div class="metric-card">
            <div class="metric-top"><span>Lunar Phase</span><span>${moon.icon}</span></div>
            <div class="metric-val">${moon.name}</div>
            <div class="metric-bar-track"><div class="metric-bar-fill" style="width:${moon.illumination}%;background:linear-gradient(90deg,#94a3b8,#fde68a);"></div></div>
            <div class="metric-sub">${moon.illumination}% illuminated</div>
        </div>
    `;
}

// =====================================================
// SOLAR CYCLE ARC SVG
// =====================================================

function renderSunArc(sys) {
    if (!sys?.sunrise || !sys?.sunset) {
        dom.sunInfo.innerHTML = `<p class="card-subtitle">Solar data unavailable</p>`;
        return;
    }

    const sunriseStr = formatLocalTimeFromOffset(sys.sunrise, state.cityTimezone, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
    const sunsetStr = formatLocalTimeFromOffset(sys.sunset, state.cityTimezone, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });

    const totalSec = Math.max(sys.sunset - sys.sunrise, 1);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.round((totalSec % 3600) / 60);
    dom.daylightDuration.textContent = `${hrs}h ${mins}m`;

    const nowSec = Math.floor(Date.now() / 1000);
    const rawProgress = (nowSec - sys.sunrise) / totalSec;
    const isDay = rawProgress >= 0 && rawProgress <= 1;
    const t = Math.min(1, Math.max(0, rawProgress));

    // Quadratic Bezier arc from (20, 74) via control (130, -14) to (240, 74)
    const p0 = { x: 20, y: 74 };
    const p1 = { x: 130, y: -14 };
    const p2 = { x: 240, y: 74 };

    const sunX = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
    const sunY = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;

    dom.sunInfo.innerHTML = `
        <div class="solar-arc-wrap">
            <svg class="solar-svg" viewBox="0 0 260 88" fill="none" xmlns="http://www.w3.org/2000/svg">
                <line x1="8" y1="74" x2="252" y2="74" stroke="rgba(255,255,255,0.16)" stroke-dasharray="4 4"/>
                <path d="M 20 74 Q 130 -14 240 74" stroke="rgba(255,255,255,0.18)" stroke-width="2.5" stroke-dasharray="4 4" fill="none"/>
                <path d="M 20 74 Q 130 -14 240 74" stroke="url(#solarGrad)" stroke-width="3" stroke-linecap="round" fill="none" opacity="${isDay ? 0.95 : 0.35}"/>
                ${
                    isDay
                        ? `<circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="12" fill="rgba(251,191,36,0.28)"/>
                           <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="6" fill="#FDE047" stroke="#FFFBEB" stroke-width="1.5"/>`
                        : `<circle cx="${rawProgress > 1 ? 240 : 20}" cy="74" r="5" fill="#94A3B8"/>`
                }
                <defs>
                    <linearGradient id="solarGrad" x1="20" y1="74" x2="240" y2="74" gradientUnits="userSpaceOnUse">
                        <stop stop-color="#F59E0B"/>
                        <stop offset="0.5" stop-color="#FDE047"/>
                        <stop offset="1" stop-color="#FB7185"/>
                    </linearGradient>
                </defs>
            </svg>
            <div class="solar-times">
                <div class="solar-time-item">
                    <span>🌅 Sunrise</span>
                    <strong class="mono">${sunriseStr}</strong>
                </div>
                <div class="solar-time-item" style="text-align:right;">
                    <span>🌇 Sunset</span>
                    <strong class="mono">${sunsetStr}</strong>
                </div>
            </div>
        </div>
    `;
}

// =====================================================
// AIR QUALITY INDEX & POLLUTANTS
// =====================================================

function renderAQI() {
    if (!state.aqiData) {
        dom.aqiBadge.textContent = "Unavailable";
        dom.aqiInfo.innerHTML = `<p class="card-subtitle">Air quality telemetry unavailable for this station.</p>`;
        return;
    }

    const aqi = state.aqiData.main?.aqi || 1;
    const comp = state.aqiData.components || {};

    const levels = {
        1: { label: "Good", color: "#22c55e", bg: "rgba(34,197,94,0.18)", pct: 10 },
        2: { label: "Fair", color: "#84cc16", bg: "rgba(132,204,22,0.18)", pct: 32 },
        3: { label: "Moderate", color: "#eab308", bg: "rgba(234,179,8,0.18)", pct: 54 },
        4: { label: "Poor", color: "#f97316", bg: "rgba(249,115,22,0.18)", pct: 76 },
        5: { label: "Very Poor", color: "#ef4444", bg: "rgba(239,68,68,0.2)", pct: 94 },
    };

    const meta = levels[aqi] || levels[1];
    dom.aqiBadge.textContent = meta.label;
    dom.aqiBadge.style.color = meta.color;
    dom.aqiBadge.style.background = meta.bg;

    dom.aqiInfo.innerHTML = `
        <div class="aqi-layout">
            <div class="aqi-header-stats">
                <div class="aqi-score-big mono" style="color:${meta.color}">${aqi}<span style="font-size:0.9rem;opacity:0.6;">/5</span></div>
                <span class="aqi-label-tag" style="background:${meta.bg};color:${meta.color};">${meta.label} Air</span>
            </div>
            <div class="aqi-spectrum">
                <div class="aqi-marker" style="left:${meta.pct}%"></div>
            </div>
            <div class="aqi-pollutants">
                <div class="pollutant-pill"><span>PM2.5</span><strong>${(comp.pm2_5 ?? 0).toFixed(1)}</strong></div>
                <div class="pollutant-pill"><span>PM10</span><strong>${(comp.pm10 ?? 0).toFixed(1)}</strong></div>
                <div class="pollutant-pill"><span>O₃</span><strong>${(comp.o3 ?? 0).toFixed(1)}</strong></div>
                <div class="pollutant-pill"><span>NO₂</span><strong>${(comp.no2 ?? 0).toFixed(1)}</strong></div>
                <div class="pollutant-pill"><span>SO₂</span><strong>${(comp.so2 ?? 0).toFixed(1)}</strong></div>
                <div class="pollutant-pill"><span>CO</span><strong>${Math.round(comp.co ?? 0)}</strong></div>
            </div>
        </div>
    `;
}

// =====================================================
// HOURLY TIMELINE (NEXT 24H)
// =====================================================

function renderHourlyTimeline(list, sys) {
    const nextHours = list.slice(0, 9);
    dom.hourlyForecast.innerHTML = nextHours
        .map((item, idx) => {
            const timeStr =
                idx === 0
                    ? "Next"
                    : formatLocalTimeFromOffset(item.dt, state.cityTimezone, {
                          hour: "numeric",
                          hour12: true,
                      });
            const slotIsDay = item.sys?.pod ? item.sys.pod === "d" : isDaytimeAt(item.dt, sys?.sunrise, sys?.sunset);
            const popPct = Math.round((item.pop || 0) * 100);
            const isSelected = state.selectedHourIdx === idx;

            return `
            <div class="hour-card ${idx === 0 ? "is-now" : ""} ${isSelected ? "selected" : ""}" data-hour-idx="${idx}" role="button" tabindex="0">
                <div class="hour-time">${timeStr}</div>
                <div class="hour-svg">${getWeatherSVG(item.weather[0].main, slotIsDay)}</div>
                <div class="hour-temp mono">${formatTemp(item.main.temp)}</div>
                <div class="hour-pop">${popPct > 0 ? `💧 ${popPct}%` : ""}</div>
            </div>`;
        })
        .join("");

    dom.hourlyForecast.querySelectorAll(".hour-card").forEach((card) => {
        const selectCard = () => {
            const idx = Number(card.dataset.hourIdx);
            state.selectedHourIdx = state.selectedHourIdx === idx ? null : idx;
            renderHourlyTimeline(list, sys);
            if (state.forecastData) renderTelemetryChart(state.forecastData.list);
        };
        card.addEventListener("click", selectCard);
        card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                selectCard();
            }
        });
    });
}

// =====================================================
// 5-DAY OUTLOOK + SCALED THERMAL BARS + DETAIL DRAWER
// =====================================================

function groupForecastByDay(list) {
    const groups = {};
    list.forEach((item) => {
        const key = formatLocalDateKey(item.dt, state.cityTimezone);
        if (!groups[key]) {
            groups[key] = {
                key,
                dt: item.dt,
                slots: [],
            };
        }
        groups[key].slots.push(item);
    });
    return Object.values(groups).slice(0, 5);
}

function renderForecastOutlook(list) {
    const days = groupForecastByDay(list);

    // Global min & max across all 5 days for scaled thermal bar
    const allTemps = days.flatMap((d) => d.slots.map((s) => s.main.temp));
    const globalMin = Math.min(...allTemps);
    const globalMax = Math.max(...allTemps);
    const globalSpan = Math.max(globalMax - globalMin, 1);

    dom.forecastDiv.innerHTML = days
        .map((day, idx) => {
            const minC = Math.min(...day.slots.map((s) => s.main.temp_min));
            const maxC = Math.max(...day.slots.map((s) => s.main.temp_max));
            const maxPop = Math.round(Math.max(...day.slots.map((s) => s.pop || 0)) * 100);

            // Pick midday slot for representative weather icon & condition
            const midSlot = day.slots[Math.floor(day.slots.length / 2)] || day.slots[0];
            const dateObj = new Date((day.dt + state.cityTimezone) * 1000);
            const dayName =
                idx === 0
                    ? "Today"
                    : dateObj.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
            const dateSub = dateObj.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
            });

            const leftPct = ((minC - globalMin) / globalSpan) * 100;
            const widthPct = Math.max(10, ((maxC - minC) / globalSpan) * 100);
            const selected = state.selectedDayKey === day.key;

            return `
            <div class="forecast-item">
                <div class="forecast-row ${selected ? "selected" : ""}" data-day-key="${day.key}" role="button" tabindex="0" aria-expanded="${selected}">
                    <div class="f-day-col">
                        <strong>${dayName}</strong>
                        <span>${dateSub}</span>
                    </div>
                    <div class="f-icon-col">
                        ${getWeatherSVG(midSlot.weather[0].main, true)}
                    </div>
                    <div class="f-pop-col">
                        ${maxPop > 5 ? `💧 ${maxPop}%` : `<span style="opacity:0.45;">—</span>`}
                    </div>
                    <div class="f-bar-wrap">
                        <span class="f-temp-min">${formatTemp(minC)}</span>
                        <div class="thermal-track">
                            <div class="thermal-fill" style="left:${leftPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%;"></div>
                        </div>
                        <span class="f-temp-max">${formatTemp(maxC)}</span>
                    </div>
                    <div class="f-cond-col">${midSlot.weather[0].description}</div>
                    <div class="f-chevron">›</div>
                </div>
                ${selected ? buildDayDetailHTML(day) : ""}
            </div>`;
        })
        .join("");

    // Bind row click & keyboard events
    dom.forecastDiv.querySelectorAll(".forecast-row").forEach((row) => {
        const toggleDay = () => {
            const key = row.dataset.dayKey;
            state.selectedDayKey = state.selectedDayKey === key ? null : key;
            renderForecastOutlook(list);
        };
        row.addEventListener("click", toggleDay);
        row.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleDay();
            }
        });
    });
}

function buildDayDetailHTML(day) {
    const headerDate = new Date((day.dt + state.cityTimezone) * 1000).toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
    });

    return `
        <div class="day-detail-drawer">
            <div class="drawer-title">Detailed 3-Hour Breakdown • ${headerDate}</div>
            <div class="drawer-grid">
                ${day.slots
                    .map((slot) => {
                        const tStr = formatLocalTimeFromOffset(slot.dt, state.cityTimezone, {
                            hour: "numeric",
                            hour12: true,
                        });
                        const isSlotDay = slot.sys?.pod !== "n";
                        const pop = Math.round((slot.pop || 0) * 100);
                        return `
                        <div class="drawer-slot">
                            <div class="slot-time mono">${tStr}</div>
                            <div style="width:30px;height:30px;margin:0 auto;">${getWeatherSVG(slot.weather[0].main, isSlotDay)}</div>
                            <div class="slot-temp mono">${formatTemp(slot.main.temp)}</div>
                            <div class="slot-meta">${pop}% rain • ${formatWindSpeed(slot.wind.speed)}</div>
                        </div>`;
                    })
                    .join("")}
            </div>
        </div>
    `;
}

// =====================================================
// INTERACTIVE MULTI-MODE TELEMETRY CHART
// =====================================================

function renderTelemetryChart(list) {
    const slice = list.slice(0, 8);
    const labels = slice.map((item) =>
        formatLocalTimeFromOffset(item.dt, state.cityTimezone, {
            hour: "numeric",
            hour12: true,
        })
    );

    if (weatherChart) {
        weatherChart.destroy();
    }

    const ctx = dom.chartCanvas.getContext("2d");
    let datasets = [];
    let ySuffix = "";
    let ySuggestedMin = undefined;
    let ySuggestedMax = undefined;

    if (state.chartMode === "temp") {
        dom.chartSubtitle.textContent = `Temperature & feels-like (${state.unit === "imperial" ? "°F" : "°C"})`;
        ySuffix = "°";

        const grad = ctx.createLinearGradient(0, 0, 0, 220);
        grad.addColorStop(0, "rgba(96, 165, 250, 0.45)");
        grad.addColorStop(1, "rgba(96, 165, 250, 0.0)");

        datasets = [
            {
                label: "Temperature",
                data: slice.map((item) => convertTempNumber(item.main.temp)),
                borderColor: "#60A5FA",
                backgroundColor: grad,
                fill: true,
                tension: 0.42,
                borderWidth: 3,
                pointRadius: (ctxItem) => (ctxItem.dataIndex === state.selectedHourIdx ? 8 : 4),
                pointHoverRadius: 8,
                pointBackgroundColor: (ctxItem) => (ctxItem.dataIndex === state.selectedHourIdx ? "#FDE047" : "#fff"),
                pointBorderColor: "#60A5FA",
                pointBorderWidth: 2,
            },
            {
                label: "Feels Like",
                data: slice.map((item) => convertTempNumber(item.main.feels_like)),
                borderColor: "rgba(251, 191, 36, 0.85)",
                borderDash: [5, 5],
                fill: false,
                tension: 0.42,
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 5,
            },
        ];
    } else if (state.chartMode === "precip") {
        dom.chartSubtitle.textContent = "Precipitation probability (%)";
        ySuffix = "%";
        ySuggestedMin = 0;
        ySuggestedMax = 100;

        const grad = ctx.createLinearGradient(0, 0, 0, 220);
        grad.addColorStop(0, "rgba(56, 189, 248, 0.55)");
        grad.addColorStop(1, "rgba(56, 189, 248, 0.05)");

        datasets = [
            {
                label: "Rain Chance",
                data: slice.map((item) => Math.round((item.pop || 0) * 100)),
                borderColor: "#38BDF8",
                backgroundColor: grad,
                fill: true,
                tension: 0.35,
                borderWidth: 3,
                pointRadius: 4,
                pointHoverRadius: 7,
                pointBackgroundColor: "#fff",
                pointBorderColor: "#38BDF8",
                pointBorderWidth: 2,
            },
        ];
    } else {
        const windUnit = state.unit === "imperial" ? "mph" : "km/h";
        dom.chartSubtitle.textContent = `Wind velocity (${windUnit})`;
        ySuffix = ` ${windUnit}`;
        ySuggestedMin = 0;

        const grad = ctx.createLinearGradient(0, 0, 0, 220);
        grad.addColorStop(0, "rgba(167, 139, 250, 0.48)");
        grad.addColorStop(1, "rgba(167, 139, 250, 0.0)");

        datasets = [
            {
                label: "Wind Speed",
                data: slice.map((item) => convertWindNumber(item.wind.speed)),
                borderColor: "#A78BFA",
                backgroundColor: grad,
                fill: true,
                tension: 0.4,
                borderWidth: 3,
                pointRadius: 4,
                pointHoverRadius: 7,
                pointBackgroundColor: "#fff",
                pointBorderColor: "#A78BFA",
                pointBorderWidth: 2,
            },
        ];
    }

    weatherChart = new Chart(dom.chartCanvas, {
        type: "line",
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: {
                    display: state.chartMode === "temp",
                    labels: {
                        color: "rgba(241, 245, 249, 0.8)",
                        boxWidth: 12,
                        usePointStyle: true,
                        font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
                    },
                },
                tooltip: {
                    backgroundColor: "rgba(15, 23, 42, 0.92)",
                    titleColor: "#f8fafc",
                    bodyColor: "#e2e8f0",
                    borderColor: "rgba(255,255,255,0.16)",
                    borderWidth: 1,
                    padding: 12,
                    cornerRadius: 12,
                    callbacks: {
                        label: (ctxItem) => `${ctxItem.dataset.label}: ${ctxItem.parsed.y}${ySuffix}`,
                    },
                },
            },
            scales: {
                x: {
                    ticks: {
                        color: "rgba(226, 232, 240, 0.72)",
                        font: { family: "'JetBrains Mono', monospace", size: 11 },
                    },
                    grid: { display: false },
                    border: { display: false },
                },
                y: {
                    suggestedMin: ySuggestedMin,
                    suggestedMax: ySuggestedMax,
                    ticks: {
                        color: "rgba(226, 232, 240, 0.72)",
                        font: { family: "'JetBrains Mono', monospace", size: 11 },
                        callback: (val) => `${val}${state.chartMode === "wind" ? "" : ySuffix}`,
                    },
                    grid: { color: "rgba(255, 255, 255, 0.07)" },
                    border: { display: false },
                },
            },
        },
    });
}

// =====================================================
// LIVE ATMOSPHERIC RADAR & WEATHER MAP (LEAFLET)
// =====================================================

const MAP_LAYER_META = {
    precipitation_new: {
        subtitle: "Precipitation & storm radar overlay",
        title: "Rain Intensity",
        barClass: "legend-rain",
        labels: ["Light", "Heavy"],
    },
    clouds_new: {
        subtitle: "Satellite cloud cover overlay",
        title: "Cloud Density",
        barClass: "legend-clouds",
        labels: ["Clear", "Dense"],
    },
    temp_new: {
        subtitle: "Surface air temperature overlay",
        title: "Temperature",
        barClass: "legend-temp",
        labels: ["Cold", "Hot"],
    },
    wind_new: {
        subtitle: "Global surface wind velocity overlay",
        title: "Wind Speed",
        barClass: "legend-wind",
        labels: ["Calm", "Gale"],
    },
};

function updateMapLegendUI() {
    const meta = MAP_LAYER_META[state.mapLayer] || MAP_LAYER_META.precipitation_new;
    dom.mapSubtitle.textContent = meta.subtitle;
    dom.mapLegend.innerHTML = `
        <span class="legend-title">${meta.title}</span>
        <div class="legend-bar ${meta.barClass}"></div>
        <div class="legend-labels"><span>${meta.labels[0]}</span><span>${meta.labels[1]}</span></div>
    `;
}

function renderWeatherMap(current) {
    if (typeof L === "undefined") return;

    const { lat, lon } = current.coord;
    updateMapLegendUI();

    if (!leafletMap) {
        leafletMap = L.map("weatherMap", {
            center: [lat, lon],
            zoom: 6,
            zoomControl: true,
            attributionControl: false,
        });

        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 18,
            className: "dark-basemap-tiles",
        }).addTo(leafletMap);
    } else {
        leafletMap.setView([lat, lon], 6, { animate: true });
    }

    if (leafletWeatherLayer) {
        leafletMap.removeLayer(leafletWeatherLayer);
    }

    leafletWeatherLayer = L.tileLayer(
        `https://tile.openweathermap.org/map/${state.mapLayer}/{z}/{x}/{y}.png?appid=${API_KEY}`,
        { opacity: 0.72, maxZoom: 18 }
    ).addTo(leafletMap);

    if (leafletMarker) {
        leafletMap.removeLayer(leafletMarker);
    }

    const beaconIcon = L.divIcon({
        className: "",
        html: `<div class="map-city-beacon"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
    });

    leafletMarker = L.marker([lat, lon], { icon: beaconIcon })
        .addTo(leafletMap)
        .bindPopup(
            `<strong>${current.name}</strong><br>${formatTemp(current.main.temp, true)} • ${current.weather[0].description}`
        );
}

// =====================================================
// GEOCODING
// =====================================================

function handleGeolocation() {
    if (!navigator.geolocation) {
        showToast("Geolocation is not supported by your browser.", "error");
        return;
    }

    setLoading(true);
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            fetchWeatherByCoords(pos.coords.latitude, pos.coords.longitude);
        },
        (err) => {
            setLoading(false);
            showToast(err.message || "Location permission denied.", "error");
        },
        { timeout: 10000 }
    );
}

// =====================================================
// EVENT WIRING & INITIALIZATION
// =====================================================

function bindEvents() {
    dom.searchBtn.addEventListener("click", () => {
        hideSuggestions();
        fetchWeatherByCity(dom.cityInput.value);
    });

    dom.clearSearchBtn.addEventListener("click", () => {
        dom.cityInput.value = "";
        dom.clearSearchBtn.classList.add("hidden");
        hideSuggestions();
        dom.cityInput.focus();
    });

    dom.cityInput.addEventListener("input", handleSearchInput);

    dom.cityInput.addEventListener("keydown", (e) => {
        if (!dom.suggestionsList.classList.contains("hidden") && state.suggestions.length > 0) {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                state.activeSuggestionIdx = (state.activeSuggestionIdx + 1) % state.suggestions.length;
                renderSuggestions();
                return;
            }
            if (e.key === "ArrowUp") {
                e.preventDefault();
                state.activeSuggestionIdx =
                    (state.activeSuggestionIdx - 1 + state.suggestions.length) % state.suggestions.length;
                renderSuggestions();
                return;
            }
            if (e.key === "Escape") {
                hideSuggestions();
                return;
            }
            if (e.key === "Enter" && state.activeSuggestionIdx >= 0) {
                e.preventDefault();
                selectSuggestion(state.activeSuggestionIdx);
                return;
            }
        }

        if (e.key === "Enter") {
            hideSuggestions();
            fetchWeatherByCity(dom.cityInput.value);
        }
    });

    dom.suggestionsList.addEventListener("click", (e) => {
        const li = e.target.closest(".suggestion-item");
        if (!li) return;
        selectSuggestion(Number(li.dataset.index));
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".search-wrapper")) {
            hideSuggestions();
        }
    });

    dom.locationBtn.addEventListener("click", handleGeolocation);

    dom.favToggleBtn.addEventListener("click", toggleFavoriteCurrentCity);

    dom.refreshBtn.addEventListener("click", () => {
        if (!state.currentData) return;
        showToast("Refreshing live weather...");
        fetchWeatherByCoords(state.currentData.coord.lat, state.currentData.coord.lon);
    });

    dom.shareBtn.addEventListener("click", async () => {
        if (!state.currentData) return;
        const c = state.currentData;
        const text = `⛅ ${c.name}${c.sys?.country ? `, ${c.sys.country}` : ""}: ${formatTemp(c.main.temp, true)} (${c.weather[0].description}) • Feels like ${formatTemp(c.main.feels_like, true)} • Humidity ${c.main.humidity}% • Wind ${formatWindSpeed(c.wind.speed)}`;
        try {
            if (navigator.share) {
                await navigator.share({ title: `SkyCast — ${c.name}`, text });
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(text);
                showToast("Weather snapshot copied to clipboard!", "success");
            }
        } catch {
            // User cancelled share or clipboard blocked
        }
    });

    // Global '/' shortcut to focus city search
    document.addEventListener("keydown", (e) => {
        if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
            e.preventDefault();
            dom.cityInput.focus();
            dom.cityInput.select();
        }
    });

    // Map layer switcher & re-center
    document.querySelectorAll(".map-layer-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".map-layer-tab").forEach((t) => t.classList.remove("active"));
            tab.classList.add("active");
            state.mapLayer = tab.dataset.layer;
            if (state.currentData) renderWeatherMap(state.currentData);
        });
    });

    dom.recenterMapBtn.addEventListener("click", () => {
        if (leafletMap && state.currentData) {
            leafletMap.setView([state.currentData.coord.lat, state.currentData.coord.lon], 6, { animate: true });
        }
    });

    // Unit Toggle
    const setUnit = (unit) => {
        if (state.unit === unit) return;
        state.unit = unit;
        localStorage.setItem("skycast_unit", unit);
        dom.unitC.classList.toggle("active", unit === "metric");
        dom.unitF.classList.toggle("active", unit === "imperial");
        renderAll();
    };
    dom.unitC.addEventListener("click", () => setUnit("metric"));
    dom.unitF.addEventListener("click", () => setUnit("imperial"));

    // Atmosphere Mode Toggle
    dom.themeBtn.addEventListener("click", () => {
        state.themeMode = state.themeMode === "auto" ? "night" : "auto";
        localStorage.setItem("skycast_theme", state.themeMode);
        showToast(state.themeMode === "night" ? "Deep Night mode enabled" : "Auto Atmosphere mode enabled");
        if (state.currentData) {
            const isDay = isDaytimeAt(
                state.currentData.dt,
                state.currentData.sys?.sunrise,
                state.currentData.sys?.sunset
            );
            applyAtmosphere(state.currentData.weather[0].main, isDay, {
                description: state.currentData.weather[0].description,
                tempC: state.currentData.main.temp,
                lat: state.currentData.coord.lat,
            });
        } else {
            applyAtmosphere("Clear", true);
        }
    });

    // Ambient Weather Soundscape Toggle & Volume
    dom.soundBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        WeatherAudio.toggle();
    });

    dom.volumeSlider.addEventListener("input", (e) => {
        const pct = Number(e.target.value);
        dom.volumeValue.textContent = `${pct}%`;
        WeatherAudio.setVolume(pct / 100);
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".sound-control-wrap")) {
            dom.volumePopover.classList.add("hidden");
        }
    });

    // Chart Tabs
    document.querySelectorAll(".chart-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".chart-tab").forEach((t) => {
                t.classList.remove("active");
                t.setAttribute("aria-selected", "false");
            });
            tab.classList.add("active");
            tab.setAttribute("aria-selected", "true");
            state.chartMode = tab.dataset.mode;
            if (state.forecastData) {
                renderTelemetryChart(state.forecastData.list);
            }
        });
    });

    // Hourly horizontal scroll buttons
    dom.hourlyPrev.addEventListener("click", () => {
        dom.hourlyForecast.scrollBy({ left: -260, behavior: "smooth" });
    });
    dom.hourlyNext.addEventListener("click", () => {
        dom.hourlyForecast.scrollBy({ left: 260, behavior: "smooth" });
    });
}

function initializeApp() {
    // Sync unit toggle UI on boot
    dom.unitC.classList.toggle("active", state.unit === "metric");
    dom.unitF.classList.toggle("active", state.unit === "imperial");

    // Normalize legacy string entries in localStorage if upgrading from v1.0
    state.recentSearches = state.recentSearches
        .map((item) => (typeof item === "string" ? { label: item } : item))
        .filter((item) => item && item.label);

    WeatherFX.start();
    WeatherAudio.initUI();
    bindEvents();
    renderPlacesBars();

    const lastCity = localStorage.getItem("skycast_lastCity") || localStorage.getItem("lastCity") || "New York";
    dom.cityInput.value = lastCity;
    dom.clearSearchBtn.classList.remove("hidden");
    fetchWeatherByCity(lastCity);
}

window.addEventListener("DOMContentLoaded", initializeApp);
