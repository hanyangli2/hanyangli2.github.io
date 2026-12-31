// Tiny orthographic software renderer. Both solid models are static, so shade
// each surface once at high resolution and let the desk camera move the canvas.
(() => {
    // Also read by tools/render-hamster.py when baking the sprite atlas.
    const elevationDegrees = 58;
    const tilt = elevationDegrees*Math.PI/180;
    function model(name,w,h,draw) {
        customElements.define(name,class extends HTMLElement {
            connectedCallback() {
                if (this.firstChild) return;
                const canvas = document.createElement('canvas');
                canvas.width=w;
                canvas.height=h;
                canvas.style.cssText='display:block;width:100%;height:100%';
                const ctx=canvas.getContext('2d');
                const pixels=ctx.createImageData(w,h);
                draw(pixels.data,w,h);
                ctx.putImageData(pixels,0,0);
                this.append(canvas);
            }
        });
    }

    // Sweep overlapping spheres along a conical helix. A depth buffer picks
    // the visible part of each coil, including where the tapered tip curls.
    model('desk-spiral',128,128,(pixels,w,h)=>{
        const depth=new Float32Array(w*h).fill(-Infinity);
        const ground = 64+42*Math.cos(tilt);
        for(let v=0;v<h;v++) for(let u=0;u<w;u++) {
            const d=((u-68)/47)**2+((v-ground-5)/(47*Math.sin(tilt)))**2;
            // The bottom of the projected footprint sits close to the canvas
            // edge. Fade the penumbra before it can leave a rectangular seam.
            const edge=Math.min(u,v,w-1-u,h-1-v);
            pixels[4*(v*w+u)+3]=145*Math.exp(-1.65*d)*Math.min(1,edge/16);
        }
        for(let i=0;i<=380;i++) {
            const t=i/380, angle=t*Math.PI*5.6+Math.PI;
            const radius=38*(1-t)**.82;
            const x=64+radius*Math.cos(angle)+9*Math.pow(t,14);
            const y=radius*Math.sin(angle);
            const z=19+76*t+9*Math.pow(t,14);
            const cy=ground+y*Math.sin(tilt)-z*Math.cos(tilt);
            const cz=y*Math.cos(tilt)+z*Math.sin(tilt);
            const r=(20-6*t)*Math.min(1,Math.sqrt((1-t)*8),Math.sqrt(t*30));
            if(!r) continue;
            for(let v=Math.max(0,Math.ceil(cy-r));v<=Math.min(h-1,cy+r);v++) {
                for(let u=Math.ceil(x-r);u<=x+r;u++) {
                    const nx=(u-x)/r,ny=(v-cy)/r;
                    const d=1-nx*nx-ny*ny;
                    if(d<0) continue;
                    const nz=Math.sqrt(d), k=v*w+u;
                    if(cz+nz*r<=depth[k]) continue;
                    depth[k]=cz+nz*r;
                    const diffuse=Math.max(0,-.48*nx-.72*ny+.5*nz);
                    const gloss=43*Math.pow(Math.max(0,-.26*nx-.36*ny+.895*nz),19);
                    const light=(.51+.55*diffuse)*(.84+.16*t);
                    pixels[4*k]=171*light+gloss;
                    pixels[4*k+1]=84*light+gloss*.83;
                    pixels[4*k+2]=38*light+gloss*.7;
                    pixels[4*k+3]=255;
                }
            }
        }
    });

    // View rays travel down Z. Intersect a hexagonal lacquered barrel with
    // the sharpening cone, then fit the grooved metal ferrule and rubber.
    model('desk-pencil',1440,96,(pixels,w,h)=>{
        for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
            const x=i/4,y=(j-h/2)/4;
            let r=9, slope=0, color=[248,172,31], shine=16, grain=0;
            if(x<22) {
                color=[235,122,111]; shine=7;
                if(x<4) {r=5+Math.sqrt(16-(x-4)**2); slope=(4-x)/(r-5+.01);}
            } else if(x<54) {
                const groove=[23,26,30,45,49,52].some(n=>Math.abs(n-x)<.57);
                r=groove?9.15:9.65;
                color=groove?[105,99,90]:[188,184,169];
                shine=108;
            } else if(x>309) {
                r=(360-x)*.187;
                slope=-.187;
                color=x>348?[53,50,49]:[243,196,137];
                grain=x>348?0:12*Math.sin(y*16+x*.09);
                shine=5;
            }
            if(Math.abs(y)>=r) continue;
            let z=Math.sqrt(r*r-y*y);
            let nx=-slope,ny=y/r,nz=z/r;
            if(x>=54) {
                const flat=7.78;
                for(let side=0;side<3;side++) {
                    const a=(side-1)*Math.PI/3+.15;
                    const plane=(flat-Math.sin(a)*y)/Math.cos(a);
                    if(plane<z || (x<=309 && side===0)) {
                        z=plane;nx=0;ny=Math.sin(a);nz=Math.cos(a);
                        color=[250,171,27];grain=0;shine=15;
                        if(x>65 && x<69) color=[60,74,53];
                    }
                }
            }
            if(z<0) continue;
            const light=.55+.55*(-.21*nx-.65*ny+.73*nz);
            const glint=shine*Math.max(0,-.37*ny+.929*nz)**16;
            const k=4*(j*w+i);
            for(let c=0;c<3;c++) pixels[k+c]=color[c]*light+grain+glint;
            pixels[k+3]=255;
        }
    });
})();
