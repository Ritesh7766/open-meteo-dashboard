'use strict';

const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-US');
const palette = ['#52677f', '#8b70b1', '#26918c', '#b59552'];
const TEMP_MIN = -30;
const TEMP_MAX = 45;
const temperatureColorscale = [
    [0, '#174e91'],
    [20 / 75, '#5797ca'],
    [30 / 75, '#b9dcec'],
    [45 / 75, '#f3f4e9'],
    [60 / 75, '#f4a36b'],
    [1, '#b52132']
];
const tempColorbar = { title: '°C', tickvals: [-30, -15, 0, 15, 30, 45] };

// Traditional heatmap palettes; the city's own range remains adaptive.
const hourlyPalettes = {
    jet: {colorscale: 'Jet', reversescale: false},
    hot: {colorscale: 'Hot', reversescale: false},
    traffic: {colorscale: 'RdYlGn', reversescale: true}
};
const calendarStops = {
    jet: ['#000080', '#0000ff', '#0080ff', '#00ffff', '#80ff80', '#ffff00', '#ff8000', '#ff0000', '#800000'],
    hot: ['#000000', '#a00000', '#ff5000', '#ffc000', '#ffff80', '#ffffff'],
    traffic: ['#006837', '#66bd63', '#ffffbf', '#f46d43', '#a50026']
};
function paletteColor(name, t) {
    const stops = calendarStops[name] ?? calendarStops.jet;
    const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
    const i = Math.min(Math.floor(x), stops.length - 2);
    const rgb = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));
    const a = rgb(stops[i]), b = rgb(stops[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (x - i))).join(',')})`;
}

// Keep the daily scale at least 15 °C wide. A 1–3 °C variation
// should not consume the entire colour spectrum. The exact data range is
// displayed separately from the colour scale.
function dailyTemperatureBounds(values) {
    if (!values.length) return null;
    const min = Math.min(...values), max = Math.max(...values);
    const midpoint = (min + max) / 2;
    return { min, max,
        lower: Math.floor(Math.min(min, midpoint - 7.5)),
        upper: Math.ceil(Math.max(max, midpoint + 7.5)) };
}

function calendarDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function calendarModel(daily, history = []) {
    const forecast = new Map();
    for (const row of daily) {
        const day = calendarDate(row[0]);
        if (day) forecast.set(day, {day, low: num(row[1]), mean: num(row[2]), high: num(row[3])});
    }
    const dates = [...forecast.keys()].sort();
    const past = new Map();
    for (const row of history) {
        const day = calendarDate(row[0]), mean = num(row[1]);
        // Never count forecast dates as historical dates, including local/UTC overlap.
        if (day && mean !== null && (!dates.length || day < dates[0])) {
            past.set(day, {day, mean, low: null, high: null});
        }
    }
    const forecastRows = dates.map(day => forecast.get(day));
    const historyRows = [...past.values()].sort((a,b) => a.day.localeCompare(b.day));
    return {
        forecastRows, historyRows,
        forecastBounds: dailyTemperatureBounds(forecastRows.map(r => r.mean).filter(v => v !== null)),
        historyBounds: dailyTemperatureBounds(historyRows.map(r => r.mean))
    };
}

const calendarDayLabel = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC'
});
const forecastDateLabel = day => calendarDayLabel.format(new Date(day + 'T00:00:00Z'));
const temperatureLabel = value => value === null ? '—' : value.toFixed(1) + '°';

function calendarElement(tag, className = '', text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function calendarColour(name, value, bounds) {
    return value === null || !bounds ? '#e7eaf0' :
        paletteColor(name, (value - bounds.lower) / (bounds.upper - bounds.lower));
}

function forecastCard(row, bounds, name, historical = false) {
    const node = calendarElement('div', 'forecast-day');
    const key = calendarElement('span', 'forecast-date', forecastDateLabel(row.day));
    const mean = calendarElement('strong', 'forecast-mean',
        row.mean === null ? '—' : temperatureLabel(row.mean) + 'C');
    const range = calendarElement('span', 'forecast-range',
        historical ? 'Daily mean' : `Low ${temperatureLabel(row.low)} · High ${temperatureLabel(row.high)}`);
    const colour = calendarElement('div', 'forecast-swatch');
    colour.style.background = calendarColour(name, row.mean, bounds);
    node.title = `${row.day} · ${row.mean === null ? 'Mean unavailable' : 'Mean ' + row.mean.toFixed(1) + ' °C'}`;
    node.setAttribute('aria-label', node.title);
    node.append(key, mean, range, colour);
    return node;
}

function renderCalendarLegend(id, name, bounds) {
    const root = $(id);
    if (!bounds) {
        root.replaceChildren();
        return;
    }
    const bar = calendarElement('div', 'bar');
    bar.style.background = `linear-gradient(90deg, ${(calendarStops[name] ?? calendarStops.jet).join(',')})`;
    root.replaceChildren(calendarElement('span', 'scale-label', 'Mean colour scale'),
        calendarElement('span', '', bounds.lower + ' °C'), bar,
        calendarElement('span', '', bounds.upper + ' °C'));
}

function historyMonth(month, rows, name, bounds) {
    const first = new Date(month + '-01T00:00:00Z');
    const year = first.getUTCFullYear(), monthIndex = first.getUTCMonth();
    const values = new Map(rows.map(row => [row.day, row.mean]));
    const box = calendarElement('div', 'month');
    box.append(calendarElement('h3', '', first.toLocaleString('en-GB', {
        month: 'short', year: 'numeric', timeZone: 'UTC'
    })));
    const grid = calendarElement('div', 'days');
    grid.append(...[...'MTWTFSS'].map(d => calendarElement('b', '', d)));
    const offset = (first.getUTCDay() + 6) % 7;
    for (let i = 0; i < offset; i++) grid.append(calendarElement('span'));
    const length = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    for (let d = 1; d <= length; d++) {
        const day = new Date(Date.UTC(year, monthIndex, d)).toISOString().slice(0, 10);
        const value = values.get(day);
        const cell = calendarElement('div', 'history-cell');
        cell.title = `${day}: ${value === undefined ? 'no data' : value.toFixed(1) + ' °C'}`;
        cell.setAttribute('aria-label', cell.title);
        if (value !== undefined) cell.style.background = calendarColour(name, value, bounds);
        grid.append(cell);
    }
    box.append(grid);
    return box;
}

function renderCalendar(daily, history = []) {
    const model = calendarModel(daily, history);
    const {forecastRows, historyRows, forecastBounds, historyBounds} = model;
    const name = $('heatmap-palette').value;
    const root = $('calendar');
    if (forecastRows.length) {
        root.replaceChildren(...forecastRows.map(row => forecastCard(row, forecastBounds, name)));
        const available = forecastRows.filter(row => row.mean !== null).length;
        $('calendar-summary').textContent = forecastBounds
            ? `${available} available ${available === 1 ? 'day' : 'days'} · Mean range ${forecastBounds.min.toFixed(1)}–${forecastBounds.max.toFixed(1)} °C`
            : 'Daily means unavailable';
    } else {
        root.textContent = 'No daily forecast data available';
        $('calendar-summary').textContent = '';
    }
    renderCalendarLegend('calendar-scale', name, forecastBounds);

    const details = $('history-details');
    details.hidden = !historyRows.length;
    if (!historyRows.length) {
        details.open = false;
        $('history-calendar').replaceChildren();
        $('history-scale').replaceChildren();
        $('history-summary').textContent = 'Past daily forecasts';
        return;
    }

    $('history-summary').textContent =
        `Past daily forecasts · ${historyRows.length} available ${historyRows.length === 1 ? 'day' : 'days'}`;
    const historyRoot = $('history-calendar');
    if (historyRows.length <= 14) {
        // Sparse history uses the same compact date cards, not empty month grids.
        historyRoot.className = 'forecast-days';
        historyRoot.replaceChildren(...historyRows.map(row => forecastCard(row, historyBounds, name, true)));
    } else {
        historyRoot.className = 'history-months';
        const months = new Map();
        for (const row of historyRows) {
            const month = row.day.slice(0, 7);
            if (!months.has(month)) months.set(month, []);
            months.get(month).push(row);
        }
        historyRoot.replaceChildren(...[...months].map(([month, rows]) =>
            historyMonth(month, rows, name, historyBounds)));
    }
    renderCalendarLegend('history-scale', name, historyBounds);
}

const localDayLabel = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC'
});

const num = value => {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
};
const cityLabel = city => [city.name, city.country].filter(Boolean).join(', ');
const formatCount = value => number.format(value);
const ratio = (validated, ingested) => ingested ? 100 * validated / ingested : null;

// Plotly loads in parallel with the manifest. Do not wait for the CDN
// before discovering which forecast asset the browser actually needs.
const plotlyReady = new Promise((resolve, reject) => {
    if (window.Plotly) return resolve(window.Plotly);
    const script = document.querySelector('script[src*="cdn.plot.ly"]');
    if (!script) return reject(new Error('Plotly script not found.'));
    script.addEventListener('load', () => window.Plotly
        ? resolve(window.Plotly) : reject(new Error('Plotly unavailable.')));
    script.addEventListener('error', () => reject(new Error('Could not load Plotly.')));
    // An async script may have failed before this deferred script executed.
    // Never leave the page indefinitely in a loading state.
    setTimeout(() => {
        if (window.Plotly) resolve(window.Plotly);
        else reject(new Error('Plotly did not load. Check your network and reload.'));
    }, 20000);
});
// A rejected CDN promise is handled when a chart requests it.
plotlyReady.catch(() => {});

async function fetchJSON(path, cache) {
    const response = await fetch(path, { cache });
    if (!response.ok) {
        throw new Error(`Unable to load snapshot asset (${response.status}). Reload for the latest snapshot.`);
    }
    return response.json();
}

// Bounded LRU of promises: deduplicate concurrent downloads and release old
// parsed data from browser memory. Content-hashed assets can use HTTP cache.
function assetCache(limit) {
    const entries = new Map();
    return {
        has: path => entries.has(path),
        get(path) {
            if (entries.has(path)) {
                const value = entries.get(path);
                entries.delete(path);
                entries.set(path, value);
                return value;
            }

            const value = fetchJSON(`data/${path}`, 'force-cache');
            entries.set(path, value);
            value.catch(() => {
                if (entries.get(path) === value) entries.delete(path);
            });
            while (entries.size > limit) entries.delete(entries.keys().next().value);
            return value;
        }
    };
}

const layout = {
    paper_bgcolor: '#fff',
    plot_bgcolor: '#fff',
    font: { family: 'Inter, system-ui, sans-serif', color: '#40516b' },
    margin: { l: 55, r: 20, t: 15, b: 50 },
    colorway: palette,
    legend: { orientation: 'h' },
    xaxis: { gridcolor: '#edf1f7' },
    yaxis: { gridcolor: '#edf1f7' }
};

function plot(id, traces, extra = {}) {
    const element = $(id);
    if (element.classList.contains('chart-message')) element.replaceChildren();
    element.classList.remove('chart-message');
    return window.Plotly.react(element, traces, {
        ...layout,
        ...extra,
        margin: { ...layout.margin, ...extra.margin },
        xaxis: { ...layout.xaxis, ...extra.xaxis },
        yaxis: { ...layout.yaxis, ...extra.yaxis }
    }, { responsive: true, displaylogo: false });
}

function line(x, y, name, color, extra = {}) {
    return {
        x, y, name,
        type: 'scatter',
        mode: 'lines+markers',
        connectgaps: false,
        line: { color, width: 2 },
        marker: { size: 7, color },
        ...extra
    };
}

function hourlyHeatmap(hourly, palette = 'jet') {
    const colour = Object.hasOwn(hourlyPalettes, palette) ? hourlyPalettes[palette] : hourlyPalettes.jet;
    const days = [...new Set(hourly.map(row => row[0]))].sort();
    const hours = Array.from({length: 24}, (_, i) => String(i).padStart(2, '0') + ':00');
    const cells = new Map(hourly.map(row => [
        `${row[0]}/${Number(row[1])}`, num(row[2])
    ]));
    const z = days.map(day => hours.map((_, hour) =>
        cells.get(`${day}/${hour}`) ?? null));
    const values = z.flat().filter(value => value !== null);
    if (!values.length) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    let zmin = Math.floor(min);
    let zmax = Math.ceil(max);
    // Prevent a constant/nearly constant forecast from exaggerating differences.
    if (zmax - zmin < 2) {
        const midpoint = (zmin + zmax) / 2;
        zmin = midpoint - 1;
        zmax = midpoint + 1;
    }
    const common = {
        type: 'heatmap', x: hours, y: days, xgap: 2, ygap: 3,
        zsmooth: false, hoverongaps: false
    };
    return {
        min, max, zmin, zmax, days, hours, traces: [
            {
                ...common, z, ...colour, zmin, zmax,
                colorbar: {
                    orientation: 'h', title: {text: '°C', side: 'right'},
                    x: .5, xanchor: 'center', y: -.18, yanchor: 'top',
                    len: .82, thickness: 11, outlinewidth: 0, ypad: 2,
                    nticks: 5, tickfont: {size: 11}
                },
                hovertemplate: '%{y} · %{x}<br><b>%{z:.1f} °C</b><extra></extra>'
            },
            {
                ...common,
                // A separate, neutral layer masks missing hours without
                // misrepresenting them as the coldest temperature.
                z: z.map(row => row.map(value => value === null ? 0 : null)),
                zmin: 0, zmax: 1,
                colorscale: [[0, '#e7eaf0'], [1, '#e7eaf0']],
                showscale: false,
                hovertemplate: '%{y} · %{x}<br>No forecast available<extra></extra>'
            }
        ]
    };
}

function renderHourlyHeatmap(hourly) {
    const model = hourlyHeatmap(hourly, $('heatmap-palette').value);
    if (!model) {
        $('heatmap-summary').textContent = '';
        return message('heatmap', 'No hourly temperature values available');
    }
    const {days, hours, traces, min, max} = model;
    $('heatmap-summary').textContent =
        `Forecast range: ${min.toFixed(1)}–${max.toFixed(1)} °C · colours scaled to this city`;
    return plot('heatmap', traces, {
        showlegend: false, hovermode: 'closest',
        hoverlabel: {bgcolor: '#24334a', font: {color: '#fff', size: 13}},
        margin: {l: 65, r: 8, t: 6, b: 78},
        xaxis: {
            type: 'category', categoryorder: 'array', categoryarray: hours,
            tickmode: 'array', tickvals: hours.filter((_, hour) => hour % 3 === 0),
            tickfont: {size: 11}, showgrid: false, zeroline: false,
            ticks: '', fixedrange: true
        },
        yaxis: {
            type: 'category', categoryorder: 'array', categoryarray: days,
            autorange: 'reversed', tickmode: 'array', tickvals: days,
            ticktext: days.map(day => localDayLabel.format(new Date(day + 'T00:00:00Z'))),
            tickfont: {size: 12}, showgrid: false, zeroline: false,
            ticks: '', fixedrange: true, automargin: true
        }
    });
}

function message(id, text = 'No data available yet') {
    const element = $(id);
    if (window.Plotly && element.classList.contains('js-plotly-plot')) {
        window.Plotly.purge(element);
    }
    element.classList.add('chart-message');
    element.textContent = text;
}

function kpi(label, value) {
    const el = document.createElement('div');
    el.className = 'kpi';
    const a = document.createElement('span');
    a.textContent = label;
    const b = document.createElement('strong');
    b.textContent = value;
    el.append(a, b);
    return el;
}

// Defer off-screen data processing and Plotly chart creation. The fallback
// preserves functionality in browsers without IntersectionObserver.
function whenVisible(element, task) {
    const run = () => Promise.resolve().then(task).catch(console.error);
    if (!('IntersectionObserver' in window)) {
        run();
        return;
    }
    const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
            observer.disconnect();
            run();
        }
    }, { rootMargin: '180px' });
    observer.observe(element);
}

async function main() {
    // The manifest is the only URL that can change content between releases.
    // Revalidate it instead of accidentally reusing an obsolete snapshot.
    const manifest = await fetchJSON('data/manifest.json', 'no-cache');
    if (manifest.version !== 2) throw new Error('Unsupported snapshot version. Reload after a refresh.');
    const { hours, cities, weather, map_chunks: mapChunks, chunk_hours: chunkHours } = manifest;

    $('status').textContent =
        `Exported ${new Date(manifest.exported_at).toLocaleString()} · Forecast timestamps in UTC unless noted`;

    const countries = new Set(cities.map(city => city.country)).size;
    const mapCache = assetCache(3);
    const cityCache = assetCache(8);
    const summaryCache = assetCache(1);
    const summary = () => summaryCache.get(manifest.summary);
    const slider = $('timeline');
    const citySelect = $('city');

    slider.max = Math.max(0, hours.length - 1);
    const nextHour = hours.findIndex(hour => Date.parse(hour) > Date.now());
    slider.value = nextHour < 0 ? Math.max(0, hours.length - 1) : Math.max(0, nextHour - 1);
    slider.disabled = !hours.length;
    $('play').disabled = !hours.length;

    // Build options in a fragment, rather than mutating the live DOM for
    // every city.
    const options = document.createDocumentFragment();
    cities.forEach((city, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = cityLabel(city);
        options.append(option);
    });
    citySelect.replaceChildren(options);
    citySelect.disabled = !cities.length;
    $('heatmap-palette').disabled = !cities.length;

    function renderKPIs(rows = null) {
        const temps = rows ? rows.map(row => num(row[1])).filter(t => t !== null) : [];
        const average = temps.length
            ? (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) + ' °C'
            : '—';
        $('kpis').replaceChildren(
            kpi('Cities covered', formatCount(cities.length)),
            kpi('Countries', formatCount(countries)),
            kpi('Cities this hour', rows ? formatCount(rows.length) : '—'),
            kpi('Mean temperature', average),
            kpi('Cities with hazards', rows ? formatCount(rows.filter(row => row[6] === 1).length) : '—')
        );
    }
    renderKPIs();

    let mapRequest = 0;
    let cityRequest = 0;
    let mapRenderQueue = Promise.resolve();
    let cityRenderQueue = Promise.resolve();
    let playing = false;
    let playTimer = null;
    let sliderTimer = null;
    const nextAsset = index => mapChunks[Math.floor(index / chunkHours)];

    function prefetchNextChunk(index) {
        if (!playing || !hours.length) return;
        // Preload just before crossing the next chunk boundary, not the
        // entire week. This keeps the animation smooth on slower networks.
        if (index % chunkHours < chunkHours - 2 && index < hours.length - 2) return;
        const nextIndex = (index + 2) % hours.length;
        const next = nextAsset(nextIndex);
        if (next && !mapCache.has(next.file)) mapCache.get(next.file).catch(() => {});
    }

    async function renderHour(index) {
        const request = ++mapRequest;
        const hour = hours[index];
        $('hour').textContent = hour ? hour.replace('T', ' ').replace('Z', '') : 'N/A';
        if (!hour) return message('map');

        const chunk = nextAsset(index);
        $('map-status').textContent = mapCache.has(chunk.file) ? '' : 'Loading forecast hour…';

        try {
            const [data] = await Promise.all([mapCache.get(chunk.file), plotlyReady]);
            mapRenderQueue = mapRenderQueue.catch(() => {}).then(async () => {
                if (request !== mapRequest) return;
                const rows = data.frames[index - data.start] || [];
                renderKPIs(rows);
                if (!rows.length) {
                    message('map');
                } else {
                    const locations = rows.map(row => cities[row[0]]);
                    await plot('map', [{
                        type: 'scattergeo',
                        mode: 'markers',
                        lat: locations.map(city => num(city.lat)),
                        lon: locations.map(city => num(city.lon)),
                        text: locations.map(cityLabel),
                        customdata: rows.map(row => [
                            row[1], row[2], row[3], row[4], weather[row[5]] ?? 'Unknown'
                        ]),
                        hovertemplate:
                            '%{text}<br>Temperature: %{customdata[0]} °C<br>' +
                            'Feels like: %{customdata[1]} °C<br>Rain: %{customdata[2]} mm<br>' +
                            'Wind: %{customdata[3]} m/s<br>%{customdata[4]}<extra></extra>',
                        marker: {
                            size: 9, opacity: 0.85,
                            color: rows.map(row => num(row[1])),
                            ...(hourlyPalettes[$('heatmap-palette').value] ?? hourlyPalettes.jet),
                            cmin: TEMP_MIN, cmax: TEMP_MAX,
                            showscale: true,
                            colorbar: tempColorbar,
                            line: { width: 0.4, color: '#64748b' }
                        }
                    }], {
                        margin: { l: 0, r: 0, t: 0, b: 0 },
                        geo: {
                            projection: { type: 'natural earth' },
                            showland: true, landcolor: '#edf1f5',
                            showocean: true, oceancolor: '#fafcff',
                            showcountries: true, countrycolor: '#cbd5e1',
                            showframe: false, bgcolor: '#fff'
                        },
                        uirevision: 'world'
                    });
                }
            });
            await mapRenderQueue;
            if (request === mapRequest) {
                $('map-status').textContent = '';
                prefetchNextChunk(index);
            }
        } catch (error) {
            if (request === mapRequest) {
                $('map-status').textContent = error.message;
                stopPlaying();
                message('map', 'Forecast could not be loaded.');
                renderKPIs();
            }
        }
    }

    function stopPlaying() {
        playing = false;
        clearTimeout(playTimer);
        $('play').textContent = 'Play ▶';
    }

    async function tick() {
        if (!playing) return;
        slider.value = (Number(slider.value) + 1) % hours.length;
        await renderHour(Number(slider.value));
        if (playing) playTimer = setTimeout(tick, 650);
    }

    $('play').onclick = () => {
        if (playing) return stopPlaying();
        if (!hours.length) return;
        clearTimeout(sliderTimer);
        playing = true;
        $('play').textContent = 'Pause';
        prefetchNextChunk(Number(slider.value));
        playTimer = setTimeout(tick, 0);
    };

    slider.addEventListener('input', () => {
        stopPlaying();
        // Invalidate a queued response immediately; debounce fast dragging.
        ++mapRequest;
        clearTimeout(sliderTimer);
        const index = Number(slider.value);
        $('hour').textContent = hours[index]?.replace('T', ' ').replace('Z', '') || 'N/A';
        $('map-status').textContent = 'Loading selected forecast hour…';
        sliderTimer = setTimeout(() => renderHour(index), 100);
    });

    // Kick off the critical request; keep other sections independent of it.
    renderHour(Number(slider.value));

    async function renderCity() {
        const selected = cities[Number(citySelect.value)];
        if (!selected) {
            message('daily');
            message('heatmap');
            $('heatmap-summary').textContent = '';
            renderCalendar([], []);
            return;
        }

        const request = ++cityRequest;
        $('city-status').textContent = cityCache.has(selected.file) ? '' : 'Loading city forecast…';
        try {
            const [data] = await Promise.all([cityCache.get(selected.file), plotlyReady]);
            cityRenderQueue = cityRenderQueue.catch(() => {}).then(async () => {
                if (request !== cityRequest) return;

                const writes = [];
                const daily = data.daily;
                const dates = daily.map(row => row[0]);
                if (daily.length) {
                    writes.push(plot('daily', [
                        line(dates, daily.map(row => num(row[1])), 'Min', '#2166ac'),
                        line(dates, daily.map(row => num(row[2])), 'Mean', '#64748b'),
                        line(dates, daily.map(row => num(row[3])), 'Max', '#b52132')
                    ], {
                        xaxis: { type: 'date', tickformat: '%d %b', automargin: true },
                        yaxis: { title: '°C', type: 'linear' },
                        legend: {orientation: 'h', x: .5, xanchor: 'center', y: -.18},
                        margin: {b: 62}
                    }));
                } else message('daily');

                // Older snapshots have no history: fall back to the forecast days.
                renderCalendar(daily, data.history ?? []);
                writes.push(renderHourlyHeatmap(data.hourly));
                await Promise.all(writes);
                if (request === cityRequest) $('city-status').textContent = '';
            });
            await cityRenderQueue;
        } catch (error) {
            if (request === cityRequest) {
                $('city-status').textContent = error.message;
                message('daily', 'City forecast could not be loaded.');
                message('heatmap', 'City forecast could not be loaded.');
                $('heatmap-summary').textContent = '';
                renderCalendar([], []);
            }
        }
    }

    let cityRequested = false;
    const requestCity = () => {
        cityRequested = true;
        renderCity();
    };
    citySelect.addEventListener('change', requestCity);
    $('heatmap-palette').addEventListener('change', () => {
        requestCity();
        renderHour(Number(slider.value));
    });
    whenVisible($('city-panel'), () => {
        if (!cityRequested) {
            cityRequested = true;
            return renderCity();
        }
    });

    // Small analytical summary is shared by all three lazy sections.
    function lazySummary(section, charts, render) {
        whenVisible($(section), async () => {
            try {
                const [data] = await Promise.all([summary(), plotlyReady]);
                await render(data);
            } catch (error) {
                charts.forEach(id => message(id, error.message));
            }
        });
    }

    lazySummary('rankings', ['ranking'], data => {
        const rank = data.rankings
            .filter(row => row.name && row.country && num(row.travel_score) !== null)
            .sort((a, b) => num(b.travel_score) - num(a.travel_score))
            .slice(0, 15).reverse();
        if (!rank.length) return message('ranking');
        const labels = rank.map(cityLabel);
        return plot('ranking', [{
            type: 'bar', orientation: 'h',
            x: rank.map(row => num(row.travel_score)), y: labels,
            marker: { color: '#26918c' },
            text: rank.map(row => num(row.travel_score).toFixed(3)),
            textposition: 'auto',
            hovertemplate: '%{y}<br>Travel score: %{x:.3f}<extra></extra>'
        }], {
            margin: { l: 35, r: 25, t: 10, b: 50 },
            xaxis: { title: 'Travel score', type: 'linear', rangemode: 'tozero' },
            yaxis: { type: 'category', categoryorder: 'array', categoryarray: labels, automargin: true }
        });
    });

    lazySummary('reliability', ['errors', 'bias', 'samples'], async data => {
        const errors = [...data.errors].filter(row => num(row.lead_day) !== null)
            .sort((a, b) => num(a.lead_day) - num(b.lead_day));
        if (!errors.length) return ['errors', 'bias', 'samples'].forEach(id => message(id));
        const lead = errors.map(row => {
            const start = num(row.lead_day) * 24;
            return `${start}–${start + 23}h`;
        });
        const leadAxis = { title: 'Forecast lead time', type: 'category',
            categoryorder: 'array', categoryarray: lead };
        await Promise.all([
            plot('errors', [
                line(lead, errors.map(row => num(row.mae)), 'MAE', palette[0]),
                line(lead, errors.map(row => num(row.rmse)), 'RMSE', palette[1])
            ], { xaxis: leadAxis, yaxis: { title: '°C', rangemode: 'tozero' } }),
            plot('bias', [{
                type: 'bar', x: lead, y: errors.map(row => num(row.bias)),
                marker: { color: errors.map(row => num(row.bias) < 0 ? '#2166ac' : '#b52132') },
                hovertemplate: 'Lead time: %{x}<br>Bias: %{y:.3f} °C<extra></extra>'
            }], { xaxis: leadAxis, yaxis: { title: '°C', rangemode: 'tozero',
                zeroline: true, zerolinecolor: '#64748b' } }),
            plot('samples', [{
                type: 'bar', x: lead, y: errors.map(row => num(row.samples)),
                marker: { color: palette[0] },
                hovertemplate: 'Lead time: %{x}<br>Records: %{y:,}<extra></extra>'
            }], { xaxis: leadAxis, yaxis: { title: 'Records', rangemode: 'tozero', tickformat: ',d' } })
        ]);
    });

    lazySummary('health', ['healthchart'], data => {
        const control = $('health-range');
        const render = () => renderHealth(data, manifest.exported_at, Number(control.value) || 30);
        control.disabled = false;
        control.addEventListener('change', () => render().catch(console.error));
        return render();
    });
}

const DAY_MS = 86400000;
const dateLabel = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
});
const pct = value => value === null ? '—' : value.toFixed(2) + '%';
const signedCount = value => (value > 0 ? '+' : value < 0 ? '−' : '') + formatCount(Math.abs(value));

function utcTimestamp(value) {
    if (!value) return null;
    // Databricks queries run in UTC; a connector may return a naive timestamp.
    const raw = String(value).replace(' ', 'T');
    const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : raw + 'Z';
    const timestamp = Date.parse(normalized);
    return Number.isFinite(timestamp) ? timestamp : null;
}

function formatUTC(timestamp) {
    return timestamp === null ? 'Unavailable' :
        new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function formatAge(timestamp, exportedAt) {
    const end = utcTimestamp(exportedAt);
    if (timestamp === null || end === null || timestamp > end) return 'Unavailable';
    const minutes = Math.floor((end - timestamp) / 60000);
    if (minutes < 1) return '<1 min';
    if (minutes < 60) return minutes + ' min';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + 'h ' + (minutes % 60) + 'm';
    return Math.floor(hours / 24) + 'd ' + (hours % 24) + 'h';
}

function healthModel(data, exportedAt, requestedDays = 30) {
    const days = [7, 14, 30].includes(requestedDays) ? requestedDays : 30;
    const end = new Date(exportedAt);
    end.setUTCHours(0, 0, 0, 0);
    const dates = Array.from({length: 30}, (_, i) =>
        new Date(end.getTime() - (29 - i) * DAY_MS).toISOString().slice(0, 10));
    const byDay = new Map(dates.map(day => [day, {
        day, ingested: 0, validated: 0, rejected: 0, partial: day === dates.at(-1)
    }]));
    const keys = {Ingested: 'ingested', Validated: 'validated', Rejected: 'rejected'};
    let latestFetch = null;

    for (const row of data.health ?? []) {
        const record = byDay.get(row.day);
        if (!record || !Object.hasOwn(keys, row.series)) continue;
        record[keys[row.series]] += num(row.records) ?? 0;
        const fetched = utcTimestamp(row.latest_fetched_at);
        if (row.series === 'Ingested' && fetched !== null &&
            (latestFetch === null || fetched > latestFetch)) latestFetch = fetched;
    }

    const all = [...byDay.values()].map(row => {
        const classified = row.validated + row.rejected;
        return {
            ...row, classified, difference: row.ingested - classified,
            acceptance: ratio(row.validated, classified)
        };
    });
    const firstActivity = all.findIndex(row => row.ingested || row.classified);
    // Trim only the inactive leading dates of the available export. A zero
    // following recorded activity stays visible, even in a shorter period.
    const start = Math.max(30 - days, firstActivity);
    const rows = firstActivity === -1 ? [] : all.slice(start);
    const sum = key => rows.reduce((total, row) => total + row[key], 0);
    const ingested = sum('ingested'), validated = sum('validated'), rejected = sum('rejected');
    const classified = validated + rejected;
    const completed = rows.filter(row => !row.partial);
    return {
        rows, days, latestFetch, firstActivity, trimmed: firstActivity > 30 - days,
        ingested, validated, rejected, classified,
        difference: ingested - classified,
        acceptance: ratio(validated, classified),
        rejection: ratio(rejected, classified),
        activeDays: completed.filter(row => row.ingested > 0).length,
        missingDays: completed.filter(row => row.ingested === 0).length,
        mismatchDays: completed.filter(row => row.difference !== 0).length,
        completedDays: completed.length
    };
}

function healthKpi(label, value, detail) {
    const element = kpi(label, value);
    const note = document.createElement('small');
    note.textContent = detail;
    element.append(note);
    return element;
}

function healthMetric(parent, label, value, list = false) {
    const row = document.createElement('div');
    row.className = 'health-outcome-row';
    const name = document.createElement(list ? 'dt' : 'span');
    const amount = document.createElement(list ? 'dd' : 'strong');
    name.textContent = label;
    amount.textContent = value;
    row.append(name, amount);
    parent.append(row);
}

function renderOutcomes(model) {
    const parent = $('health-outcomes');
    parent.replaceChildren();
    const rate = document.createElement('div');
    rate.className = 'health-outcome-rate';
    rate.textContent = pct(model.acceptance);
    const label = document.createElement('small');
    label.textContent = 'accepted';
    rate.append(label);
    const bar = document.createElement('div');
    bar.className = 'health-outcome-bar';
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', model.classified ?
        pct(model.acceptance) + ' accepted, ' + pct(model.rejection) + ' rejected' :
        'No classified records');
    if (model.classified) {
        for (const [type, value] of [['accepted', model.acceptance], ['rejected', model.rejection]]) {
            const segment = document.createElement('div');
            segment.className = type;
            segment.style.width = value + '%';
            bar.append(segment);
        }
    }
    parent.append(rate, bar);
    healthMetric(parent, 'Validated', formatCount(model.validated));
    healthMetric(parent, 'Rejected', formatCount(model.rejected));

    const checks = $('health-checks');
    checks.replaceChildren();
    healthMetric(checks, 'Classified vs ingested', pct(ratio(model.classified, model.ingested)), true);
    healthMetric(checks, 'Net count difference', signedCount(model.difference), true);
    healthMetric(checks, 'Completed days with ingestion', model.activeDays + ' / ' + model.completedDays, true);
    healthMetric(checks, 'Completed days with no ingestion', String(model.missingDays), true);
    healthMetric(checks, 'Completed days with count difference', String(model.mismatchDays), true);
}

function volumeStatus(row) {
    if (row.partial) return ['partial', row.difference ? 'Partial · difference' : 'Partial day'];
    if (!row.ingested && !row.classified) return ['missing', 'No records'];
    if (row.difference) return ['mismatch', 'Count mismatch'];
    return ['balanced', 'Counts match'];
}

function renderHealthTable(model) {
    const body = $('health-table-body');
    const fragment = document.createDocumentFragment();
    for (const row of [...model.rows].reverse()) {
        const tr = document.createElement('tr');
        if (row.partial) tr.className = 'snapshot-day';
        const values = [
            dateLabel.format(new Date(row.day + 'T00:00:00Z')),
            formatCount(row.ingested), formatCount(row.validated), formatCount(row.rejected),
            signedCount(row.difference), pct(row.acceptance)
        ];
        values.forEach((value, index) => {
            const cell = document.createElement('td');
            cell.textContent = value;
            if (index === 4 && row.difference) cell.className = 'health-alert';
            tr.append(cell);
        });
        const cell = document.createElement('td');
        const badge = document.createElement('span');
        const [type, label] = volumeStatus(row);
        badge.className = 'health-status ' + type;
        badge.textContent = label;
        cell.append(badge);
        tr.append(cell);
        fragment.append(tr);
    }
    if (!model.rows.length) {
        const tr = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 7;
        cell.className = 'health-empty';
        cell.textContent = 'No recorded rows in the exported 30-day history.';
        tr.append(cell);
        fragment.append(tr);
    }
    body.replaceChildren(fragment);
    $('health-table-count').textContent = model.rows.length + ' dates';
}

async function renderHealth(data, exportedAt, days = 30) {
    const model = healthModel(data, exportedAt, days);
    const watermark = utcTimestamp(data.watermark?.[0]?.last_processed_at);
    $('watermark').textContent = formatUTC(watermark);
    $('health-watermark-age').textContent = formatAge(watermark, exportedAt);
    $('health-fetch').textContent = formatUTC(model.latestFetch);

    const {rows} = model;
    $('health-period').textContent = rows.length ?
        dateLabel.format(new Date(rows[0].day + 'T00:00:00Z')) + ' – ' +
        dateLabel.format(new Date(rows.at(-1).day + 'T00:00:00Z')) +
        ' · ' + rows.length + ' UTC dates shown' :
        'No recorded activity in the exported 30-day history';

    $('health-kpis').replaceChildren(
        healthKpi('Ingested records', formatCount(model.ingested), 'Bronze layer'),
        healthKpi('Validated records', formatCount(model.validated), 'Silver layer'),
        healthKpi('Rejected records', formatCount(model.rejected),
            pct(model.rejection) + ' of classified records'),
        healthKpi('Net count difference', signedCount(model.difference),
            'Ingested minus classified')
    );
    renderOutcomes(model);
    renderHealthTable(model);

    $('health-chart-note').textContent = rows.length ?
        (model.trimmed ? 'Leading dates before the first recorded activity are hidden. ' : '') +
        'Zero-volume dates remain visible; the snapshot day may be incomplete.' :
        'The export contains no recorded ingestion or validation counts.';
    if (!rows.length) return message('healthchart', 'No recorded activity');

    const dates = rows.map(row => row.day);
    const customdata = rows.map(row => [row.ingested, row.validated, row.rejected, row.difference, row.partial ? 'Partial day' : 'Completed date']);
    const axisRange = [
        new Date(Date.parse(dates[0]) - DAY_MS * .55).toISOString(),
        new Date(Date.parse(dates.at(-1)) + DAY_MS * .55).toISOString()
    ];
    return plot('healthchart', [{
        type: 'bar', name: 'Ingested', x: dates,
        y: rows.map(row => row.ingested),
        marker: {color: rows.map(row => row.partial ? '#dce7f4' : '#789bc0'),
            line: {color: rows.map(row => row.partial ? '#9bb1ca' : '#789bc0'), width: 1}},
        customdata,
        hovertemplate: 'Ingested: %{y:,}<extra></extra>'
    }, line(dates, rows.map(row => row.classified), 'Validated + rejected', '#147d72', {
        line: {color: '#147d72', width: 2.5},
        marker: {size: 6, color: '#147d72', line: {color: '#fff', width: 1}},
        customdata,
        hovertemplate: 'Validated: %{customdata[1]:,}<br>Rejected: %{customdata[2]:,}<br>' +
            'Difference: %{customdata[3]:+,d}<br>%{customdata[4]}<extra></extra>'
    })], {
        showlegend: false, bargap: .33, hovermode: 'x unified',
        margin: {l: 56, r: 12, t: 12, b: 42},
        xaxis: {type: 'date', range: axisRange, tickformat: '%b %d', hoverformat: '%b %d, %Y',
            nticks: Math.min(7, rows.length), showgrid: false, automargin: true},
        yaxis: {title: 'Records', rangemode: 'tozero', tickformat: '~s',
            gridcolor: '#edf1f7', zerolinecolor: '#dbe5f0', automargin: true}
    });
}

main().catch(error => {
    console.error(error);
    $('status').textContent = error.message;
});
