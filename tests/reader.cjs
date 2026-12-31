const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {createServer} = require('../oak-preview/server.cjs');

async function check(browser, origin, width, height, reduce) {
    const page = await browser.newPage({
        viewport:{width,height}, reducedMotion:reduce ? 'reduce' : 'no-preference',
        hasTouch:width < 700, isMobile:width < 700
    });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/surveiled.html', route => route.fulfill({status:503}), {times:1});
    await page.goto(origin+'/?hamster=off#writings');
    const sheet = page.locator('.paper-writings .sheet');
    const back = page.locator('[data-essay-back]');
    for (const slug of ['surveiled','the-carousel','liking-something-essay','i-will-be-goop']) {
        await page.locator('#writings-list [data-essay="'+slug+'"]').click();
        if (slug==='surveiled') await page.locator('#essay-body [data-essay]').click();
        await page.waitForSelector('#essay-body p');
        await page.evaluate(() => Promise.all(document.querySelector('.paper-writings').getAnimations().map(a=>a.finished)));
        const r = await sheet.boundingBox();
        assert.ok(r.x>=0 && r.y>=0 && r.x+r.width<=width && r.y+r.height<=height);
        const [overflow,scroll] = await sheet.evaluate(el => [el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
        assert.ok(overflow<=1);
        const y = (await back.boundingBox()).y;
        if (scroll>100) {
            await page.keyboard.press('PageDown');
            await page.waitForFunction(() => document.querySelector('.paper-writings .sheet').scrollTop>10);
            await sheet.evaluate(el => el.scrollTop=el.scrollHeight);
            assert.ok(Math.abs((await back.boundingBox()).y-y)<1);
        }
        await back.click();
        await page.waitForURL('**#writings');
        assert.equal(await page.locator('body.reading').count(),0);
    }
    await page.goForward();
    await page.waitForSelector('#essay-body p');
    await page.locator('#writings-essay [data-pan=home]').click();
    assert.equal(await page.locator('body.reading').count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Reader passed',width,height);
}

(async () => {
    const browser=await chromium.launch({channel:'chrome'});
    const server=createServer();
    try {
        await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
        const origin='http://127.0.0.1:'+server.address().port;
        await Promise.all([[1280,844,false],[390,844,true],[667,375,true],[320,568,true]]
            .map(profile => check(browser,origin,...profile)));
    } finally {
        await browser.close();
        server.close();
    }
})();
