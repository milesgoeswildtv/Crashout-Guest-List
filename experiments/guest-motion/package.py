"""Validate and publish pilot exports without rewriting the editable Blender project."""
import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from PIL import Image

ROOT=Path(__file__).resolve().parent


def read_metadata(path):
    contract=json.loads((ROOT/'contract.json').read_text())
    clip=json.loads(path.read_text())
    markers=clip['timing']
    frames=contract['canvas']['frameCount']
    if clip['category'] not in contract['categories']:
        raise ValueError('Unknown animation category')
    ticks=[m['frame'] for m in markers]
    if ticks != sorted(ticks) or ticks[0]!=0 or ticks[-1]!=frames:
        raise ValueError('Event markers must be sorted with exact opening and closing boundaries')
    if markers[0]['type']!='ANIMATION_START' or markers[-1]['type']!='ANIMATION_END':
        raise ValueError('Expected ANIMATION_START and ANIMATION_END at sequence boundaries')
    for marker in markers:
        if marker['type'] not in contract['eventTypes'] or not 0<=marker['frame']<=frames:
            raise ValueError(f'Invalid event: {marker}')
    window={m['type']:m['frame'] for m in markers}
    if clip['category']!='IDLE':
        attack=('ANTICIPATION_START','ACTIVE_START','IMPACT','ACTIVE_END','RECOVERY_START','RECOVERY_END')
        if any(event not in window for event in attack):
            raise ValueError('Missing an anticipation, active, impact or recovery marker')
        if list(window[event] for event in attack)!=sorted(window[event] for event in attack) or window['IMPACT']==window['ACTIVE_END']:
            raise ValueError('Impact must be inside the active window and before recovery')
    return contract,clip


def inspect_frames(source, canvas, review):
    paths=sorted(source.glob('*.png'))
    expected=[f'{i:04d}.png' for i in range(canvas['frameCount'])]
    if [path.name for path in paths]!=expected:
        raise ValueError('Render must contain exactly frames 0000 through 0239')
    resolution=None
    unique=set()
    edges=[]
    for frame,path in enumerate(paths):
        with Image.open(path) as image:
            size=image.size
            if resolution is None:
                resolution=size
            if image.mode!='RGBA' or size!=resolution:
                raise ValueError(f'{path.name}: inconsistent dimensions or missing RGBA')
            if size[0]*16!=size[1]*9 or (not review and size!=(canvas['width'],canvas['height'])):
                raise ValueError('Master frames must be 2160 × 3840. Use --review for an explicitly labeled proxy.')
            alpha=image.getchannel('A')
            bbox=alpha.getbbox()
            if not bbox or alpha.getextrema()[0]!=0:
                raise ValueError(f'{path.name}: missing subject or background transparency')
            if bbox[0]==0 or bbox[1]==0 or bbox[2]==size[0] or bbox[3]==size[1]:
                edges.append(frame)
            unique.add(hashlib.sha256(image.tobytes()).hexdigest())
    if len(unique) < canvas['fps']:
        raise ValueError('Motion render lacks enough unique evaluated frames')
    return paths,resolution,{'uniqueSamples':len(unique),'edgeContactFrames':edges}


def encode(pattern, out, size, fps, is_idle):
    ffmpeg=['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-filter_complex_threads','2','-filter_threads','2']
    source=['-framerate',str(fps),'-i',str(pattern)]
    w,h=size

    def run(args):
        subprocess.run(ffmpeg+args,check=True)

    run(source+['-c:v','apng','-plays','0' if is_idle else '1','-f','apng',str(out/'animation.apng')])
    run(source+['-filter_complex','fps=20,scale=270:-2:flags=lanczos,split[a][b];[a]palettegen=reserve_transparent=1[p];'
                '[b][p]paletteuse=alpha_threshold=96','-loop','0' if is_idle else '-1',str(out/'preview.gif')])
    if w>720:
        scale='[1:v]scale=720:1280:flags=lanczos[fg]'
    else:
        scale='[1:v]null[fg]'
    w,h=min(w,720),min(h,1280)
    run(['-f','lavfi','-i',f'color=c=0x241b2d:size={w}x{h}:rate={fps}']+source+
        ['-filter_complex',f'{scale};[0:v][fg]overlay=shortest=1:format=auto,format=yuv420p',
         '-c:v','libx264','-threads','2','-crf','17','-movflags','+faststart',str(out/'review.mp4')])
    run(source+['-vf',f'fps=30,scale={min(size[0],360)}:-2:flags=lanczos,format=bgra',
        '-c:v','libwebp_anim','-lossless','0','-compression_level','4','-quality','85',
        '-loop','0' if is_idle else '1',str(out/'runtime-candidate.webp')])


def atlas(paths,out,size,fps,max_size):
    width,height=size
    if width>max_size or height>max_size:
        raise ValueError('A complete frame does not fit the atlas limit')
    cols,rows=max_size//width,max_size//height
    per_page=cols*rows
    manifest={'frameSize':list(size),'fps':fps,'pages':[],'frames':[]}
    with ZipFile(out,'w',compression=ZIP_STORED) as archive:
        for offset in range(0,len(paths),per_page):
            chunk=paths[offset:offset+per_page]
            page_name=f'page-{len(manifest["pages"]):03}.png'
            page=Image.new('RGBA',(min(cols,len(chunk))*width,((len(chunk)+cols-1)//cols)*height))
            for i,path in enumerate(chunk):
                x,y=(i%cols)*width,(i//cols)*height
                with Image.open(path) as image:
                    page.paste(image,(x,y))
                manifest['frames'].append({'frame':offset+i,'page':page_name,'rect':[x,y,width,height]})
            buffer=BytesIO()
            page.save(buffer,'PNG',compress_level=3)
            archive.writestr(page_name,buffer.getvalue())
            manifest['pages'].append(page_name)
        archive.writestr('atlas.json',json.dumps(manifest,indent=2)+'\n')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--clip',type=Path,default=ROOT/'pixel-high.json')
    parser.add_argument('--review',action='store_true')
    parser.add_argument('--atlas-size',type=int,default=4096,choices=[1024,2048,4096])
    options=parser.parse_args()
    contract,clip=read_metadata(options.clip)
    canvas=contract['canvas']
    paths,size,validation=inspect_frames(options.source,canvas,options.review)
    if not options.review and validation['edgeContactFrames']:
        raise ValueError('Archival export rejected because the silhouette touches the frame edge')
    out=options.output
    out.mkdir(parents=True,exist_ok=True)
    fps=canvas['fps']
    encode(options.source/'%04d.png',out,size,fps,clip['category']=='IDLE')
    with ZipFile(out/'rgba-frames.zip','w',compression=ZIP_DEFLATED,compresslevel=3) as frames:
        for path in paths:
            frames.write(path,path.name)
    atlas(paths,out/'rgba-atlas.zip',size,fps,options.atlas_size)
    report={'asset':clip,'mode':'review proxy' if options.review else 'master','size':size,
            'frames':len(paths),'fps':fps,'technical':validation,'artisticApproval':'pending'}
    (out/'export-report.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':
    main()
