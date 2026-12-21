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
                            colorscale: temperatureColorscale,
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
                        xaxis: { title: 'Local date', type: 'date' },
                        yaxis: { title: '°C', type: 'linear' }
                    }));
                } else message('daily');

                const days = [...new Set(data.hourly.map(row => row[0]))].sort();
                const cells = new Map(data.hourly.map(row => [`${row[0]}/${row[1]}`, num(row[2])]));
                if (days.length) {
                    writes.push(plot('heatmap', [{
                        type: 'heatmap',
                        x: Array.from({ length: 24 }, (_, i) => i),
                        y: days,
                        z: days.map(day => Array.from({ length: 24 }, (_, i) =>
                            cells.get(`${day}/${i}`) ?? null)),
                        colorscale: temperatureColorscale,
                        zmin: TEMP_MIN, zmax: TEMP_MAX,
                        colorbar: tempColorbar,
                        hoverongaps: false,
                        hovertemplate:
                            'Date: %{y}<br>Local hour: %{x}:00<br>Temperature: %{z:.1f} °C<extra></extra>'
                    }], {
                        xaxis: { title: 'Local hour', type: 'linear', dtick: 2 },
                        yaxis: { type: 'category' },
                        margin: { l: 88, r: 10, t: 10, b: 50 }
                    }));
                } else message('heatmap');
                await Promise.all(writes);
                if (request === cityRequest) $('city-status').textContent = '';
            });
            await cityRenderQueue;
        } catch (error) {
            if (request === cityRequest) {
                $('city-status').textContent = error.message;
                message('daily', 'City forecast could not be loaded.');
                message('heatmap', 'City forecast could not be loaded.');
            }
        }
    }

    let cityRequested = false;
    citySelect.addEventListener('change', () => {
        cityRequested = true;
        renderCity();
    });
    whenVisible($('city-charts'), () => {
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

    lazySummary('health', ['healthchart'], data => renderHealth(data, manifest.exported_at));
}

function renderHealth(data, exportedAt) {
    const watermark = data.watermark[0]?.last_processed_at ?? 'N/A';
    $('watermark').textContent = 'Forecast error watermark (UTC): ' + watermark;

    if (!data.health.length) {
        $('health-kpis').replaceChildren();
        return message('healthchart');
    }

    // UTC date alignment; a missing series indicates zero rows for that day,
    // as SQL GROUP BY omits groups with no records.
    const series = new Map();
    const end = new Date(exportedAt);
    end.setUTCHours(0, 0, 0, 0);
    const dates = Array.from({ length: 30 }, (_, i) =>
        new Date(end.getTime() - (29 - i) * 86400000).toISOString().slice(0, 10));
    dates.forEach(day => series.set(day, { Ingested: 0, Validated: 0, Rejected: 0 }));

    data.health.forEach(row => {
        const day = row.day;
        if (series.has(day) && Object.hasOwn(series.get(day), row.series)) {
            series.get(day)[row.series] += num(row.records) ?? 0;
        }
    });

    const records = dates.map(day => series.get(day));
    const ingested = records.map(row => row.Ingested);
    const validated = records.map(row => row.Validated);
    const rejected = records.map(row => row.Rejected);
    const rates = records.map(row => ratio(row.Validated, row.Ingested));
    const sum = values => values.reduce((a, b) => a + b, 0);
    const validRate = ratio(sum(validated), sum(ingested));
    const maxRate = Math.max(100, ...rates.filter(rate => rate !== null));

    $('health-kpis').replaceChildren(
        kpi('Ingested · 30d', formatCount(sum(ingested))),
        kpi('Validated · 30d', formatCount(sum(validated))),
        kpi('Rejected · 30d', formatCount(sum(rejected))),
        kpi('Validation rate · 30d', validRate === null ? '—' : validRate.toFixed(2) + '%')
    );

    const customdata = records.map(row => [row.Validated, row.Rejected]);
    return plot('healthchart', [{
        type: 'bar',
        name: 'Ingested records',
        x: dates, y: ingested,
        marker: { color: '#8295ab' },
        customdata,
        hovertemplate:
            'Ingested: %{y:,}<br>Validated: %{customdata[0]:,}<br>' +
            'Rejected: %{customdata[1]:,}<extra></extra>'
    }, line(dates, rates, 'Validation rate', '#147d72', {
        yaxis: 'y2',
        customdata,
        hovertemplate: 'Validation rate: %{y:.2f}%<br>' +
            'Validated: %{customdata[0]:,}<extra></extra>'
    })], {
        margin: { l: 68, r: 64, t: 48, b: 50 },
        hovermode: 'x unified',
        xaxis: { title: 'UTC date', type: 'date', tickformat: '%b %d' },
        yaxis: { title: 'Records', rangemode: 'tozero', tickformat: '~s', automargin: true },
        yaxis2: { title: 'Validation rate', overlaying: 'y', side: 'right',
            range: [0, Math.max(105, Math.ceil(maxRate + 5))], ticksuffix: '%',
            showgrid: false, automargin: true },
        legend: { orientation: 'h', y: 1.18, x: 0 }
    });
}

main().catch(error => {
    console.error(error);
    $('status').textContent = error.message;
});
