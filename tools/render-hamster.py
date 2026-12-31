"""Bake the desk hamster. Run python tools/render-hamster.py with numpy, scipy and Pillow."""
from pathlib import Path
import re
from math import sin, cos, pi
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SIZE = 80
ASSETS = Path(__file__).resolve().parents[1]/'assets'
models = (ASSETS/'desk-models.js').read_text(encoding='utf-8')
ELEVATION = float(re.search(r'const elevationDegrees = ([\d.]+);', models)[1])*pi/180
DIRECTIONS = 24
N = SIZE * 2
y, x = (np.indices((N, N)) + .5 - N/2) / (N/4.3)
rng = np.random.default_rng(42)
grain = rng.normal(size=x.shape)
fluff = gaussian_filter(grain, .85) * .035
gold, ivory, blush = (247, 157, 66), (255, 244, 218), (254, 155, 134)


def render(row, frame):
    # Orthographic rays in model space. +Y points towards the nose.
    angle = (row if row < 24 else (6 if row < 27 or row == 29 else 0))*2*pi/DIRECTIONS
    tilt = ELEVATION
    right = np.array([sin(angle), cos(angle), 0])
    up = np.array([cos(angle)*sin(tilt), -sin(angle)*sin(tilt), cos(tilt)])
    view = np.cross(up, right)
    light = -.48*right + .72*up + .5*view
    origin = x[..., None]*right - y[..., None]*up + [0, 0, .77]
    floor = origin-origin[:,:,2,None]/view[2]*view
    # The key light stays upper left even as the animal changes heading.
    floor -= .085*right - .12*np.array([cos(angle),-sin(angle),0])
    if row == 27:
        # Forward somersault about the shoulder axis, keeping the light and floor fixed.
        rot = -2*pi*frame/11
        matrix = np.array([[1,0,0],[0,cos(rot),-sin(rot)],[0,sin(rot),cos(rot)]])
        pivot = np.array([0,0,.79])
        origin = (origin-pivot)@matrix+pivot
        view,up,right,light = (v@matrix for v in (view,up,right,light))
    depth = np.full(x.shape, -10.)
    rgb = np.zeros((*x.shape, 3))

    def ball(center, radii, color, fur=False, coat=None):
        # Intersect the camera rays with each ellipsoid and keep the nearest hit.
        p = (origin-center)/radii
        d = view/radii
        a = d@d
        b = p@d
        disc = b*b - a*((p*p).sum(2)-1-(fluff if fur else 0))
        t = (np.sqrt(disc.clip(min=0))-b)/a
        mask = (disc >= 0) & (t > depth)
        depth[mask] = t[mask]
        q = p[mask] + t[mask, None]*d
        normal = q/radii
        normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        diffuse = normal@light
        shade = .74 + .32*diffuse + .08*(1-normal@view)**3
        shade *= np.clip(.72 + (q[:, 2]*radii[2]+center[2])*.36, .72, 1)
        if fur:
            shade += grain[mask]*.038
        tint = np.array(color)
        if coat:
            u,v,w = q.T
            edge = (w+.19 if coat == 'back' else
                    np.minimum(w+.17-.19*abs(u), abs(u)-.13+.09*w+.37*(1-v)))
            if coat == 'back':
                edge = np.minimum(edge, abs(v-.54)-.16+.16*u)
            mix = np.clip(.5+10*edge+grain[mask]*.28,0,1)[:, None]
            tint = ivory*(1-mix)+tint*mix
        rgb[mask] = tint*shade[:, None]

    phase = frame*pi/4
    walking = row < 24 and frame < 8
    stride = sin(phase) if walking else 0
    bob = .048*abs(stride)
    sniff = .13 if row < 24 and frame == 9 else 0
    sleeping = row == 29
    tuck = min(frame/5,1) if sleeping else 0
    sitting = row in (24, 25, 26, 29)
    scratch = row == 25
    carrot = row == 26
    dig = carrot and frame <= 4
    blink = (row < 24 and frame == 10) or (row == 24 and frame in (5,6,7)) or scratch or (carrot and frame==9) or (sleeping and frame>=2)
    rise = (min(frame/3,1) if row==24 else 1) if sitting else 0
    if dig:
        rise = .12 if frame%2 else .34
    if row==24 and frame in (4,6,9):
        bob += .07
    if row==28:
        bob = .16*sin(pi*frame/10)
    if sleeping:
        rise = 1-.93*tuck
        bob = -.14*tuck+.045*sin(frame*pi/2)*tuck

    ball((0,-1.33,.5+bob),(.18,.22,.17),ivory,True)
    for s in (-1,1):
        for f in (-1,1):
            if f>0 and sitting:
                continue
            step = s*f*stride
            lift = max(0,s*f*cos(phase))*.15 if walking else 0
            ball((s*.61,f*.78+.32*step+.98*rise,.13+lift),(.19,.35,.14),blush)
            ball((s*.55,f*.68+.18*step,.33+lift),(.24,.29,.28),ivory,True)
    ball((0,-.32,.75+bob),(.92+.08*tuck,1.1-.1*tuck,.79),gold,True,'back')
    if sitting:
        ball((0,.32,.59),(.74,.6,.57),ivory,True)
    h = .9+bob+sniff+.59*rise
    side = .05*stride+(.12*sin(phase) if scratch else 0)
    if row==24 and frame==8:
        side += .12
    pitch = .36+.43*rise+sniff-.15*tuck
    if dig:
        pitch = -.34 if frame%2 else -.06
    def face(u,v,w):
        return np.array([side+u,.67-.55*rise+v*cos(pitch)-w*sin(pitch),h+w*cos(pitch)+v*sin(pitch)])

    for s in (-1,1):
        ear = face(s*.65,-.16,.62)
        ball(ear,(.275,.2,.29),(177,83,43),True)
        ball(ear+[0,.04,.04],(.25,.2,.26),ivory,True)
        ball(ear+[0,.11,.09],(.184,.15,.19),(239,129,118))
    ball(face(0,0,0),(.92,.83,.81),gold,True,'face')
    for s in (-1,1):
        ball(face(s*.42,.43,-.18),(.47,.404,.42),ivory,True)
        eye = face(s*.421,.71,.135)
        if blink:
            for j in (-1,0,1):
                ball(face(s*.421+j*.1,.762-.045*j*s,.12-.035*j*j),(.089,.054,.049),(56,24,15))
        else:
            ball(eye,(.176,.17,.19),(34,17,14))
            if np.dot(eye-face(0,0,0),view)>.20:
                ball(eye+view*.153+up*.066-right*.045,(.057,)*3,(255,255,255))
                ball(eye+view*.165-up*.044+right*.052,(.025,)*3,ivory)
        for j in (-1,0,1):
            ball(face(s*(.42+j*.082),.62-j*.047,.422-j*j*.028+.035*rise),(.088,.052,.05),(92,42,19))
        ball(face(s*.59,.745,-.132),(.129,.064,.065),blush)
    # Open smile with a pink tongue and a pair of little incisors.
    if not sleeping or frame<2:
        ball(face(0,.9,-.245),(.225,.142,.174),(79,27,22))
        ball(face(0,1.006,-.32),(.121,.071,.061),(236,100,102))
    for s in (-1,1):
        if not sleeping or frame<2:
            ball(face(s*.068,1.048,-.203),(.061,.062,.103),(255,255,252))
        ball(face(s*.14,.876,-.04),(.193,.133,.128),ivory,True)
    ball(face(0,1.008,.038),(.132,.094,.087),(213,79,78))

    if sitting:
        for s in (-1,1):
            paw = (s*(.37+.07*tuck),.949+.455*tuck,.74-.48*tuck)
            if scratch and s==1:
                paw = (.89,.84,h+.28+.33*cos(frame*pi/2))
            if dig:
                paw = (s*.51,1.29+s*.18*cos(frame*pi),.26+s*.15*sin(phase))
            if carrot and not dig:
                paw = (s*.26,1.17,.76+.18*(frame>=6)+.1*(frame%2))
            ball(paw,(.21,.23,.218),ivory,True)
            ball(np.array(paw)+[0,.12,.075],(.162,.15,.147),blush)
    if carrot:
        # The tuft emerges first, then he pulls up the root and takes three bites.
        if dig:
            for j in range(6):
                ball(((-1)**j*(.37+.12*j),1.52-.07*j,.09+.14*sin(j+phase)),(.096,.085,.09),(139,80,36))
        length = min(1, (frame+1)/5) if dig else max(.12,1-(frame-6)*.205)
        tip = np.array([0,1.68,.015]) if dig else np.array([-.5*length,1.46-.37*(frame>=6),.88+.52*(frame>=6)-.59*length])
        axis = np.array([0,-.06,.45*length]) if dig else np.array([.55,.0,.65])*length
        for j in range(9):
            radius = (.044+.173*j/8)*min(1,2*length)
            ball(tip+axis*j/8,(radius,)*3,(255,92+5*j,9))
        for j in (-1,0,1):
            ball(tip+axis+[.14*j,0,.19-.08*abs(j)],(.096,.108,.204),(72,156+19*j,46))
    # Two soft pools of contact shadow projected onto the desk plane.
    dx,dy = floor[:,:,:2].transpose(2,0,1)
    r = dx**2 + (dy/1.47)**2
    shadow = (.48*np.exp(-1.45*r)+.38*np.exp(-3*r)) * np.clip((2.1-np.maximum(abs(x),abs(y)))*4,0,1)
    rgba = np.dstack((rgb,np.where(depth>-10,255,shadow*255)))
    tile = Image.fromarray(rgba.clip(0,255).astype('uint8')).resize((SIZE,SIZE),Image.Resampling.LANCZOS)
    # Limit near-transparent noise in the shadow across the atlas.
    tile.putalpha(tile.getchannel('A').point(lambda a: min(255, round(a/6)*6)))
    return tile


if __name__ == '__main__':
    atlas = Image.new('RGBA',(SIZE*11,SIZE*30))
    for row in range(30):
        for frame in range(11):
            atlas.paste(render(row, frame),(frame*SIZE,row*SIZE))
    atlas.save(ASSETS/'hamster-next.webp', quality=78, method=6)
    (ASSETS/'hamster-next.webp').replace(ASSETS/'hamster.webp')
