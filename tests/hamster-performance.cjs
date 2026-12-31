// With Playwright and Chrome installed, run: node tests/hamster-performance.cjs
// Serve the same files in both cases. Each trial gets a fresh browser context.
const { chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const rounds = Number(process.env.ROUNDS || 3);
const types = {'.html':'text/html', '.js':'text/javascript', '.webp':'image/webp',
    '.jpeg':'image/jpeg', '.ttf':'font/ttf', '.png':'image/png', '.jpg':'image/jpeg', '.css':'text/css'};
const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const type = types[path.extname(file)];
    if (!type || !/^(assets\/(fonts\/)?)?[\w.-]+$/.test(file)) return res.writeHead(204).end();
    try {
        const data = await fs.readFile(path.join(__dirname, '..', file));
        res.writeHead(200, {'Content-Type':type}).end(data);
    } catch { res.writeHead(404).end(); }
});

async function trial(browser, url, mobile, enabled, options = {}) {
    const page = await browser.newPage(options.context ?? (mobile ? {
        viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:3
    } : { viewport:{width:1440,height:900} }));
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const taskTime = async () => (await cdp.send('Performance.getMetrics')).metrics
        .find(m => m.name === 'TaskDuration').value * 1000;
    await page.addInitScript(() => {
        window.stats = {frames:[], shifts:0, long:[], zoom:0};
        new PerformanceObserver(list => {
            for (const e of list.getEntries()) if (!e.hadRecentInput) stats.shifts += e.value;
        }).observe({type:'layout-shift', buffered:true});
        new PerformanceObserver(list => stats.long.push(...list.getEntries().map(e=>e.startTime)))
            .observe({type:'longtask', buffered:true});
        document.addEventListener('animationend', e => {
            if (e.animationName !== 'arrive') return;
            stats.zoom = performance.now();
            let last;
            function tick(t) {
                if (last) stats.frames.push(t-last);
                last = t;
                if (t-stats.zoom < 4050) requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        });
    });
    await page.goto(url + (enabled ? '' : '?hamster=off'));
    if (options.pinch) await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:options.pinch});
    await page.waitForFunction(() => stats.zoom > 0, null, {timeout:5000});
    // Keep Playwright polling and selector setup out of the measured interval.
    const base = await taskTime();
    const positions = await page.evaluate(async () => {
        const samples = new Set();
        for (const ms of [300,500,700,900,1100,1300,1600,4100]) {
            await new Promise(resolve => setTimeout(resolve, stats.zoom+ms-performance.now()));
            const pet = document.querySelector('.hamster');
            if (!pet || pet.hidden) continue;
            if (!samples.size) new MutationObserver(() => window.petReset = true)
                .observe(pet, {attributes:true, attributeFilter:['hidden']});
            samples.add(getComputedStyle(pet).transform);
        }
        return samples.size;
    });
    const task = await taskTime() - base;
    const pet = page.locator('.hamster');
    assert.equal(await pet.isVisible(), enabled);
    assert.ok(!await page.evaluate(()=>window.petReset));
    if (enabled) {
        assert.ok(positions > 1, 'pet must walk');
        assert.equal(await pet.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    }
    const result = await page.evaluate(() => {
        const assets = performance.getEntriesByType('resource').filter(e=>e.name.includes('/hamster.'));
        const frames = stats.frames.sort((a,b)=>a-b);
        return {
            textureKB:performance.getEntriesByType('resource').filter(e=>/\/(oak\.webp|desk\.jpeg)$/.test(e.name))
                .reduce((n,e)=>n+e.encodedBodySize,0)/1000,
            visualScale:visualViewport.scale,
            zoomEndMs:stats.zoom, frameP95Ms:frames[Math.floor(frames.length*.95)],
            slowFrames:frames.filter(t=>t>25).length,
            longTasks:stats.long.filter(t=>t>stats.zoom).length, cls:stats.shifts,
            petKB:assets.reduce((n,e)=>n+e.encodedBodySize,0)/1000,
            earlyRequests:assets.filter(e=>e.startTime<stats.zoom).length
        };
    });
    assert.equal(result.earlyRequests,0);
    assert.equal(result.cls,0);
    assert.equal(result.petKB>0,enabled);
    if (options.pinch) {
        assert.ok(Math.abs(options.pinch-result.visualScale)<.01);
        // Return to the full page before measuring navigation to the notebook.
        await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    }
    await page.evaluate(() => {
        document.addEventListener('click', e => {
            requestAnimationFrame(()=>requestAnimationFrame(()=>window.delay = performance.now()-e.timeStamp));
        },{once:true,capture:true});
    });
    const link = page.locator('.hotspot.notebook');
    // Avoid intentionally kicking the hamster during the navigation measurement.
    if (enabled) {
        await page.waitForFunction(() => {
            const a = document.querySelector('.hamster').getBoundingClientRect();
            const b = document.querySelector('.notebook').getBoundingClientRect();
            return Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2)>a.width*.6;
        });
    }
    if (mobile) await link.tap(); else await link.click();
    await page.waitForSelector('body[data-page="writings"]',{timeout:2500});
    if (enabled) {
        const anchor = await pet.evaluate(el => getComputedStyle(el).transform);
        await page.waitForTimeout(300);
        assert.notEqual(await pet.evaluate(el=>getComputedStyle(el).transform),anchor,'continues walking through pan');
    }
    await page.waitForFunction(()=>window.delay>0, null, {timeout:1500});
    result.clickToTwoFramesMs = await page.evaluate(()=>window.delay);
    result.mainThreadMs = task;
    assert.deepEqual(errors,[]);
    await page.close();
    return result;
}

