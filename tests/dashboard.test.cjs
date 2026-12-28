const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../docs/dashboard.js'), 'utf8');

function harness() {
    const elements = new Map(), observers = new Map(), requests = [], charts = [];
    function element(id) {
        const classes = new Set();
        return {
            id, value: id === 'health-range' ? '30' : '0', textContent: '', children: [], disabled: false, style: {},
            setAttribute(name, value) { this[name] = value; },
            classList: {
                add: name => classes.add(name), remove: name => classes.delete(name),
                contains: name => classes.has(name)
            },
            append(...items) { this.children.push(...items); },
            replaceChildren(...items) { this.children = items; this.textContent = ''; },
            addEventListener(event, callback) { this[event] = callback; }
        };
    }
    const get = id => {
        if (!elements.has(id)) elements.set(id, element(id));
        return elements.get(id);
    };
    const manifest = {
        version: 2, exported_at: '2026-12-21T01:00:00+00:00',
        hours: ['2026-12-21T00:00:00Z', '2026-12-21T01:00:00Z', '2026-12-21T02:00:00Z'],
        cities: [{name:'Kolkata',country:'India',lat:22.5,lon:88.3,file:'assets/city-a.json'},
                 {name:'Oslo',country:'Norway',lat:59.9,lon:10.7,file:'assets/city-b.json'}],
        weather: ['Cloudy'], chunk_hours: 2,
        map_chunks: [{start:0,count:2,file:'assets/map-a.json'},
                     {start:2,count:1,file:'assets/map-b.json'}],
        summary:'assets/summary.json'
    };
    const row = [0, 25, 26, 0, 3, 0, 0];
    const payloads = {
        'data/manifest.json': manifest,
        'data/assets/map-a.json': {start:0,frames:[[row],[row]]},
        'data/assets/map-b.json': {start:2,frames:[[row]]},
        'data/assets/city-a.json': {hourly:[['2026-12-21',1,25]],daily:[['2026-12-21',23,25,27]]},
        'data/assets/city-b.json': {hourly:[['2026-12-21',1,-2]],daily:[['2026-12-21',-3,-2,1]]},
        'data/assets/summary.json': {
            rankings: [{name:'Oslo',country:'Norway',travel_score:.8}],
            errors: [{lead_day:0,mae:1,rmse:2,bias:-0.5,samples:12}],
            health: [{day:'2026-12-18',series:'Ingested',records:110},
                     {day:'2026-12-18',series:'Validated',records:100},
                     {day:'2026-12-20',series:'Ingested',records:100,latest_fetched_at:'2026-12-20T23:00:00'},
                     {day:'2026-12-20',series:'Validated',records:95},
                     {day:'2026-12-20',series:'Rejected',records:5}],
            watermark: []
        }
    };
    const context = vm.createContext({
        window: {Plotly: {
            react: (el,traces,layout) => { charts.push({id:el.id,traces,layout}); return Promise.resolve(); },
            purge: () => {}
        },IntersectionObserver:true},
        document: {
            getElementById: get,
            createElement: () => element('new'),
            createDocumentFragment: () => element('fragment')
        },
        IntersectionObserver: class {
            constructor(callback) { this.callback = callback; }
            observe(el) { observers.set(el.id, this.callback); }
            disconnect() {}
        },
        fetch: async (url, config) => {
            requests.push({url,cache:config.cache});
            if (!(url in payloads)) return {ok:false,status:404};
            return {ok:true,json:async () => structuredClone(payloads[url])};
        },
        console, setTimeout, clearTimeout, Intl, Date, Map, Set, Promise
    });
    vm.runInContext(source, context);
    return {
        get, requests, charts, context,
        show: id => observers.get(id)([{isIntersecting:true}]),
        settle: () => new Promise(resolve => setTimeout(resolve, 20))
    };
}

