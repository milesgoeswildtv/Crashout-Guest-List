"""Check that the review encodes, archival sequences and atlas agree."""
import argparse
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile

from PIL import Image, ImageSequence


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('exports',type=Path)
    args=parser.parse_args()
    root=args.exports
    report=json.loads((root/'export-report.json').read_text())
    fps,count=report['fps'],report['frames']
    size=tuple(report['size'])
    seconds=count/fps
    stream=json.loads(subprocess.check_output([
        'ffprobe','-v','error','-select_streams','v:0','-show_entries',
        'stream=duration,nb_frames,codec_name,pix_fmt,width,height,r_frame_rate','-of','json',str(root/'review.mp4')
    ]))['streams'][0]
    assert stream['codec_name']=='h264' and stream['pix_fmt']=='yuv420p'
    assert int(stream['nb_frames'])==count and abs(float(stream['duration'])-seconds)<.002
    assert stream['r_frame_rate']==f'{fps}/1'
    with Image.open(root/'animation.apng') as animation:
        assert animation.size==size and animation.n_frames==count
        assert abs(sum(frame.info['duration'] for frame in ImageSequence.Iterator(animation))/1000-seconds)<.002
        assert animation.mode=='RGBA'
    with Image.open(root/'preview.gif') as preview:
        assert preview.n_frames>1 and 'transparency' in preview.info
        assert abs(sum(frame.info['duration'] for frame in ImageSequence.Iterator(preview))/1000-seconds)<.051
    with Image.open(root/'runtime-candidate.webp') as runtime:
        assert runtime.n_frames>1 and runtime.mode=='RGBA'
    with ZipFile(root/'rgba-frames.zip') as frames:
        assert frames.namelist()==[f'{i:04d}.png' for i in range(count)]
        for i in (0,70,count-1):
            with frames.open(f'{i:04d}.png') as png, Image.open(png) as frame:
                assert frame.mode=='RGBA' and frame.size==size
    with ZipFile(root/'rgba-atlas.zip') as atlas:
        manifest=json.loads(atlas.read('atlas.json'))
        assert atlas.namelist()==manifest['pages']+['atlas.json']
        assert [frame['frame'] for frame in manifest['frames']]==list(range(count))
        for name in manifest['pages']:
            with atlas.open(name) as png, Image.open(png) as page:
                assert page.mode=='RGBA' and max(page.size)<=4096
                for record in (frame for frame in manifest['frames'] if frame['page']==name):
                    x,y,w,h=record['rect']
                    assert (w,h)==size and 0<=x<=page.width-w and 0<=y<=page.height-h
    print(f'Checked {count} RGBA frames, paged PNG atlas, APNG, GIF, WebP and {seconds:g}s H.264 MP4.')


if __name__=='__main__':
    main()
