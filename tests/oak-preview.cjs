// node tests/oak-preview.cjs [--geometry-only] [--performance-only]
// Chrome + Playwright. Use ROUNDS=3 for repeated performance samples.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createServer } = require('../oak-preview/server.cjs');
const { trial,checkFallbacks } = require('./hamster-performance.cjs');

const layout = {"home":[0,0,-1.5],"writings":[-665,-416,-2.1],"ios":[674,-408,2.4],"projects":[-672,408,1.7],"poker":[667,416,-2.2],"doodles":[10,820,1.1]};
const profiles = [];
// Desktop zoom changes CSS viewport dimensions and DPR together at fixed display size.
for (const zoom of [.8,1,1.25,1.5]) {
    profiles.push({label:'desktop '+Math.round(zoom*100)+'%', context:{
        viewport:{width:Math.round(1440/zoom),height:Math.round(900/zoom)},deviceScaleFactor:zoom
    }});
}
for (const pinch of [1,1.5]) {
    profiles.push({label:'mobile '+pinch*100+'%',pinch,mobile:true,context:{
        viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3
    }});
}

async function geometry(browser,url) {
    const summary = [];
    let reference;
    for (const profile of [...profiles,
        {label:'tablet',context:{viewport:{width:768,height:1024}}},
        {label:'compact phone',context:{viewport:{width:320,height:568},isMobile:true,hasTouch:true}}]) {
        const page = await browser.newPage({...profile.context,reducedMotion:'reduce'});
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url);
        if (profile.pinch) await (await page.context().newCDPSession(page))
            .send('Emulation.setPageScaleFactor',{pageScaleFactor:profile.pinch});
        let minGap=Infinity, drift=0, paperWidth;
        for (const name of Object.keys(layout)) {
            await page.evaluate(route => { location.hash = route; },name);
            await page.waitForSelector('body[data-page="'+name+'"]',{timeout:3000});
            const {papers,w,h,scale} = await page.evaluate(() => ({
                w:innerWidth,h:innerHeight,scale:visualViewport.scale,
                papers:Array.from(document.querySelectorAll('.world .paper'),el=>{
                    const r=el.getBoundingClientRect();
                    return {name:el.className.match(/paper-(\w+)/)[1],x:r.x+r.width/2,y:r.y+r.height/2,
                        left:r.left,top:r.top,right:r.right,bottom:r.bottom,
                        width:parseFloat(getComputedStyle(el).width),height:parseFloat(getComputedStyle(el).height)};
                })
            }));
            assert.equal(papers.length,6);
            assert.equal(await page.locator('.world .paper.active > :not([inert])').count(),1);
            assert.ok(await page.locator('.paper-'+name+'.active > :not([inert])').isVisible());
            assert.ok(Math.abs(scale-(profile.pinch||1))<.01);
            const active = papers.find(p=>p.name===name);
            const unit = active.width/560;
            paperWidth = active.width;
            assert.ok(active.left>=0 && active.top>=0 && active.right<=w && active.bottom<=h,profile.label+' cropped '+name);
            const gaps=[];
            for (const [i,p] of papers.entries()) {
                const [x,y]=layout[p.name], [ax,ay]=layout[name];
                assert.ok(Math.hypot((p.x-w/2)/unit-x+ax,(p.y-h/2)/unit-y+ay)<.25,profile.label+' '+name+' '+p.name);
                assert.ok(Math.abs(p.height/unit-700)<.1);
                for (const q of papers.slice(i+1)) {
                    // Conservative clearance between the rotated sheets' bounding boxes.
                    const dx=Math.max(p.left-q.right,q.left-p.right,0);
                    const dy=Math.max(p.top-q.bottom,q.top-p.bottom,0);
                    const gap=Math.hypot(dx,dy)/unit;
                    minGap=Math.min(minGap,gap);
                    gaps.push(gap);
                }
            }
            reference ||= gaps;
            drift=Math.max(drift,...gaps.map((gap,i)=>Math.abs(gap-reference[i])));
        }
        assert.ok(minGap>60 && drift<.25,JSON.stringify({profile,minGap,drift}));
        assert.deepEqual(errors,[]);
        summary.push({profile:profile.label,width:paperWidth,minGap:+minGap.toFixed(2),maxDrift:+drift.toFixed(3)});
        await page.close();
    }
    console.table(summary);
}

async function serve(server) {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    return 'http://127.0.0.1:'+server.address().port+'/';
}
(async()=>{
    const oak=createServer();
    const browser=await chromium.launch({channel:'chrome'});
    try {
        const url=await serve(oak);
        if (!process.argv.includes('--performance-only')) await geometry(browser,url);
        if (process.argv.includes('--geometry-only')) return;
        const rows=[];
        for(let i=0;i<Number(process.env.ROUNDS||1);i++) for(const profile of profiles) {
            const variants=[['oak off',url,false],['oak on',url,true]];
            if(i%2) variants.reverse();
            for(const [variant,site,pet] of variants) {
                const sample=await trial(browser,site,profile.mobile,pet,profile);
                const row={profile:profile.label,variant};
                for(const [key,value] of Object.entries(sample)) row[key]=+value.toFixed(2);
                rows.push(row);
                console.log(JSON.stringify(row));
            }
        }
        console.table(rows);
        await checkFallbacks(browser,url);
    } finally { await browser.close(); oak.close();  }
})().catch(e=>{console.error(e);process.exitCode=1});