async function checkKicks(browser,url,mobile) {
    const page = await browser.newPage(mobile ? {
        viewport:{width:390,height:844}, isMobile:true, hasTouch:true
    } : { viewport:{width:1280,height:800} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    const pet = page.locator('.hamster');
    await pet.waitFor({state:'visible',timeout:5000});
    const walk = await pet.evaluate(el => {
        const path = el.getAnimations().find(a => a.effect.getKeyframes().length>2);
        const frames = path.effect.getKeyframes();
        const end = new DOMMatrix(frames.at(-1).transform);
        const origin = el.parentElement.getBoundingClientRect();
        const scale = el.getBoundingClientRect().width/el.offsetWidth;
        const x = origin.x + (end.e + el.offsetWidth/2)*scale;
        const y = origin.y + (end.f + el.offsetHeight/2)*scale;
        const paper = document.querySelector('.portrait-container').getBoundingClientRect();
        const rows = el.querySelector('img').getAnimations()[0].effect.getKeyframes()
            .map(k => -new DOMMatrix(k.transform).f/el.offsetHeight);
        return {
            onPaper:x>paper.left && x<paper.right && y>paper.top && y<paper.bottom,
            gradual:rows.every((r,i) => !i || [0,1,23].includes(Math.abs(r-rows[i-1])))
        };
    });
    assert.ok(walk.onPaper && walk.gradual,'first walk reaches the paper with gradual turns');
    // Put the moving pet right over a link for the first tap.
    await pet.evaluate(el => {
        const origin = el.parentElement.getBoundingClientRect();
        const link = document.querySelector('.hotspot.notebook').getBoundingClientRect();
        for (const a of el.getAnimations()) a.cancel();
        const scale = el.getBoundingClientRect().width/el.offsetWidth;
        const x = (link.x+link.width/2-origin.x)/scale-el.offsetWidth/2;
        const y = (link.y+link.height/2-origin.y)/scale-el.offsetHeight/2;
        el.style.transform = 'translate('+x+'px,'+y+'px)';
    });
    const {width,height} = page.viewportSize();
    for (let i=0;i<4;i++) {
        const a = await pet.boundingBox();
        const point = [a.x+a.width/2,a.y+a.height/2];
        if (mobile) await page.touchscreen.tap(...point);
        else await page.mouse.click(...point);
        await page.waitForTimeout(120);
        assert.equal(await page.locator('body').getAttribute('data-page'),'home');
        assert.ok(await pet.evaluate(el => el.lastElementChild.getAnimations().length>0),'airborne');
        await page.waitForTimeout(700);
        const b = await pet.boundingBox();
        assert.ok(Math.hypot(b.x-a.x,b.y-a.y)>a.width,'kick moved the pet');
        assert.ok(b.x>=0 && b.y>=0 && b.x+b.width<=width && b.y+b.height<=height,'landed in view');
    }
    await page.waitForFunction(()=>document.querySelector('.hamster').dataset.action==='walk',null,{timeout:4000});
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',mobile?'touch':'mouse','kicks, landing and resumed walk');
}

async function checkActions(browser,url,mobile) {
    const page = await browser.newPage(mobile ? {
        viewport:{width:390,height:844}, isMobile:true, hasTouch:true
    } : {viewport:{width:1280,height:800}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url+'?hamster=showcase');
    const pet = page.locator('.hamster');
    await page.waitForSelector('desk-pencil canvas');
    for (const action of ['rest','scratch','flip','carrot','poop','nibble','rest']) {
        await page.waitForSelector('.hamster[data-action="'+action+'"]',{timeout:7000});
        await page.waitForTimeout(500);
        const state = await pet.evaluate(el=>{
            const img=el.querySelector('img');
            return {
                cells:img.naturalHeight/(img.naturalWidth/11),
                row:Math.round(-new DOMMatrix(getComputedStyle(img).transform).f/el.offsetHeight)
            };
        });
        assert.equal(state.cells,30);
        if (action==='nibble') {
            assert.ok(await pet.locator('i').count()>0);
            assert.equal(await page.locator('.paper[style*="clip-path"]').count(),1);
            assert.ok(await page.locator('.paper-home').evaluate(el=>{
                const r=el.getBoundingClientRect();
                const pose=document.querySelector('.hamster').getBoundingClientRect();
                const a=parseFloat(getComputedStyle(el).getPropertyValue('--angle'))*Math.PI/180;
                const x=pose.x+pose.width/2-r.x-r.width/2;
                const y=pose.y+pose.height/2-r.y-r.height/2;
                const along=y*Math.cos(a)-x*Math.sin(a);
                const hit=depth=>document.elementFromPoint(
                    r.x+r.width/2+(el.offsetWidth/2-depth)*Math.cos(a)-along*Math.sin(a),
                    r.y+r.height/2+(el.offsetWidth/2-depth)*Math.sin(a)+along*Math.cos(a)
                )?.closest('.paper');
                return !hit(2) && hit(10)===el;
            }), 'the nibble exposes wood at the mouth but preserves the inner margin');
            continue;
        }
        assert.equal(state.row, {rest:29,scratch:25,carrot:26,flip:27,poop:28}[action]);
        if(action==='rest') assert.equal(await pet.locator('span').count(),0);
    }
    const spot = page.getByRole('button',{name:'Clean up hamster poop'});
    assert.equal(await spot.count(),1,'poop remains after the action');
    assert.ok(await spot.locator('desk-spiral canvas').isVisible());
    await spot.evaluate(el=>el.addEventListener('click',()=>{
        const svg = el.querySelector('svg');
        const icon = el.querySelector('desk-spiral');
        const effect = svg.getAnimations()[0].effect;
        window.cleanup = {
            glints:svg.childElementCount,
            size:svg.getBoundingClientRect().width,
            iconSize:icon.getBoundingClientRect().width,
            end:effect.getComputedTiming().endTime,
            highlight:getComputedStyle(el).webkitTapHighlightColor
        };
    },{once:true}));
    if (mobile) await spot.tap(); else await spot.click();
    const cleanup = await page.evaluate(()=>window.cleanup);
    assert.equal(cleanup.glints,2);
    assert.ok(cleanup.size<=cleanup.iconSize+.01 && cleanup.end<=300);
    assert.equal(cleanup.highlight,'rgba(0, 0, 0, 0)');
    await spot.waitFor({state:'detached',timeout:1500});
    assert.equal(await page.locator('body').getAttribute('data-page'),'home');
    await page.waitForSelector('.hamster[data-action="scratch"]',{timeout:7000});
    const box = await pet.boundingBox();
    const point=[box.x+box.width/2,box.y+box.height/2];
    if (mobile) await page.touchscreen.tap(...point);
    else await page.mouse.click(...point);
    await page.waitForSelector('.hamster[data-action="kick"]',{timeout:1000});
    await page.waitForSelector('.hamster[data-action="flip"]',{timeout:4000});
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',mobile?'touch':'mouse','all actions and interruption');
}

async function checkSchedule(browser,url) {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    // A fixed mid-point draw produces a 14s trip and the median 6.5625s rest.
    await page.addInitScript(()=>{ Math.random=()=>.5; });
    await page.goto(url);
    const pet=page.locator('.hamster');
    await pet.waitFor({state:'visible'});
    await page.evaluate(()=>location.hash='writings');
    await page.waitForSelector('body[data-page="writings"] .camera:not(.panning)');
    assert.ok(!await pet.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return r.right>0 && r.left<innerWidth && r.bottom>0 && r.top<innerHeight;
    }),'pet left the phone viewport');
    const start = await pet.evaluate(el=>getComputedStyle(el).transform);
    await page.waitForTimeout(450);
    assert.notEqual(await pet.evaluate(el=>getComputedStyle(el).transform),start,'walks offscreen');
    const result = await pet.evaluate(async el=>{
        let duration=0;
        for(let i=0;i<20;i++) {
            const move=el.getAnimations().find(a=>a.effect.getKeyframes().length>2);
            if (!move) break;
            duration+=move.effect.getTiming().duration;
            for(const a of el.getAnimations({subtree:true})) a.finish();
            await new Promise(resolve=>setTimeout(resolve,75));
        }
        return duration;
    });
    assert.equal(result,14000);
    await page.waitForFunction(()=>document.querySelector('.hamster img').getAnimations()
        .some(a=>a.effect.getTiming().duration===6562.5),null,{timeout:2500});
    const state=()=>pet.evaluate(el=>[getComputedStyle(el).transform,el.dataset.action,
        el.querySelector('img').getAnimations()[0]?.currentTime]);
    const before=await state();
    await page.waitForTimeout(400);
    const away=await state();
    assert.ok(away[2]>before[2]+300,'offscreen rest progresses');
    await page.evaluate(()=>location.hash='home');
    await page.waitForSelector('body[data-page="home"] .camera:not(.panning)');
    const back=await state();
    assert.deepEqual(back.slice(0,2),before.slice(0,2),'same position and pose after round trip');
    assert.ok(back[2]>away[2]+800,'camera travel counts toward rest');
    await page.close();
    console.log('PASS timed walk, weighted rest and round trip');
}

async function checkContext(browser,url) {
    for(const route of ['home','doodles','draw','writings/the-carousel']) {
        const investigate=route==='home'||route==='doodles';
        const page=await browser.newPage({viewport:investigate ?
            {width:1280,height:800} : {width:390,height:844}});
        await page.route('**/rest/v1/doodles*',route=>route.fulfill({json:[]}));
        await page.addInitScript(()=>{Math.random=()=>.6});
        await page.goto(url+'#'+route);
        const pet=page.locator('.hamster');
        await pet.waitFor({state:'visible',timeout:6000});
        if (investigate) {
            // Make the next leg head towards the pencil or a newly pinned sketch.
            await pet.evaluate(el=>{
                const turns=[.995,.995,.995];
                Math.random=()=>turns.shift() ?? .01;
                if(document.body.dataset.page==='doodles'){
                    const element=document.createElement('div');
                    element.style.cssText='position:absolute;left:45%;top:45%;width:10%;height:10%';
                    document.querySelector('.paper-doodles').append(element);
                    document.dispatchEvent(new CustomEvent('doodle-pinned',{detail:{element}}));
                }
            });
            for(let i=0;i<2;i++){
                await pet.evaluate(el=>{
                    for(const a of el.getAnimations({subtree:true})) a.finish();
                });
                await page.waitForTimeout(300);
            }
            await page.waitForSelector('.hamster[data-action="sniff"]',{timeout:2200});
        } else {
            assert.ok(await pet.evaluate(el=>{
                const area=document.querySelector('.station.active,.paper-writings.active');
                const scale=parseFloat(getComputedStyle(document.querySelector('.paper-home')).width)/560;
                const footprint=parseFloat(getComputedStyle(area).getPropertyValue('--note-scale'))||1;
                const path=el.getAnimations().find(a=>a.effect.getKeyframes().length>2);
                return path.effect.getKeyframes().every(f=>{
                    const m=new DOMMatrix(f.transform);
                    return Math.abs((m.e+40)*scale-area.offsetLeft)>area.offsetWidth*footprint/2 ||
                        Math.abs((m.f+40)*scale-area.offsetTop)>area.offsetHeight*footprint/2;
                });
            }), 'walk avoids '+route);
        }
        console.log('PASS contextual walk',route);
        await page.close();
    }
}

async function checkFallbacks(browser, url) {
    await checkContext(browser,url);
    await checkSchedule(browser,url);
    await Promise.all([false,true].map(mobile=>checkActions(browser,url,mobile)));
    for (const mobile of [false,true]) await checkKicks(browser,url,mobile);
    for (const mode of ['reduced motion', 'missing sprite', 'resize']) {
        const page = await browser.newPage({
            reducedMotion: mode === 'reduced motion' ? 'reduce' : 'no-preference'
        });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const pet = page.locator('.hamster');
        if (mode === 'missing sprite') await page.route('**/hamster.webp', route => route.abort());
        await page.goto(url);
        if (mode === 'resize') {
            await pet.waitFor({state:'visible',timeout:5000});
            await page.setViewportSize({width:360,height:740});
            await page.waitForFunction(() => document.querySelector('.hamster')?.getBoundingClientRect().width < 50);
            const box = await pet.boundingBox();
            assert.ok(Math.abs(box.width-80*360*.00158)<.01);
            await page.emulateMedia({reducedMotion:'reduce'});
        } else {
            await page.waitForSelector('.camera:not(.entering):not(.preparing)');
            await page.waitForTimeout(800);
            const requests = await page.evaluate(() => performance.getEntriesByType('resource')
                .filter(e=>e.name.includes('/hamster.')).length);
            assert.equal(requests, mode === 'reduced motion' ? 0 : 2);
        }
        await pet.waitFor({state:'hidden',timeout:1000});
        await page.locator('.hotspot.notebook').click();
        await page.waitForSelector('body[data-page="writings"]',{timeout:2000});
        assert.deepEqual(errors,[]);
        await page.close();
        console.log('PASS',mode);
    }
}

async function run() {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    if (process.argv.includes('--serve')) { console.log(url); return; }
    const browser = await chromium.launch({channel:'chrome'});
    try {
        if (process.argv.includes('--checks-only')) return await checkFallbacks(browser,url);
        const results = {};
        for (let i=0; i<rounds; i++) for (const mobile of [false,true]) {
            for (const enabled of i%2 === 0 ? [true,false] : [false,true]) {
                const label = (mobile?'mobile':'desktop') + (enabled?' on':' off');
                const sample = await trial(browser,url,mobile,enabled);
                (results[label] ||= []).push(sample);
                console.log(label, JSON.stringify(sample));
            }
        }
        console.log('Median by configuration (4.1 seconds after zoom)');
        const table = {};
        for (const [label,rows] of Object.entries(results)) {
            table[label] = {};
            for (const key of Object.keys(rows[0])) {
                const sorted = rows.map(r=>r[key]).sort((a,b)=>a-b);
                table[label][key] = +sorted[Math.floor(sorted.length/2)].toFixed(2);
            }
        }
        console.table(table);
        await checkFallbacks(browser,url);
    } finally { await browser.close(); server.close(); }
}
module.exports = {trial,server,checkFallbacks};
if (require.main === module) run().catch(e=>{server.close();console.error(e);process.exitCode=1});
