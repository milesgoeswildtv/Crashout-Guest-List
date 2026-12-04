"""Assemble the portable review kit from measured pilot renders."""
import argparse
import json
from pathlib import Path
import shutil

from PIL import Image, ImageDraw, ImageFont

SOURCE=Path(__file__).resolve().parent


def comparison(reference, frames, out):
    panel=Image.new('RGB',(1280,646),'#18141e')
    draw=ImageDraw.Draw(panel)
    title=ImageFont.load_default(size=25)
    captions=ImageFont.load_default(size=17)
    draw.text((24,22),'THE PIXEL / IDENTITY & ARTICULATION REVIEW',font=title,fill='#f5e9f6')
    for i,(path,label) in enumerate([
        (reference,'SUPPLIED REFERENCE'),(frames/'0000.png','000 / READY'),
        (frames/'0057.png','057 / WINDUP'),(frames/'0070.png','070 / IMPACT')]):
        with Image.open(path) as image:
            img=image.convert('RGBA')
        img.thumbnail((292,522),Image.Resampling.LANCZOS)
        x=i*320+(320-img.width)//2
        y=71+(522-img.height)//2
        draw.rounded_rectangle((12+i*320,71,307+i*320,593),radius=7,fill='#241b2d')
        panel.paste(img,(x,y),img)
        draw.text((22+i*320,608),label,font=captions,fill='#ffabd4')
    panel.save(out,quality=92)


def put(src, dest):
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(src,dest)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--reference',type=Path,required=True)
    p.add_argument('--clean',type=Path,required=True)
    p.add_argument('--effects',type=Path,required=True)
    p.add_argument('--master',type=Path,required=True)
    args=p.parse_args()
    out=args.output
    clean=args.clean/'rgba-640'
    qc=out/'12_QUALITY_CONTROL'
    put(args.reference,out/'01_MASTER_REFERENCE/source_original.jpeg')
    put(args.clean/'THE_PIXEL_experimental.blend',out/'03_CHARACTER_MODEL/THE_PIXEL_experimental.blend')
    put(SOURCE/'pixel-high.json',out/'08_ANIMATIONS/HIGH/events.json')
    put(SOURCE/'contract.json',out/'contract.json')
    for src in args.master.glob('rgba-3840/*.png'):
        put(src,out/'10_MASTER_EXPORTS/HIGH-4k-samples'/src.name)
    put(args.master/'blender-qc.json',qc/'4k-benchmark.json')
    put(args.clean/'blender-qc.json',qc/'articulation-and-render-qc.json')
    put(clean/'0073.png',qc/'frame-73-clean.png')
    put(args.effects/'rgba-640/0073.png',qc/'frame-73-effects.png')
    comparison(args.reference,clean,qc/'reference-and-stress.jpg')
    clip=json.loads((SOURCE/'pixel-high.json').read_text())
    html=(SOURCE/'review.html').read_text()
    html=html.replace('<script>','<script>\nconst CLIP_EVENTS = '+json.dumps(clip['timing'])+';',1)
    (out/'review.html').write_text(html)
    for name in ('build.py','pixel.py','rig.py','package.py','verify_exports.py','review_kit.py','review.html',
                 'contract.json','pixel-high.json','README.md'):
        put(SOURCE/name,out/'SOURCE'/name)
    put(SOURCE/'README.md',out/'README.md')
    (out/'manifest.json').write_text(json.dumps({
        'guest':clip['guest'],'status':'experimental','runtimeApproval':False,
        'reference':'01_MASTER_REFERENCE/source_original.jpeg',
        'editableModel':'03_CHARACTER_MODEL/THE_PIXEL_experimental.blend',
        'rigContract':'contract.json','clips':{
            'HIGH':{'title':clip['title'],'approval':clip['approval'],'events':'08_ANIMATIONS/HIGH/events.json',
                    'review':'11_GAME_READY_EXPORTS/HIGH-review/review.mp4',
                    'reviewExports':'11_GAME_READY_EXPORTS/HIGH-review/export-report.json'}},
        'qualityControl':{'technical':'12_QUALITY_CONTROL/articulation-and-render-qc.json',
                          'benchmark':'12_QUALITY_CONTROL/4k-benchmark.json',
                          'artistic':'12_QUALITY_CONTROL/reference-and-stress.jpg'}
    },indent=2)+'\n')


if __name__=='__main__':
    main()
