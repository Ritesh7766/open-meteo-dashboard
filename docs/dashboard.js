
'use strict';

const $ = id => document.getElementById(id);

const palette = [
    '#7195cb',
    '#e8a477',
    '#77b6a4',
    '#a99bd1'
];

// Shared temperature palette: cold (blue) to hot (red).
const temperatureColorscale = [
    [0, '#2166ac'],
    [0.25, '#92c5de'],
    [0.5, '#f7f7f7'],
    [0.75, '#f4a582'],
    [1, '#b2182b']
];

const num = v => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const city = r => `${r.name}, ${r.country}`;

const layout = {
    paper_bgcolor: '#fff',
    plot_bgcolor: '#fff',
    font: {
        family: 'Inter, system-ui, sans-serif',
        color: '#40516b'
    },
    margin: { l: 55, r: 20, t: 15, b: 50 },
    colorway: palette,
    legend: { orientation: 'h' },
    xaxis: { gridcolor: '#edf1f7' },
    yaxis: { gridcolor: '#edf1f7' }
};

const axisTypes = {
    daily: ['date', 'linear'],
    heatmap: ['linear', 'category'],
    ranking: ['linear', 'category'],
    errors: ['category', 'linear'],
    bias: ['category', 'linear'],
    samples: ['category', 'linear'],
    healthchart: ['date', 'linear']
};

function plot(id, traces, extra = {}) {
    const config = {
        ...layout,
        ...extra,
        margin: {
            ...layout.margin,
            ...extra.margin
        },
        xaxis: {
            ...layout.xaxis,
            ...extra.xaxis,
            autorange: true
        },
        yaxis: {
            ...layout.yaxis,
            ...extra.yaxis,
            autorange: true
        }
    };

    if (axisTypes[id]) {
        config.xaxis.type = axisTypes[id][0];
        config.yaxis.type = axisTypes[id][1];
    }

    Plotly.react(id, traces, config, {
        responsive: true,
        displaylogo: false
    });
}

function line(x, y, name) {
    return {
        x,
        y,
        name,
        type: 'scatter',
        mode: 'lines+markers',
        connectgaps: false,
        marker: { size: 7 }
    };
}

