// Run with Playwright installed: node tests/home-motion.cjs (uses Chrome).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

async function check(browser, mode) {
    const page = await browser.newPage({
        viewport: mode === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 900 },
        reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference'
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const gate = Promise.withResolvers();
    const delayed = { desk: 'oak.webp', font: '.ttf' }[mode] || 'me.webp';
    await page.route('**/*', route => {
        const { origin, pathname } = new URL(route.request().url());
        if (origin !== 'http://home.test' || !/^\/(index\.html|me\.webp|assets\/(desk-models\.js|oak\.webp|fonts\/HarryHand-Regular\.ttf))$/.test(pathname))
            return route.fulfill({ status: 204 });
        const serve = () => route.fulfill({ path: path.join(__dirname, '..', pathname) });
        if (pathname.endsWith('oak.webp') && mode === 'failure') return route.abort();
        if (pathname.endsWith(delayed) && mode !== 'failure') return gate.promise.then(serve);
        return serve();
    });
    await page.addInitScript(() => {
        window.starts = 0;
        document.addEventListener('animationstart', e => {
            if (e.animationName === 'arrive') window.starts++;
        });
    });
    await page.goto('http://home.test/index.html' + (mode === 'deep' ? '#projects' : ''), { waitUntil: 'domcontentloaded' });
    const camera = page.locator('.camera');
    const zoom = ['desktop', 'mobile', 'desk', 'font'].includes(mode);
    await page.waitForTimeout(mode === 'timeout' ? 3200 : 350);
    assert.equal(await page.evaluate(() => window.starts), 0, mode + ' started before ' + delayed + ' loaded');
    if (zoom) assert.equal(await camera.isVisible(), false, 'partial scene visible');
    if (mode === 'interrupt') await page.evaluate(() => location.hash = 'projects');
    if (mode === 'interrupt' || mode === 'deep') await page.waitForSelector('body[data-page="projects"]');
    gate.resolve();
    if (zoom) {
        await page.waitForFunction(() => window.starts === 1, null, { timeout: 4000 });
        const lighting = await page.evaluate(() => {
            const light = document.querySelector('.desk-light');
            const rect = light.getBoundingClientRect();
            return !light.closest('.camera') && rect.width === innerWidth && rect.height === innerHeight &&
                getComputedStyle(light).backgroundImage !== 'none' &&
                getComputedStyle(document.querySelector('.desktop'),'::before').backgroundImage === 'none';
        });
        assert.ok(lighting, 'vignette must cover the viewport throughout the zoom');
    }
    await page.waitForSelector('.camera:not(.entering):not(.panning):visible', { timeout: 4000 });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.starts), Number(zoom));
    assert.equal(await camera.evaluate(el => getComputedStyle(el).transform), 'none');
    if (mode === 'desktop' || mode === 'reduced') {
        const geometry = () => page.locator('.hotspot[data-label], .linkedin svg').evaluateAll(nodes =>
            nodes.map(el => {
                const mark = getComputedStyle(el, '::after');
                return [el.getBoundingClientRect().toJSON(), mark.content, mark.left, mark.top, mark.transform];
            }));
        const before = await geometry();
        for (const name of ['linkedin', 'apple', 'notebook', 'cat', 'card', 'bird']) {
            await page.locator('.hotspot.' + name).hover({ timeout: 2000 });
            await page.waitForTimeout(350);
            assert.deepEqual(await geometry(), before, name + ' moved on hover');
            assert.ok(await page.locator('#cursorLabel.visible').isVisible());
        }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS', mode);
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
        for (const mode of ['desktop', 'mobile', 'desk', 'font', 'reduced', 'deep', 'interrupt', 'failure', 'timeout'])
            await check(browser, mode);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