test('critical path requests only the manifest and one map chunk; other assets are lazy', async () => {
    const h = harness();
    await h.settle();
    assert.equal(h.requests.length, 2);
    assert.equal(h.requests[0].url, 'data/manifest.json');
    assert.equal(h.requests[0].cache, 'no-cache');
    assert.match(h.requests[1].url, /^data\/assets\/map-/);
    assert.equal(h.requests[1].cache, 'force-cache');
    assert.equal(h.charts.find(c => c.id === 'map').traces[0].marker.cmin, -30);

    h.show('city-charts');
    await h.settle();
    assert.equal(h.requests.filter(r => r.url.includes('city-')).length, 1);
    const heatmap = h.charts.find(c => c.id === 'heatmap').traces[0];
    assert.equal(heatmap.zmin, -30);
    assert.equal(heatmap.zmax, 45);

    h.get('city').value = '1';
    h.get('city').change();
    await h.settle();
    h.get('city').value = '0';
    h.get('city').change();
    await h.settle();
    assert.equal(h.requests.filter(r => r.url.includes('city-')).length, 2);
    assert.equal(h.charts.filter(c => c.id === 'heatmap').length, 3);

    h.show('rankings');
    h.show('reliability');
    h.show('health');
    await h.settle();
    assert.equal(h.requests.filter(r => r.url.includes('summary')).length, 1);
    const health = h.charts.find(c => c.id === 'healthchart');
    assert.equal(health.traces[0].type, 'bar');
    assert.equal(health.traces[1].yaxis, undefined);
    assert.equal(health.layout.yaxis2, undefined);
    assert.deepEqual([...health.traces[0].x], ['2026-12-18','2026-12-19','2026-12-20','2026-12-21']);
    assert.deepEqual([...health.traces[0].y], [110,0,100,0]);
    assert.deepEqual([...health.traces[1].y], [100,0,100,0]);
    assert.equal(h.get('health-fetch').textContent, '2026-12-20 23:00 UTC');
    assert.equal(h.get('health-range').disabled, false);
    assert.equal(h.get('health-period').textContent.includes('4 UTC dates shown'), true);
    h.get('health-range').value = '7';
    h.get('health-range').change();
    await h.settle();
    assert.equal(h.requests.filter(r => r.url.includes('summary')).length, 1);
    assert.equal(h.charts.filter(c => c.id === 'healthchart').length, 2);
});

test('asset cache deduplicates and retries failed assets', async () => {
    const h = harness();
    await h.settle();
    const cache = vm.runInContext('assetCache(2)', h.context);
    await Promise.all([cache.get('assets/city-a.json'), cache.get('assets/city-a.json')]);
    assert.equal(h.requests.filter(r => r.url.includes('city-a')).length, 1);
    await assert.rejects(cache.get('assets/missing.json'));
    await assert.rejects(cache.get('assets/missing.json'));
    assert.equal(h.requests.filter(r => r.url.includes('missing')).length, 2);
});

test('health model preserves internal gaps and handles signed discrepancies and missing outcomes', async () => {
    const h = harness();
    await h.settle();
    const model = vm.runInContext(`healthModel({health: [
        {day:'2026-12-01',series:'Ingested',records:100},
        {day:'2026-12-01',series:'Validated',records:100},
        {day:'2026-12-17',series:'Ingested',records:100},
        {day:'2026-12-17',series:'Validated',records:90},
        {day:'2026-12-19',series:'Ingested',records:50},
        {day:'2026-12-19',series:'Validated',records:60},
        {day:'2026-12-20',series:'Ingested',records:20},
        {day:'2026-12-21',series:'Ingested',records:20},
        {day:'2026-12-21',series:'Rejected',records:5},
    ]}, '2026-12-21T01:00:00Z', 7)`, h.context);
    assert.equal(model.rows.length, 7);
    assert.equal(model.rows[0].day, '2026-12-15');
    assert.equal(model.rows[0].acceptance, null);
    assert.equal(model.ingested, 190);
    assert.equal(model.classified, 155);
    assert.equal(model.difference, 35);
    assert.equal(model.activeDays, 3);
    assert.equal(model.missingDays, 3);
    assert.equal(model.mismatchDays, 3);
    assert.equal(model.rows.find(row => row.day === '2026-12-19').difference, -10);
    assert.equal(model.rows.at(-1).partial, true);
    assert.equal(model.rows.at(-1).acceptance, 0);
    assert.equal(model.acceptance, 100 * 150 / 155);
});

test('empty or zero-ingestion snapshots do not invent rates', async () => {
    const h = harness();
    await h.settle();
    const empty = vm.runInContext("healthModel({health:[]}, '2026-12-21T01:00:00Z', 30)", h.context);
    assert.equal(empty.rows.length, 0);
    assert.equal(empty.acceptance, null);
    assert.equal(empty.latestFetch, null);
    const onlySilver = vm.runInContext(`healthModel({health:[
        {day:'2026-12-20',series:'Validated',records:4}
    ]}, '2026-12-21T01:00:00Z', 30)`, h.context);
    assert.equal(onlySilver.difference, -4);
    assert.equal(onlySilver.acceptance, 100);
    assert.equal(onlySilver.mismatchDays, 1);
    assert.equal(vm.runInContext("formatAge(utcTimestamp('2026-12-20 23:00:00'), '2026-12-21T01:00:00Z')", h.context), '2h 0m');
    assert.equal(vm.runInContext("formatAge(null, '2026-12-21T01:00:00Z')", h.context), 'Unavailable');
});
