"""Build a private, development-only ZIP for exercising every socket and default family."""
import argparse
import io
import json
from zipfile import ZipFile, ZIP_DEFLATED
from PIL import Image, ImageDraw
from import_armory import FAMILIES, OUTFITS

def create(path):
    with ZipFile(path,'x',ZIP_DEFLATED) as z:
        for family in FAMILIES.values():
            fighter=family['fighter_id']
            outfits=OUTFITS[family['rig_id']]
            roles={'hero','thumbnail','primary','secondary','effect','projectile','link','companion','portrait','tags','chain','left','right','preview_extended','preview_coiled'}
            roles.update('preview_'+s for s in [*outfits,*family['states']])
            files={}
            for role in sorted(roles):
                image=Image.new('RGBA',(192,64))
                draw=ImageDraw.Draw(image)
                draw.rectangle((2,2,188,60),outline='magenta',width=3)
                draw.text((8,10),'DEV ONLY / '+fighter,fill='white')
                draw.text((8,32),role,fill='magenta')
                buf=io.BytesIO()
                image.save(buf,'PNG')
                z.writestr(f'{fighter}/{role}.png',buf.getvalue())
                files[role]=dict(path=role+'.png',width=192,height=64)
            sockets={s:[.3+.4*i,.84 if s.startswith('foot') else .55,0,1] for i,s in enumerate(family['sockets'])}
            def piece(role,socket):
                return dict(role=role,socket=socket,local=[0,0,0,1],width=.18,height=.08)
            pieces=[piece('primary' if i==0 else 'secondary',socket) for i,socket in enumerate(sockets)]
            if family['attachment_type'] in ('dual','gloves','gauntlets','footwear'):
                pieces=[piece(role,socket) for role,socket in zip(('left','right'),sockets)]
            if family['attachment_type']=='companion':
                pieces=[piece('tags','rest'),piece('chain','rest')]
            rest=dict(frame=0,sockets=sockets,pieces=pieces)
            socket=family['sockets'][-1]
            kind={'companion':'companion_enter','projectile':'projectile','whip':'extend','chain':'extend'}.get(family['attachment_type'],'emit')
            extra=piece({'companion_enter':'companion','projectile':'projectile','extend':'link','emit':'effect'}[kind],socket)
            if kind=='extend': extra['points']=[[0,0],[.12,-.02],[.2,.05],[.3,.03]]
            attack=[rest,dict(frame=4,sockets=sockets,pieces=pieces,events=[dict(kind=kind,id='accent',piece=extra)]),
                    dict(frame=12,sockets=sockets,pieces=pieces,events=[{'kind':'cleanup'}]),dict(frame=17,sockets=sockets,pieces=pieces)]
            clips={'idle':[rest],'HIGH':attack,'MID':attack,'LOW':attack}
            item=dict(cosmetic_id='dev_'+family['weapon_id'],fighter_id=fighter,weapon_id=family['weapon_id'],
                      display_name='DEV ONLY '+family['display_name'],release_status='draft',development_only=True,
                      rarity='TEST',collection_id='DEVELOPMENT',asset_version=1,acquisition_method='included',
                      files=files,tracks={o:clips for o in outfits})
            z.writestr(f'{fighter}/manifest.json',json.dumps(item))
if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('output_zip')
    create(cli.parse_args().output_zip)
