// Rows 0–23 walk clockwise from east. The last six rows are special poses.
(async () => {
    const world = document.querySelector('.world');
    const camera = document.querySelector('.camera');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const sprite = new Image();
    sprite.src = 'assets/hamster.webp';
    try { await sprite.decode(); } catch { return; }
    if (!sprite.animate) return;

    // Keep the paper underneath scrollable. Only a tap on the animal is intercepted.
    const pet = document.createElement('div');
    const body = document.createElement('div');
    const shadow = document.createElement('div');
    pet.className = 'hamster';
    pet.setAttribute('aria-hidden', 'true');
    pet.style.cssText = 'position:absolute;left:0;top:0;z-index:3;pointer-events:none';
    body.style.cssText = 'position:absolute;inset:0;overflow:hidden;contain:strict';
    shadow.style.cssText = 'position:absolute;inset:42% 10% 6%;background:radial-gradient(ellipse,#32140088,transparent 70%);opacity:0';
    sprite.style.cssText = 'display:block;width:1100%;max-width:none;height:3000%';
    body.append(sprite);
    pet.append(shadow,body);
    // Model everything in unscaled desk units. The camera moves the parent
    // and resizing only rescales this plane, never resetting a trip or nap.
    const plane = document.createElement('div');
    plane.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;z-index:3';
    plane.append(pet);
    world.append(plane);
    const size = 80;
    pet.style.width = pet.style.height = size+'px';
    let unit, desk, centers, quiet;
    function quietArea() {
        const area = document.body.classList.contains('reading') ? world.querySelector('.paper-writings') :
            document.body.dataset.page==='draw' ? world.querySelector('.station') : null;
        const scale = area ? parseFloat(getComputedStyle(area).getPropertyValue('--note-scale')) || 1 : 1;
        quiet = area && {
            x:area.offsetLeft/unit, y:area.offsetTop/unit,
            w:area.offsetWidth*scale/(2*unit)+52, h:area.offsetHeight*scale/(2*unit)+52
        };
    }
    function resize() {
        unit = parseFloat(getComputedStyle(world.querySelector('.paper')).width)/560;
        plane.style.transform = 'scale('+unit+')';
        // Reach the outermost wood visible from every paper, even on wide screens.
        const papers = [...world.querySelectorAll('.paper')];
        const xs = papers.map(p=>p.offsetLeft/unit), ys = papers.map(p=>p.offsetTop/unit);
        centers = xs.map((x,i)=>({x,y:ys[i],paper:papers[i],
            angle:parseFloat(getComputedStyle(papers[i]).getPropertyValue('--angle'))*Math.PI/180}));
        const mx = Math.max(340,innerWidth/(2*unit)), my = Math.max(410,innerHeight/(2*unit));
        const station = world.querySelector('.station');
        desk = {left:Math.min(...xs)-mx,right:Math.max(...xs,station.offsetLeft/unit)+mx,
            top:Math.min(...ys)-my,bottom:Math.max(...ys,station.offsetTop/unit)+my};
        quietArea();
    }
    resize();
    window.addEventListener('resize',resize);

    const tau = 2*Math.PI;
    const random = (lo,hi) => lo + Math.random()*(hi-lo);
    const clamp = (x,lo,hi) => Math.max(lo,Math.min(x,hi));
    const turn = angle => Math.atan2(Math.sin(angle),Math.cos(angle));
    const bearing = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
    const distance = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);
    const mix = (a,b,t) => ({x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t});
    let pos, heading;
    const position = p => 'translate(' + (p.x-size/2) + 'px,' + (p.y-size/2) + 'px)';
    function tile(row,col) {
        return {transform:'translate(' + (-col*size) + 'px,' + (-row*size) + 'px)', easing:'steps(1,end)'};
    }
    const frame = (col, angle=heading) => tile((Math.round(angle*24/tau)%24+24)%24,col);
    const preview = ['localhost','127.0.0.1'].includes(location.hostname)
        ? new URLSearchParams(location.search).get('hamster') : null;
    const demo = preview === 'showcase' || preview === 'cleanup';
    const showcases = ['rest','scratch','flip','carrot','poop','nibble'];
    let demoIndex = preview === 'cleanup' ? showcases.indexOf('poop') : 0;

    // Keep each Bézier leg on one side of the reading or drawing area.
    // Re-evaluate the nearest side on the next leg to round the corners.
    function skirt(point, from) {
        if (!quiet) return point;
        const dx=from.x-quiet.x, dy=from.y-quiet.y;
        const axis=Math.abs(dx)-quiet.w > Math.abs(dy)-quiet.h ? 'x' : 'y';
        const sign=from[axis]<quiet[axis] ? -1 : 1;
        const radius=axis==='x' ? quiet.w : quiet.h;
        point[axis]=quiet[axis]+sign*Math.max(radius,sign*(point[axis]-quiet[axis]));
        return point;
    }

    let pinned, nextSniff=0;
    document.addEventListener('doodle-pinned',e=>{
        pinned={element:e.detail.element, expires:performance.now()+24000};
    });

    // Interest depends on proximity. Never warp across the table to a new pin.
    function curiosity(dest, budget) {
        if (quiet || performance.now()<nextSniff) return;
        if (pinned && performance.now()<pinned.expires && pinned.element.isConnected &&
            document.body.dataset.page==='doodles' && !camera.matches('.panning,.tumbling')) {
            const r=pinned.element.getBoundingClientRect(), origin=world.getBoundingClientRect();
            const target={x:(r.left+r.width/2-origin.x)/unit,y:(r.top+r.height/2-origin.y)/unit};
            const board=centers.find(c=>c.paper.classList.contains('paper-doodles'));
            const d=distance(pos,target);
            if (Math.abs(target.y-board.y)<260 && d>90 && d<Math.min(360,budget)) {
                const stop=mix(target,pos,Math.min(.65,(r.width/(2*unit)+34)/d));
                const element=pinned.element;
                pinned=null;
                return {stop, angle:bearing(stop,target), element};
            }
        }
        // Approach the pencil from the wood above it, along its 3.2° slant.
        const x=clamp(dest.x,-146,181);
        const stop={x,y:-374+(x-28)*Math.tan(3.2*Math.PI/180)-41};
        if (distance(dest,stop)<130 && distance(pos,stop)>size &&
            distance(pos,stop)<=budget && Math.random()<.4)
            return {stop,angle:Math.PI/2};
    }
    // Project a proposed stopping point into each sheet's local coordinates.
    // Snap the final few steps to a real edge only if one is nearby.
    function nearestEdge(point, outsideOnly=false) {
        let best;
        for (const c of centers) {
            const cos = Math.cos(c.angle), sin = Math.sin(c.angle);
            const x = (point.x-c.x)*cos+(point.y-c.y)*sin;
            const y = (point.y-c.y)*cos-(point.x-c.x)*sin;
            for (const side of [-1,1]) {
                for (const vertical of [true,false]) {
                    const outside = outsideOnly || side*(vertical ? x : y) > (vertical ? 280 : 350);
                    const offset = outside ? 29 : -29;
                    const u = vertical ? side*(280+offset) : clamp(x,-250,250);
                    const v = vertical ? clamp(y,-320,320) : side*(350+offset);
                    const dest = {x:c.x+u*cos-v*sin,y:c.y+u*sin+v*cos};
                    const d = distance(dest,point);
                    const normal = (vertical ? 0 : Math.PI/2)+(side<0 ? Math.PI : 0);
                    if (!best || d<best.d) best={
                        dest,d,angle:c.angle+normal+(outside ? Math.PI : 0),
                        paper:c.paper,vertical,side,
                        x:vertical ? 280+side*280 : u+280,
                        y:vertical ? v+350 : 350+side*350
                    };
                }
            }
        }
        return best;
    }

    const bites = new WeakMap();
    let nextBite = 0;
    function canBite(edge) {
        const marks = bites.get(edge.paper) || [];
        return edge.d < 6 && marks.length < 2 && (demo || performance.now() >= nextBite) &&
            marks.every(mark=>distance(mark,edge)>40);
    }

    function takeBite(edge) {
        if (!canBite(edge)) return;
        const marks = bites.get(edge.paper) || [];
        marks.push(edge);
        bites.set(edge.paper,marks);
        nextBite = performance.now()+90000;

        // Clip the actual paper, including its ink, in local sheet coordinates.
        // The oversized outer contour keeps the existing shadow and lifted corner.
        const points = ['-20% -20%','120% -20%','120% 120%','-20% 120%','-20% -20%'];
        for (const mark of marks) {
            const tooth = (along,depth) => {
                const inward = -depth*mark.side;
                const x = mark.x+(mark.vertical ? inward : along);
                const y = mark.y+(mark.vertical ? along : inward);
                return (100*x/560)+'% '+(100*y/700)+'%';
            };
            // Three small scallops, 20 units across and at most 7 deep.
            const outline = [[-10,-2],[-10,1],[-9,3],[-7,4],[-5,4],[-4,3],
                [-3,6],[-1,7],[1,7],[3,6],[4,4],[6,5],[8,4],[10,2],[10,-2]];
            for (const [along,depth] of outline) points.push(tooth(along,depth));
            points.push(tooth(-10,-2),points[0]);
        }
        edge.paper.style.clipPath = 'polygon(evenodd,'+points.join(',')+')';
    }

    function chooseAction(roll=Math.random()) {
        if (demo) return showcases[demoIndex++ % showcases.length];
        if (roll < .01) return 'poop';
        if (roll < .15) return 'carrot';
        if (roll < .22) return 'flip';
        if (roll < .26 && canBite(nearestEdge(pos))) return 'nibble';
        if (roll < .50) return 'scratch';
        return 'rest';
    }

    // A separate world object stays behind when he walks away. Keep its
    // coordinates in desk units so the paper and the button resize together.
    function leavePoop() {
        if (world.querySelector('.hamster-poop')) return;
        const spot = document.createElement('button');
        spot.type = 'button';
        spot.className = 'hamster-poop';
        spot.setAttribute('aria-label','Clean up hamster poop');
        // The projected ground is 7.6 units below the pet center and 4.5
        // below the coil center. Only the touch target stays fixed in CSS pixels.
        const x = pos.x-size*.58, y = pos.y+3.1;
        spot.style.cssText = 'position:absolute;display:grid;place-items:center;z-index:4;width:36px;height:36px;transform:translate(-50%,-50%);border:0;background:none;padding:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent';
        spot.style.left = 'calc('+x+' * var(--unit))';
        spot.style.top = 'calc('+y+' * var(--unit))';
        const icon = document.createElement('desk-spiral');
        icon.style.cssText='display:block;width:calc(26 * var(--unit));height:calc(26 * var(--unit))';
        icon.setAttribute('aria-hidden','true');
        spot.append(icon);
        world.append(spot);
        // Keep an off-screen button out of keyboard navigation during desk pans.
        const visibility = new IntersectionObserver(([entry])=>{
            spot.tabIndex = entry.isIntersecting ? 0 : -1;
        });
        spot.tabIndex = -1;
        visibility.observe(spot);
        icon.animate([{opacity:0,transform:'scale(.65)'},{opacity:1,transform:'none'}],
            {duration:180,easing:'ease-out'});
        spot.addEventListener('click',()=>{
            visibility.disconnect();
            spot.style.pointerEvents = 'none';
            spot.tabIndex = -1;
            if (motion.matches) return spot.remove();
            icon.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(.36)'}],
                {duration:135,fill:'forwards',easing:'ease-in'});

            // A pair of short glints inside the original footprint. The larger
            // invisible tap target stays independent of the visible artwork.
            const glints = document.createElementNS('http://www.w3.org/2000/svg','svg');
            glints.setAttribute('viewBox','0 0 26 26');
            glints.setAttribute('aria-hidden','true');
            glints.style.cssText='position:absolute;width:calc(26 * var(--unit));height:auto;overflow:hidden';
            glints.innerHTML = `<path fill="#ac7936" d="M10 9 Q10.5 13.5 14 14 Q10.5 14.5 10 19 Q9.5 14.5 6 14 Q9.5 13.5 10 9Z"/>
                <path fill="#cc9a50" d="M18 6 Q18.3 8.7 20.5 9 Q18.3 9.3 18 12 Q17.7 9.3 15.5 9 Q17.7 8.7 18 6Z"/>`;
            spot.append(glints);
            const fade = glints.animate([
                {opacity:0,transform:'translateY(1px)'},
                {opacity:.8,offset:.35},
                {opacity:0,transform:'translateY(-2px)'}
            ],{duration:210,delay:65,fill:'both',easing:'ease-out'});
            fade.onfinish = () => spot.remove();
        },{once:true});
    }

    function play(row,cols,ms,next) {
        sprite.style.transform = tile(row,cols.at(-1)).transform;
        sprite.animate(cols.map(col=>tile(row,col)),ms).onfinish = next;
    }

    // Only hiding the tab or enabling reduced motion suspends the timeline.
    function after(ms,callback) {
        pet.animate([{},{}],ms).onfinish = () => callback();
    }

    function nibble(finish) {
        const edge = nearestEdge(pos);
        after(200,()=>takeBite(edge));
        const dx = Math.cos(heading), dy = Math.sin(heading);
        const ms = 1600;
        body.animate([{transform:'none'},{transform:'translate('+dx*3+'px,'+dy*3+'px)'},{transform:'none'}],
            {duration:ms/4,iterations:4,easing:'ease-in-out'});
        for(let i=0;i<4;i++){
            const fleck = document.createElement('i');
            fleck.style.cssText = 'position:absolute;background:#fffcef;width:4px;height:3px;box-shadow:0 1px 1px #57352260';
            fleck.style.left = (38+dx*29)+'px';
            fleck.style.top = (43+dy*29)+'px';
            pet.append(fleck);
            const drift = (i%2 ? -1 : 1)*random(6,12);
            const end = 'translate('+(dx*8-dy*drift)+'px,'+(dy*8+dx*drift)+'px) rotate(95deg)';
            fleck.animate([{opacity:0},{opacity:1,offset:.25},{transform:end,opacity:0}],
                {duration:640,delay:150+i*260,fill:'both'}).onfinish=()=>fleck.remove();
        }
        sprite.animate([9,8,10,8,9,8,10,8,9,8,10,8,9,8,10,8].map(col=>frame(col)),ms).onfinish=finish;
    }

    function pause(interest, remaining=0, roll) {
        if (interest?.element && (!interest.element.isConnected || document.body.dataset.page!=='doodles'))
            interest=null;
        const action = interest ? 'sniff' : chooseAction(roll);
        const angle = interest ? interest.angle : action==='nibble' ? nearestEdge(pos).angle :
            (action==='flip' || action==='poop' ? 0 : Math.PI/2);
        const pivot = turn(angle-heading);
        const count = Math.max(1,Math.ceil(Math.abs(pivot)*24/tau));
        const poses = Array.from({length:count+1},(_,i)=>frame(8,heading+pivot*i/count));
        heading = angle;
        sprite.style.transform = frame(8).transform;
        sprite.animate(poses,count*95).onfinish = () => {
            pet.dataset.action = action;
            const finish = () => {
                if (demo) after(400,pause);
                else if (remaining) walk(undefined,remaining);
                else walk();
            };
            const relax = () => {
                pet.dataset.action = 'rest';
                // Median 6.56s, with occasional long naps. Breathing keeps a steady pace.
                const ms = demo ? 4600 : 5000+25000*Math.random()**4;
                const breaths = Math.max(2,Math.round(ms/1900));
                body.animate([{transform:'scale(1)'},{transform:'scale(1.025,1.055)'},{transform:'scale(1)'}],
                    {duration:ms/breaths,iterations:breaths,easing:'ease-in-out'});
                const poses=[0,1,2,3,4,...Array(breaths).fill([5,6,7,8,9,10]).flat(),4,3,2,1,0];
                play(29,poses,ms,finish);
            };
            if (action==='sniff') {
                nextSniff=performance.now()+45000;
                sprite.animate([8,9,8,9,8,8,8,9,8,8].map(col=>frame(col)),1300).onfinish=finish;
            } else if (action==='nibble') {
                nibble(finish);
            } else if (action==='flip') {
                const jump = size*.65;
                body.animate(['scale(1.08,.86)','translateY(-'+jump+'px)','scale(1.14,.82)','none']
                    .map((transform,i)=>({transform,offset:[0,.46,.88,1][i]})),850);
                shadow.animate([{opacity:0},{opacity:.45},{opacity:0}],850);
                play(27,[0,0,1,2,3,4,5,6,7,8,9,10,0,0],850,()=>after(650,finish));
            } else if (action==='poop') {
                after(600,leavePoop);
                play(28,[0,1,2,3,4,5,5,6,5,6,7,8,9,10],1350,()=>after(650,finish));
            } else if (action==='carrot') {
                play(26,[0,1,2,1,2,3,2,3,4,4,5,5,5,6,7,6,7,8,9,8,9,10,10],2650,finish);
            } else {
                play(24,[0,1,2,3],360,()=>{
                    if (action==='scratch') play(25,[0,1,2,3,4,5,6,7,8,9,10,3,4,5,6,7,8],1500,
                        ()=>play(24,[3,2,1,0],320,finish));
                    else relax();
                });
            }
        };
    }

    // Sample one curving leg ahead of time. The browser plays it without a JS frame loop.
    function walk(dest, remaining = random(8000,20000)) {
        pet.dataset.action = 'walk';
        // A roaming range around the six sheets, independent of the viewport.
        // Bias some turns back toward the middle so he visits home again.
        const homeTurn = turn(bearing(pos,{x:0,y:0})-heading);
        const steer = heading+clamp(homeTurn,-.65,.65)*.5;
        const speed = random(46,62); // desk units per second
        for (let i=0; !dest && i<10; i++) {
            const angle = steer + (i<5 ? random(-1,1) : random(-Math.PI,Math.PI));
            const reach = Math.min(random(2.6,5)*size,remaining*speed/1000);
            const p = {x:pos.x+reach*Math.cos(angle), y:pos.y+reach*Math.sin(angle)};
            // Cross papers freely, but favor stopping on bare wood or a margin.
            if (i<4 && centers.some(c=>Math.abs(c.x-p.x)<245 && Math.abs(c.y-p.y)<310)) continue;
            if (p.x >= desk.left && p.x <= desk.right && p.y >= desk.top && p.y <= desk.bottom) dest = p;
        }
        dest ||= mix(pos,{x:random(desk.left,desk.right),y:random(desk.top,desk.bottom)},.2);
        const budget = remaining*speed/1000;
        if (distance(pos,dest)>budget) dest = mix(pos,dest,budget/distance(pos,dest));
        const interest=curiosity(dest,budget);
        let roll;
        if (interest) dest=interest.stop;
        else if (remaining < distance(pos,dest)*1000/speed+2000) {
            // Reserve a few of the usual naps for the wood immediately
            // beside a sheet. Keep the other stops available for nibbles.
            roll=Math.random();
            const edge = nearestEdge(dest,!quiet && roll>=.5);
            if (edge.d < 115 && distance(pos,edge.dest)>size && distance(pos,edge.dest)<=budget*1.12) {
                dest=edge.dest;
            }
        }
        skirt(dest,pos);
        const span = distance(pos,dest);
        const aim = bearing(pos,dest);
        const bend = clamp(turn(heading-aim)*.7+random(-.35,.35),-.7,.7);
        const control = {
            x:clamp(pos.x+.52*span*Math.cos(aim+bend),desk.left,desk.right),
            y:clamp(pos.y+.52*span*Math.sin(aim+bend),desk.top,desk.bottom)
        };
        skirt(control,pos);
        const pivot = turn(bearing(pos,control)-heading);
        const lead = Math.ceil(Math.abs(pivot)*6);
        // Keep stride length stable as the pace changes. Two samples per pose.
        const steps = Math.max(12, Math.round(span/size*17));
        const path = [], poses = [];
        for (let i=-lead; i<=steps; i++) {
            const t = Math.max(0,i)/steps;
            const a = mix(pos,control,t), b = mix(control,dest,t);
            const angle = i<0 ? heading+pivot*(1+i/lead) : bearing(a,b);
            path.push({transform:position(mix(a,b,t))});
            poses.push(frame(Math.floor((i+lead)/2)%8, angle));
        }
        // Join multiple curved legs into one walk, without stretching a single
        // footstep across a long trip or leaving a tiny final leg.
        const natural = Math.round(span*1000/speed)+lead*90;
        const duration = remaining < natural+2000 ? remaining : natural;
        heading = bearing(control,dest);
        pos = dest;
        pet.style.transform = position(pos);
        sprite.style.transform = frame(8).transform;
        sprite.animate(poses,duration);
        pet.animate(path,duration).onfinish = () => {
            if (interest) pause(interest,remaining-duration);
            else if (remaining>duration) walk(undefined,remaining-duration);
            else pause(null,0,roll);
        };
    }

    function stop() {
        pet.querySelectorAll('i').forEach(el=>el.remove());
        for (const animation of pet.getAnimations({subtree:true})) {
            animation.onfinish = null;
            animation.cancel();
        }
    }

    function kick(from) {
        stop();
        const origin = world.getBoundingClientRect();
        pet.dataset.action = 'kick';
        const pixels = pet.getBoundingClientRect().width / size;
        const margin = size*.58;
        const reach = Math.min(size*6, Math.min(innerWidth,innerHeight)*.72/pixels);
        from = {x:(from.x-origin.x)/pixels,y:(from.y-origin.y)/pixels};
        const left = -origin.x/pixels, top = -origin.y/pixels;
        // Reject outward throws near edges instead of pinning landings to the border.
        let dest = from;
        for (let i=0; i<24; i++) {
            const angle = random(0,tau), length = random(.6,1)*reach;
            const p = {
                x:clamp(from.x+length*Math.cos(angle),left+margin,left+innerWidth/pixels-margin),
                y:clamp(from.y+length*Math.sin(angle),top+margin,top+innerHeight/pixels-margin)
            };
            if (distance(from,p)>distance(from,dest)) dest = p;
            if (distance(from,dest)>.5*reach) break;
        }
        const spin = dest.x>from.x ? 360 : -360;
        const height = size*1.65;
        const duration = 760;
        heading = bearing(from,dest);
        pos = dest;
        pet.style.transform = position(dest);
        sprite.style.transform = frame(10).transform;
        const flight = pet.animate([0,.86,.97,1].map((t,i)=>({
            transform:position(mix(from,dest,t)), offset:[0,.64,.89,1][i]
        })),duration);
        const air = [];
        for (let i=0; i<=24; i++) {
            const t = i/24;
            const clearance = mix(from,dest,.86*t).y-top-margin;
            const rise = Math.min(clearance,4*height*t*(1-t));
            air.push({offset:.64*t, transform:'translateY('+(-rise)+'px) rotate('+spin*t+'deg)'});
        }
        air.push(
            {offset:.68,transform:'scale(1.15,.8)'},
            {offset:.78,transform:'translateY('+(-Math.min(height*.18,dest.y-top-margin))+'px)'},
            {offset:.89,transform:'scale(1.08,.9)'},
            {offset:1,transform:'none'}
        );
        body.animate(air,duration);
        shadow.animate([{opacity:.65},{opacity:.22,transform:'scale(.65)',offset:.32},
            {opacity:.8,offset:.64},{opacity:0}],duration);
        flight.onfinish = () => {
            sprite.style.transform = frame(8).transform;
            after(1100,demo ? pause : walk);
        };
    }

    function hit(e) {
        if (pet.hidden || suspended || document.body.dataset.page==='overview' || camera.matches('.panning,.tumbling')) return false;
        const rect = body.getBoundingClientRect();
        return Math.hypot(e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2) <= rect.width*.39;
    }
    let tapped = false;
    document.addEventListener('pointerdown', e => {
        const readingControl = document.body.dataset.page!=='home' && e.target.closest('a,button,input,canvas');
        tapped = e.isPrimary && e.button===0 && !readingControl &&
            !e.target.closest('.hamster-poop,body.reading .paper-writings') && hit(e);
    }, true);
    document.addEventListener('pointercancel', () => { tapped = false; }, true);
    document.addEventListener('click', e => {
        if (!tapped || pet.hidden || e.detail===0) return;
        tapped = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        const r = body.getBoundingClientRect();
        kick({x:r.x+r.width/2,y:r.y+r.height/2});
    },true);

    function start() {
        const paper = world.querySelector('.paper.active, .station.active') || world.querySelector('.paper-home');
        const center = {x:paper.offsetLeft/unit,y:paper.offsetTop/unit};
        const horizontal = innerWidth > innerHeight;
        const side = Math.random()<.5 ? -1 : 1;
        const target = {
            x:center.x + (horizontal ? side*168 : random(-130,130)),
            y:center.y + (horizontal ? random(-155,155) : side*210)
        };
        const dx = innerWidth/(2*unit)-size, dy = innerHeight/(2*unit)-size;
        pos = {
            x:center.x+clamp(target.x-center.x+(horizontal ? side*360 : random(-130,130)),-dx,dx),
            y:center.y+clamp(target.y-center.y+(horizontal ? random(-130,130) : side*360),-dy,dy)
        };
        skirt(pos,pos);
        heading = bearing(pos,center);
        pet.style.transform = position(pos);
        pet.hidden = false;
        pet.animate([{opacity:0},{opacity:1}],300);
        if (demo) {
            pos = nearestEdge({x:center.x+248,y:center.y+30}).dest;
            pet.style.transform = position(pos);
            heading = Math.PI/2;
            pause();
        } else walk(target);
    }

    let suspended = false, nextFlinch=0;
    new MutationObserver(()=>{
        quietArea();
        // A brief crouch when a nearby sheet moves. Leave the path, naps
        // and any special poses alone, and never react to every navigation.
        if (demo || suspended || pet.dataset.action!=='walk' || performance.now()<nextFlinch ||
            Math.random()>=.25 || document.body.dataset.page==='overview') return;
        const paper=world.querySelector('.paper.active');
        if (!paper) return;
        const here=new DOMMatrix(getComputedStyle(pet).transform);
        if (Math.abs(here.e+size/2-paper.offsetLeft/unit)>340 ||
            Math.abs(here.f+size/2-paper.offsetTop/unit)>410) return;
        body.animate(['none','translateY(2px) scale(1.035,.92)','none'].map(transform=>({transform})),
            {duration:420,easing:'ease-out'});
        nextFlinch=performance.now()+30000;
    }).observe(document.body,{attributes:true,attributeFilter:['data-page','class']});
    function sync() {
        tapped = false;
        suspended = motion.matches || document.hidden;
        pet.hidden = motion.matches;
        if (!pos && !suspended) start();
        for (const a of pet.getAnimations({subtree:true})) {
            if (suspended) a.pause();
            else if (a.playState==='paused') a.play();
        }
    }
    document.addEventListener('visibilitychange',sync);
    motion.addEventListener('change',sync);
    sync();
})();
