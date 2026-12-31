const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {createServer} = require('../oak-preview/server.cjs');

async function check(browser, origin, width, height, touch, reduce) {
    const page = await browser.newPage({
        viewport:{width,height}, isMobile:touch, hasTouch:touch,
        deviceScaleFactor:touch ? 2 : 1, reducedMotion:reduce ? 'reduce' : 'no-preference'
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let fail = true;
    await page.route('**/*', route => {
        const req = route.request();
        if (!req.url().startsWith(origin+'/')) return route.abort();
        if (fail && req.method()==='POST') return route.fulfill({status:503});
        return route.continue();
    });
    const press = selector => touch ? page.tap(selector) : page.click(selector);
    await page.goto(origin+'/#doodles');
    await page.waitForSelector('.board-empty, .doodle');
    const ratio = () => page.evaluate(() => {
        const note = document.querySelector('.note');
        const sheet = document.querySelector('.paper-doodles');
        // Compare the sides, excluding the extra width of the rotated corners.
        function side(el) {
            const m = new DOMMatrix(getComputedStyle(el).transform);
            const aspect = el.offsetHeight/el.offsetWidth;
            return el.getBoundingClientRect().width / (Math.abs(m.a) + aspect*Math.abs(m.c));
        }
        return side(note)/side(sheet);
    });
    assert.ok(Math.abs(await ratio() - 3/8.5)<.001);
    const before = await page.locator('.doodle').count();
    await press(before ? '#add-doodle' : '.board-empty');
    await page.waitForURL('**/#draw');
    const settle = () => page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await Promise.all(document.querySelector('.world').getAnimations().map(a => a.finished));
    });
    await settle();
    assert.ok(Math.abs(await ratio() - 3/8.5)<.001);
    const bounds = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const box = rect('.station');
        return [box.left, box.top, innerWidth-box.right, innerHeight-box.bottom,
            box.left-rect('.paper-doodles').right,box.top-rect('.paper-poker').bottom];
    });
    assert.ok(Math.min(...bounds)>=0, JSON.stringify({width,height,bounds}));
    assert.ok(await page.isHidden('#done-btn'));
    assert.ok(await page.isHidden('#draw-name'));
    assert.ok(await page.isHidden('#pin-btn'));
    await press('[aria-label="blue"]');
    const r = await page.locator('canvas#draw-canvas').boundingBox();
    assert.ok(r.width >= 240 && r.width <= 365, 'usable drawing size');
    const x = Math.round(r.x+r.width*.3), y = Math.round(r.y+r.height*.35);
    if (touch) {
        const session = await page.context().newCDPSession(page);
        for (const [type,touchPoints] of [['touchStart',[{x,y}]],['touchMove',[{x:x+55,y:y+40}]],['touchEnd',[]]]) {
            await session.send('Input.dispatchTouchEvent',{type,touchPoints});
        }
    } else {
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x+55,y+40,{steps:10});
        await page.mouse.up();
    }
    await page.waitForSelector('#undo-btn');
    const sketch = () => page.evaluate(() => strokes);
    const first = await sketch();
    assert.equal(first.length,1);
    assert.equal(first[0].c,'#3a6ea8');
    assert.ok(first[0].p.length>1);
    await press('#draw-canvas');
    await press('#undo-btn');
    assert.deepEqual(await sketch(), first);
    await press('#done-btn');
    assert.ok(await page.isHidden('#swatches'));
    assert.ok(await page.isVisible('#draw-name'));
    assert.deepEqual(await page.locator('#draw-canvas').boundingBox(),r);
    await page.mouse.click(x,y);
    assert.deepEqual(await sketch(),first);
    if (!reduce) await page.fill('#draw-name','local test');
    if (touch) await press('#edit-btn');
    else await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#pin-btn'));
    await press('#draw-canvas');
    await press('#undo-btn');
    assert.deepEqual(await sketch(),first);
    if (touch) await press('#cancel-btn');
    else await page.keyboard.press('Escape');
    await page.waitForURL('**/#doodles');
    await settle();
    assert.equal(await page.locator('.tumbling').count(),0);
    await page.goForward();
    await settle();
    assert.deepEqual(await sketch(),first);
    await press('#done-btn');
    assert.equal(await page.inputValue('#draw-name'),reduce ? '' : 'local test');
    await press('#pin-btn');
    await page.waitForSelector('#draw-error:not(:empty)');
    assert.match(await page.innerText('#draw-error'), /try again/);
    assert.deepEqual(await sketch(),first);
    assert.ok(await page.isVisible('#edit-btn'));
    fail = false;
    const post = page.waitForRequest(req => req.method()==='POST');
    await press('#pin-btn');
    await page.waitForURL('**/#doodles');
    await settle();
    assert.equal((await post).postDataJSON().name,reduce ? null : 'local test');
    assert.equal(await page.locator('.doodle').count(),before+1);
    assert.deepEqual(await sketch(),[]);
    await page.goto(origin+'/#draw');
    await page.reload();
    await page.waitForTimeout(850);
    await press('#cancel-btn');
    await page.waitForURL('**/#doodles');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width,height,'passed');
}

(async () => {
    const server = createServer();
    const browser = await chromium.launch({channel:'chrome'});
    try {
        await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
        const origin = 'http://127.0.0.1:'+server.address().port;
        for (const profile of [[1280,800,false,false],[390,844,true,false],[320,568,true,true],[667,375,true,true]]) {
            await check(browser,origin,...profile);
        }
    } finally {
        await browser.close();
        server.close();
    }
})();
