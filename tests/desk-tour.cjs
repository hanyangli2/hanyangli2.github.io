const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {createServer} = require('../oak-preview/server.cjs');

async function tour(browser, url, width, height, mobile, reduce) {
    const page = await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
        reducedMotion:reduce?'reduce':'no-preference'});
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const tap = (x,y) => mobile ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
    const hit = async selector => {
        const r=await page.locator(selector).boundingBox();
        await tap(r.x+r.width/2,r.y+r.height/2);
    };
    async function arrived(name) {
        await page.waitForSelector('body[data-page="'+name+'"] .camera:not(.panning,.entering,.preparing)');
        assert.equal(await page.locator('.tumbling').count(),0);
    }
    async function wood() {
        const xy = await page.evaluate(()=>{
            for(let y=6;y<innerHeight;y+=24) for(let x=6;x<innerWidth;x+=24){
                if(document.elementFromPoint(x,y)?.matches('.desktop,.room'))return [x,y];
            }
        });
        assert.ok(xy,'visible wood');
        await tap(...xy);
    }
    await page.goto(url+'?hamster=off');
    await arrived('home');
    if(width===390){
        await hit('#add-doodle');
        await arrived('draw');
        await page.goBack();
        await arrived('home');
    }
    if(!mobile){
        await tap(100,130);
        await arrived('writings');
        await page.goBack();
        await arrived('home');
    }
    await wood();
    await arrived('overview');
    const rects=await page.locator('.paper,.station').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
    for(const r of rects){
        assert.ok(r.left>=0 && r.top>=0 && r.bottom<=height && r.right<=width,JSON.stringify(r));
    }
    await wood();
    await arrived('home');
    await wood();
    await arrived('overview');
    await hit('.paper-writings');
    await arrived('writings');
    await page.click('[data-essay="the-carousel"]');
    await page.waitForSelector('#essay-body p');
    await wood();
    await arrived('overview');
    assert.equal(await page.locator('body.reading').count(),0);
    await hit('.paper-home');
    await arrived('home');
    await hit('desk-pencil');
    await arrived('draw');
    await hit('#draw-canvas');
    await hit('#done-btn');
    // Mimic a false positive. Nothing should be posted or lost on exit.
    await page.evaluate(()=>{guardScore=async()=>1;});
    await hit('#pin-btn');
    await page.waitForSelector('.penance.open');
    if (reduce) await page.waitForSelector('.penance-line.show');
    await hit('#penance-exit');
    await page.waitForSelector('#done-btn');
    assert.equal(await page.evaluate(()=>strokes.length),1);
    assert.equal(await page.locator('.penance.open').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS desk tour',width,height);
    await page.close();
}

(async()=>{
    const server=createServer();
    const browser=await chromium.launch({channel:'chrome'});
    try {
        await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
        for(const cfg of [[1280,820,false,false],[390,844,true,false],[320,568,true,true],[667,375,true,true]]) {
            await tour(browser,'http://127.0.0.1:'+server.address().port+'/',...cfg);
        }
    } finally {await browser.close();server.close();}
})();
