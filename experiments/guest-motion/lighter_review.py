"""Encode the entrance render and a synchronized view of its evaluated skeleton."""
import argparse
import json
import math
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont


def backdrop(size, rig=False):
    width,height=size
    image=Image.new('RGB',size)
    colors=[]
    for y in range(height):
        for x in range(width):
            glow=math.exp(-(((x-width*.49)/(width*.45))**2+((y-height*.40)/(height*.60))**2)*1.65)
            ground=math.exp(-((y-height*.93)/(height*.055))**2)*glow
            if rig:
                color=(14+int(12*glow),17+int(18*glow),23+int(25*glow))
            else:
                color=(19+int(67*glow+19*ground),14+int(27*glow+9*ground),18+int(19*glow+4*ground))
            colors.append(color)
    image.putdata(colors)
    return image


def with_skin(background, actor, opacity=1):
    image=background.copy()
    alpha=actor.getchannel('A')
    if opacity<1:
        alpha=alpha.point(lambda value: int(value*opacity))
    image.paste(actor, (0,0),alpha)
    return image


def skeleton(background, actor, data):
    image=with_skin(background,actor,.30)
    draw=ImageDraw.Draw(image)
    width,height=image.size
    def where(point):
        return round(point[0]*width),round(point[1]*height)
    for name,(head,tail) in data['bones'].items():
        if name in {'ROOT','HAIR_FRONT','WAIST_CHAIN','BLAZER_TAIL'}:
            continue
        head,tail=where(head),where(tail)
        color='#ffd297' if name.startswith('L_') and name.endswith(('ARM','HAND','CLAVICLE')) else '#7ee5ff'
        draw.line([head,tail],fill='#112d40',width=6)
        draw.line([head,tail],fill=color,width=2)
        for x,y in (head,tail):
            draw.ellipse((x-2,y-2,x+2,y+2),fill=color)
    grip=where(data['grip'])
    draw.line([where(data['bones']['L_HAND'][1]),grip],fill='#ffd197',width=2)
    x,y=grip
    draw.rectangle((x-4,y-4,x+4,y+4),outline='#ffbc78',width=2)
    return image


def encoder(size,out):
    width,height=size
    return subprocess.Popen([
        'ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{width}x{height}',
        '-framerate','60','-i','pipe:0','-an','-c:v','libx264','-threads','2','-preset','fast','-crf','18',
        '-pix_fmt','yuv420p','-movflags','+faststart',str(out)
    ],stdin=subprocess.PIPE)


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('frames',type=Path)
    cli.add_argument('rig',type=Path)
    cli.add_argument('output',type=Path)
    args=cli.parse_args()
    frames=sorted(args.frames.glob('*.png'))
    if [frame.name for frame in frames]!=[f'{i:04d}.png' for i in range(240)]:
        raise ValueError('Expected the complete Blender sequence, frames 0–239')
    qc=json.loads(args.rig.read_text())
    projections=qc['frameProjections']
    if len(projections)!=len(frames) or qc['rigidPropParent']!='L_HAND':
        raise ValueError('Review requires evaluated rig projections and a hand-parented lighter')
    out=args.output
    out.mkdir(parents=True,exist_ok=True)
    dims=(360,640)
    split=(756,700)
    clean_bg,rig_bg=backdrop(dims),backdrop(dims,rig=True)
    small=ImageFont.load_default(size=15)
    samples={0:'Flame hold',56:'Lighter click',112:'Fighting guard'}
    plate=Image.new('RGB',(1080,693),'#18171c')
    plate_draw=ImageDraw.Draw(plate)
    clean=encoder(dims,out/'Guest-Lighter-Entrance.mp4')
    compare=encoder(split,out/'Guest-Lighter-Rig-View.mp4')
    seen=set()
    try:
        for i,file in enumerate(frames):
            with Image.open(file) as frame:
                actor=frame.copy()
            bbox=actor.getchannel('A').getbbox()
            if actor.mode!='RGBA' or actor.size!=dims or not bbox or actor.getchannel('A').getextrema()[0]!=0:
                raise ValueError(f'Missing or malformed transparent frame {i}')
            if bbox[0]==0 or bbox[1]==0 or bbox[2]==dims[0] or bbox[3]==dims[1]:
                raise ValueError(f'Character reaches the canvas boundary in frame {i}')
            seen.add(hash(actor.tobytes()))
            image=with_skin(clean_bg,actor)
            rig=skeleton(rig_bg,actor,projections[str(i)])
            pair=Image.new('RGB',split,'#18171c')
            pair.paste(image,(10,32))
            pair.paste(rig,(386,32))
            draw=ImageDraw.Draw(pair)
            draw.text((10,8),'CHARACTER RENDER',font=small,fill='#f6d1b9')
            draw.text((386,8),'EVALUATED RIG',font=small,fill='#a9eaff')
            phase='Flame hold' if i<56 else 'Lighter click' if i<101 else 'Fighting guard'
            draw.text((10,678),phase,font=small,fill='#f6d1b9')
            draw.text((386,678),f'Frame {i:03d} / 239',font=small,fill='#a9eaff')
            if i in samples:
                index=list(samples).index(i)
                plate.paste(rig,(index*360,0))
                plate_draw.text((index*360+18,655),f'{i:03d}   {samples[i]}',font=small,fill='#e5e2e5')
            clean.stdin.write(image.tobytes())
            compare.stdin.write(pair.tobytes())
    finally:
        for process in (clean,compare):
            process.stdin.close()
            if process.wait():
                raise RuntimeError('FFmpeg failed to encode the Blender renders')
    plate.save(out/'Guest-Lighter-Rig-Stills.jpg',quality=92)
    print(f'Encoded 240 independently evaluated frames ({len(seen)} distinct pixel states) at 60 fps.')


if __name__=='__main__':
    main()
