"""Render the two original, seamless landscape loops. Requires Pillow, NumPy and FFmpeg."""
from pathlib import Path
from math import pi
import subprocess
import numpy as np
from PIL import Image, ImageFilter

DEST = Path(__file__).resolve().parents[1] / 'designer/assets'
W, H = 1280, 720
FPS, FRAME_COUNT = 24, 144
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
x /= W
y /= H


def noise_field(rng):
    field = np.zeros((H, W), np.float32)
    for size, weight in [(5, .4), (13, .3), (31, .19), (70, .085), (170, .025)]:
        noise = Image.fromarray(rng.uniform(0, 255, (size, size * 2)).astype('uint8'))
        field += weight * np.asarray(noise.resize((W, H), Image.Resampling.BICUBIC)) / 255
    return field


def mix(a, b, weight):
    return a + (b-a)*weight[...,None]


def skyline(rng, base, scale):
    u=x[0]
    ridge = np.zeros(W)
    for count, amp in [(6, 1), (15, .48), (30, .2), (75, .08), (220, .029)]:
        ridge += np.interp(u, np.linspace(0, 1, count), rng.uniform(-1,1,count)) * amp
    return base + ridge*scale


def render(key):
    ice = key=='aurora'
    rng=np.random.default_rng(826 if ice else 426)
    cloud=noise_field(rng)
    top,bottom=((9,22,43),(90,119,132)) if ice else ((52,39,60),(230,155,102))
    sky=mix(np.array(top), np.array(bottom), np.minimum(1,y*1.35)**1.1).astype(np.float32)
    sunx,suny=(.72,.28) if ice else (.64,.43)
    radius=np.hypot((x-sunx)*W/H,y-suny)
    sky+=np.exp(-radius[...,None]*7)*(np.array([11,22,25]) if ice else [75,47,11])
    if not ice:
        sun=np.clip((.075-radius)*H,0,1)
        sky=mix(sky,np.array([255,218,164]),sun*.94)
    sky+=((cloud-.5)*38+6*np.sin(3*x+9*y))[...,None]*np.array([1,.88,.76])
    stars=np.zeros((H,W,3),np.float32)
    if ice:
        for _ in range(700):
            px=rng.integers(0,W);py=rng.integers(0,int(.60*H))
            stars[py,px]=rng.uniform(15,94)*(1-py/H)
        sky+=stars
    peaks=np.zeros_like(sky)
    front=np.zeros((H,W),bool)
    palette=[(58,81,97),(47,68,84),(32,52,65),(22,39,49),(14,28,37)] if ice else [(156,105,103),(129,83,82),(96,66,69),(62,48,57),(36,33,42)]
    for i,colour in enumerate(palette):
        ridge=skyline(rng,.56+.073*i,.072+.011*i)
        if i==4:ridge+=.06*np.sin(2*pi*x[0])
        m=y>=ridge
        relief=np.clip(np.gradient(ridge)*W*1.8,-1.5,1.5)[None,:]
        layer=np.array(colour)+(relief[:,:,None]*6+(cloud[:,:,None]-.5)*15)*np.exp(-np.maximum(0,y-ridge)[:,:,None]*12)
        peaks[m]=layer[m];front|=m
    params=['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libvpx-vp9','-row-mt','1','-threads','4','-deadline','realtime','-cpu-used','7','-crf','31','-b:v','0','-pix_fmt','yuv420p',str(DEST/f'{key}.webm')]
    with subprocess.Popen(params,stdin=subprocess.PIPE) as video:
        for i in range(FRAME_COUNT):
            angle=2*pi*i/FRAME_COUNT
            frame=sky.copy()
            if ice:
                for shift,colour,gain in [(0,[30,125,86],1),(.052,[33,55,100],.65)]:
                    belt=.32+shift+.095*np.sin(6*x+.26*np.sin(angle))+.064*np.sin(13*x+2.6)+.022*np.cos(29*x+.4*np.cos(angle))
                    dist=y-belt
                    ribbon=np.exp(-np.abs(dist)*np.where(dist>0,88,13))*(.58+.42*np.sin(103*x+np.sin(43*x)*2+.7*np.sin(angle))**2)
                    frame+=ribbon[:,:,None]*np.array(colour)*gain*(.6+cloud[:,:,None]*.6)
            else:
                stripe=np.sin(x*17+y*35+cloud*6+.35*np.sin(angle))
                frame+=(np.maximum(0,stripe)**5*np.exp(-np.abs(y-.40)*5))[:,:,None]*np.array([19,10,1])
            frame[front]=peaks[front]
            pixels=np.clip(frame,0,255).astype('uint8')
            if i==0:Image.fromarray(pixels).save(DEST/f'{key}.webp',quality=91,method=6)
            video.stdin.write(pixels.tobytes())
        video.stdin.close()
        if video.wait():raise RuntimeError('FFmpeg encoding failed')


if __name__=='__main__':
    for preset in ('aurora','sunset'):
        render(preset)