function empty(id) {
    plot(id, [], {
        xaxis: { visible: false },
        yaxis: { visible: false },
        annotations: [{
            text: 'No data available yet',
            showarrow: false,
            x: 0.5,
            y: 0.5,
            xref: 'paper',
            yref: 'paper',
            font: {
                size: 16,
                color: '#94a3b8'
            }
        }]
    });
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

async function main() {

    // --------------------------------------------------
    // Load exported warehouse data
    // --------------------------------------------------

    const response = await fetch('data/weather.json', {
        cache: 'no-cache'
    });

    if (!response.ok) {
        throw Error(
            'No published snapshot yet. Run the export workflow.'
        );
    }

    const d = await response.json();

    d.hourly = d.hourly ?? [];
    d.daily = d.daily ?? [];
    d.rankings = d.rankings ?? [];
    d.errors = d.errors ?? [];
    d.health = d.health ?? [];
    d.watermark = d.watermark ?? [];

    $('status').textContent =
        `Exported ${new Date(d.exported_at).toLocaleString()} ` +
        '· forecast timestamps in UTC unless noted';

    // --------------------------------------------------
    // Prepare forecast data
    // --------------------------------------------------

    const hours = [
        ...new Set(d.hourly.map(r => r.time))
    ].sort();

    const cities = [
        ...new Set(d.hourly.map(city))
    ].sort();

    const countries = new Set(
        d.hourly.map(r => r.country)
    );

    const byHour = new Map(
        hours.map(h => [h, []])
    );

    d.hourly.forEach(r => {
        byHour.get(r.time).push(r);
    });

    const slider = $('timeline');

    slider.max = Math.max(0, hours.length - 1);

    const initial = hours.findIndex(
        h => Date.parse(h) >= Date.now()
    );

    slider.value = initial < 0 ? 0 : initial;

    // --------------------------------------------------
    // Global weather map and KPI cards
    // --------------------------------------------------

    function renderHour() {
        const h = hours[Number(slider.value)];
        const rows = byHour.get(h) || [];

        $('hour').textContent = h
            ? h.replace('T', ' ').replace('Z', '')
            : 'N/A';

        const temps = rows
            .map(r => num(r.temp))
            .filter(v => v !== null);

        const avg = temps.length
            ? (
                temps.reduce((a, b) => a + b, 0)
                / temps.length
            ).toFixed(1) + ' °C'
            : 'N/A';

        $('kpis').replaceChildren(
            kpi('Cities covered', cities.length),
            kpi('Countries', countries.size),
            kpi('Cities this hour', rows.length),
            kpi('Mean temperature', avg),
            kpi(
                'Cities with hazards',
                rows.length
                    ? rows.filter(r => r.hazard === true).length
                    : 'N/A'
            )
        );

        if (!rows.length) {
            empty('map');
            return;
        }

        plot('map', [{
            type: 'scattergeo',
            mode: 'markers',

            lat: rows.map(r => num(r.city_lat)),
            lon: rows.map(r => num(r.city_lon)),
            text: rows.map(city),

            customdata: rows.map(r => [
                r.temp,
                r.feels,
                r.rain,
                r.wind,
                r.weather
            ]),

            hovertemplate:
                '%{text}<br>' +
                'Temperature: %{customdata[0]} °C<br>' +
                'Feels like: %{customdata[1]} °C<br>' +
                'Rain: %{customdata[2]} mm<br>' +
                'Wind: %{customdata[3]} m/s<br>' +
                '%{customdata[4]}<extra></extra>',

            marker: {
                size: 9,
                opacity: 0.85,
                color: rows.map(r => num(r.temp)),
                colorscale: temperatureColorscale,
                cmin: -30,
                cmax: 45,
                showscale: true,
                colorbar: { title: '°C' },
                line: {
                    width: 0.5,
                    color: '#64748b'
                }
            }
        }], {
            margin: { l: 0, r: 0, t: 0, b: 0 },
            geo: {
                projection: { type: 'natural earth' },
                showland: true,
                landcolor: '#edf1f5',
                showocean: true,
                oceancolor: '#fafcff',
                showcountries: true,
                countrycolor: '#cbd5e1',
                showframe: false,
                bgcolor: '#fff'
            },
            uirevision: 'world'
        });
    }

    slider.addEventListener('input', renderHour);

    let timer = null;

    $('play').onclick = () => {
        if (timer) {
            clearInterval(timer);
            timer = null;
            $('play').textContent = 'Play ▶';
        } else if (hours.length) {
            $('play').textContent = 'Pause';

            timer = setInterval(() => {
                slider.value =
                    (Number(slider.value) + 1) % hours.length;

                renderHour();
            }, 650);
        }
    };

    renderHour();

    // --------------------------------------------------
    // City selector
    // --------------------------------------------------

    $('city').replaceChildren();

    cities.forEach(c => {
        const option = document.createElement('option');

        option.value = c;
        option.textContent = c;

        $('city').append(option);
    });

    // --------------------------------------------------
    // Daily forecast and hourly heatmap
    // --------------------------------------------------

    function renderCity() {
        const c = $('city').value;

        const daily = d.daily
            .filter(r => city(r) === c)
            .sort((a, b) =>
                a.forecast_date.localeCompare(b.forecast_date)
            );

        const x = daily.map(r => r.forecast_date);

        if (daily.length) {
            plot('daily', [
                line(x, daily.map(r => num(r.low)), 'Min'),
                line(x, daily.map(r => num(r.temp)), 'Mean'),
                line(x, daily.map(r => num(r.high)), 'Max')
            ], {
                xaxis: {
                    title: 'Local date',
                    type: 'date'
                },
                yaxis: {
                    title: '°C',
                    type: 'linear'
                }
            });
        } else {
            empty('daily');
        }

        const rows = d.hourly.filter(
            r => city(r) === c
        );

        const days = [
            ...new Set(rows.map(r => r.forecast_date))
        ].sort();

        const cells = new Map(
            rows.map(r => [
                `${r.forecast_date}/${r.forecast_hour}`,
                num(r.temp)
            ])
        );

        if (days.length) {
            plot('heatmap', [{
                type: 'heatmap',

                x: Array.from(
                    { length: 24 },
                    (_, i) => i
                ),

                y: days,

                z: days.map(day =>
                    Array.from(
                        { length: 24 },
                        (_, i) =>
                            cells.get(`${day}/${i}`) ?? null
                    )
                ),

                colorscale: temperatureColorscale,
                colorbar: { title: '°C' },
                hoverongaps: false,

                hovertemplate:
                    'Date: %{y}<br>' +
                    'Local hour: %{x}:00<br>' +
                    'Temperature: %{z:.1f} °C' +
                    '<extra></extra>'
            }], {
                xaxis: {
                    title: 'Local hour',
                    type: 'linear',
                    dtick: 2
                },
                yaxis: {
                    type: 'category'
                },
                margin: {
                    l: 100,
                    r: 15,
                    t: 10,
                    b: 50
                }
            });
        } else {
            empty('heatmap');
        }
    }

    $('city').onchange = renderCity;

    renderCity();

    // --------------------------------------------------
    // City rankings
    // --------------------------------------------------

    const rank = [...d.rankings]
        .filter(r =>
            r.name &&
            r.country &&
            num(r.travel_score) !== null
        )
        .sort((a, b) =>
            num(b.travel_score) - num(a.travel_score)
        )
        .slice(0, 15)
        .reverse();

    if (rank.length) {
        const labels = rank.map(city);

        plot('ranking', [{
            type: 'bar',
            orientation: 'h',

            x: rank.map(r => num(r.travel_score)),
            y: labels,

            marker: {
                color: '#77b6a4'
            },

            text: rank.map(r =>
                num(r.travel_score).toFixed(3)
            ),

            textposition: 'auto',

            hovertemplate:
                '%{y}<br>' +
                'Travel score: %{x:.3f}' +
                '<extra></extra>'
        }], {
            margin: {
                l: 200,
                r: 30,
                t: 10,
                b: 50
            },
            xaxis: {
                title: 'Travel score',
                type: 'linear',
                rangemode: 'tozero'
            },
            yaxis: {
                type: 'category',
                categoryorder: 'array',
                categoryarray: labels,
                automargin: true
            }
        });
    } else {
        empty('ranking');
    }

    // --------------------------------------------------
    // Forecast reliability
    // --------------------------------------------------

    const e = [...d.errors]
        .filter(r => num(r.lead_day) !== null)
        .sort((a, b) =>
            num(a.lead_day) - num(b.lead_day)
        );

    const lead = e.map(r => {
        const start = num(r.lead_day) * 24;
        return `${start}–${start + 23}h`;
    });

    const leadAxis = {
        title: 'Forecast lead time',
        type: 'category',
        categoryorder: 'array',
        categoryarray: lead
    };

    if (e.length) {

        // MAE and RMSE

        plot('errors', [
            line(
                lead,
                e.map(r => num(r.mae)),
                'MAE'
            ),
            line(
                lead,
                e.map(r => num(r.rmse)),
                'RMSE'
            )
        ], {
            xaxis: leadAxis,
            yaxis: {
                title: '°C',
                type: 'linear',
                rangemode: 'tozero'
            }
        });

        // Signed forecast bias

        plot('bias', [{
            type: 'bar',

            x: lead,
            y: e.map(r => num(r.bias)),

            marker: {
                color: e.map(r =>
                    num(r.bias) < 0
                        ? '#7195cb'
                        : '#e8a477'
                )
            },

            hovertemplate:
                'Lead time: %{x}<br>' +
                'Bias: %{y:.3f} °C' +
                '<extra></extra>'
        }], {
            xaxis: leadAxis,
            yaxis: {
                title: '°C',
                type: 'linear',
                rangemode: 'tozero',
                zeroline: true,
                zerolinecolor: '#64748b'
            }
        });

        // Evaluated records

        plot('samples', [{
            type: 'bar',

            x: lead,
            y: e.map(r => num(r.samples)),

            marker: {
                color: palette[0]
            },

            hovertemplate:
                'Lead time: %{x}<br>' +
                'Records: %{y:,}' +
                '<extra></extra>'
        }], {
            xaxis: leadAxis,
            yaxis: {
                title: 'Records',
                type: 'linear',
                rangemode: 'tozero',
                tickformat: ',d'
            }
        });

    } else {
        ['errors', 'bias', 'samples'].forEach(empty);
    }

    // --------------------------------------------------
    // Pipeline health
    // --------------------------------------------------

    const traces = [
        'Ingested',
        'Validated',
        'Rejected'
    ].map(series => {
        const rows = d.health
            .filter(v => v.series === series)
            .sort((a, b) => a.day.localeCompare(b.day));

        return line(
            rows.map(v => v.day),
            rows.map(v => num(v.records)),
            series
        );
    });

    if (d.health.length) {
        plot('healthchart', traces, {
            xaxis: {
                title: 'Date',
                type: 'date'
            },
            yaxis: {
                title: 'Records',
                type: 'linear',
                rangemode: 'tozero'
            }
        });
    } else {
        empty('healthchart');
    }

    // --------------------------------------------------
    // Watermark
    // --------------------------------------------------

    $('watermark').textContent =
        'Forecast error watermark (UTC): ' +
        (d.watermark[0]?.last_processed_at ?? 'N/A');
}

main().catch(error => {
    console.error(error);
    $('status').textContent = error.message;
});
