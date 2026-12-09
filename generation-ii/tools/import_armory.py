"""Validate an individual or collection ZIP, then stage immutable draft revisions."""
import argparse
import fcntl
import io
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FAMILIES = {r['fighter_id']: r for r in json.loads((ROOT/'assets/signature-armory.json').read_text())}
OUTFITS = {r['id']: set(r['skins']) for r in json.loads((ROOT/'assets/generation-ii.json').read_text())['fighters']}
SLUG = re.compile(r'[a-z0-9_]{1,80}\Z')
SOCKETS = {'handR','handL','wristR','wristL','footL','footR','chain','projectile','effect','command','rest','forearmL','forearmR','ankleL','ankleR'}
STATES = {'idle','HIGH','MID','LOW'}
LIMIT = 256 * 1024 * 1024

def check(ok, message):
    if not ok:
        raise ValueError(message)

def identifier(value):
    check(isinstance(value,str) and SLUG.fullmatch(value), f'Invalid identifier {value!r}')
    return value

def safe_path(name):
    path = PurePosixPath(name)
    check(not path.is_absolute() and all(re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*', p)
          for p in name.split('/')), f'Unsafe archive path {name!r}')
    return path

def vector(value, size):
    return isinstance(value,list) and len(value)==size and all(type(n) in (float,int) and math.isfinite(n) and abs(n)<=360 for n in value)

def compile_events(poses, family):
    """Turn frame-local spawn/update/retire events into complete drawable poses."""
    active={}
    compiled=[]
    kinds={'state','emit','projectile','extend','return','companion_enter','companion_exit','recover','cleanup'}
    for pose in poses:
        events=pose.get('events',[])
        check(isinstance(events,list) and len(events)<=64,'Invalid presentation event list')
        for event in events:
            kind=event['kind']
            check(kind in kinds,f'Unknown visual event {kind}')
            if kind=='cleanup':
                active.clear()
                continue
            key=identifier(event['id'])
            if kind in ('recover','companion_exit'):
                active.pop(key,None)
            else:
                if kind=='state': check(event['state'] in family['states'],'Unsupported equipment state')
                if kind=='companion_enter': check(family['attachment_type']=='companion','Unexpected companion event')
                active[key]=event['piece']
        compiled.append({'frame':pose['frame'],'sockets':pose['sockets'],'pieces':[*pose.get('pieces',[]),*active.values()]})
    return compiled

def validate_tracks(tracks, outfits, roles):
    check(isinstance(tracks,dict) and set(tracks)==outfits, 'Supply attachment tracks for each compatible outfit')
    for skin, clips in tracks.items():
        check(set(clips)==STATES, f'{skin}: expected idle, HIGH, MID and LOW')
        for move, poses in clips.items():
            check(isinstance(poses,list) and 0<len(poses)<=240, f'{skin}/{move}: missing or oversized pose sequence')
            previous=-1
            for pose in poses:
                frame=pose['frame']
                check(type(frame) is int and previous<frame<240 and (previous!=-1 or frame==0), f'{skin}/{move}: invalid frame {frame}')
                previous=frame
                sockets=pose['sockets']
                check(set(sockets)<=SOCKETS and all(vector(t,4) for t in sockets.values()), 'Invalid socket transform')
                check(isinstance(pose['pieces'],list) and len(pose['pieces'])<=64,'Invalid piece count')
                for piece in pose['pieces']:
                    check(piece['socket'] in sockets and piece['role'] in roles and vector(piece['local'],4),'Missing piece image, socket or local transform')
                    check(all(type(piece[k]) in (int,float) and 0<piece[k]<=4 for k in ('width','height')),'Invalid piece dimensions')
                    if 'points' in piece:
                        check(2<=len(piece['points'])<=32 and all(vector(p,2) for p in piece['points']),'Invalid articulated segment path')

def prepare(z, item, prefix, files, base):
    cosmetic=identifier(item['cosmetic_id'])
    family=FAMILIES.get(item['fighter_id'])
    check(family and item['weapon_id']==family['weapon_id'],f'{cosmetic}: incompatible fighter or family')
    version=item['asset_version']
    check(type(version) is int and version>0 and item['release_status']=='draft','Expected positive integer version and draft status')
    slot=item.get('slot','weapon')
    check(slot in ('weapon','vfx','character','bundle'),'Unknown equipment slot')
    images={}
    roles=item['files']
    required={'hero','thumbnail'}
    if slot=='weapon':
        required.update('preview_'+s for s in OUTFITS[family['rig_id']])
        if len(family['states'])>1:
            required.update('preview_'+state for state in family['states'])
        if family['attachment_type'] in ('dual','gauntlets','gloves','footwear'): required.update(('left','right'))
        if family['attachment_type']=='companion': required.update(('companion','portrait','tags','chain'))
        if family['attachment_type'] in ('whip','chain'): required.update(('preview_extended','preview_coiled'))
    if slot=='vfx':
        required.update('overlay_'+s for s in OUTFITS[family['rig_id']])
    check(required<=roles.keys(),f'{cosmetic}: missing image roles {sorted(required-roles.keys())}')
    payload={}
    for role,meta in roles.items():
        identifier(role)
        path=str(prefix/safe_path(meta['path']))
        check(path in files and path.lower().endswith('.png'),f'{role}: missing PNG {path}')
        data=z.read(path)
        with Image.open(io.BytesIO(data)) as image:
            check(image.format=='PNG' and image.size==(meta['width'],meta['height']) and max(image.size)<=4096 and not image.is_animated,f'{path}: invalid PNG dimensions or format')
            image.load()
            check('A' in image.getbands() and image.getchannel('A').getextrema()[0]<255 and image.getchannel('A').getextrema()[1]>0,f'{path}: expected visible pixels and transparency')
        payload[role+'.png']=data
        images[role]=f'{base}/{cosmetic}/v{version}/{role}.png'
    manifest={'images':images,'development_only':item.get('development_only') is True}
    if slot in ('weapon','vfx'):
        tracks={skin:{move:compile_events(poses,family) for move,poses in clips.items()} for skin,clips in item['tracks'].items()}
        validate_tracks(tracks,OUTFITS[family['rig_id']],roles)
        manifest['tracks']=tracks
        drawn={p['role'] for clips in tracks.values() for poses in clips.values() for pose in poses for p in pose['pieces']}
        if slot=='weapon' and family['attachment_type'] in ('dual','gloves','gauntlets','footwear'):
            check({'left','right'}<=drawn,'Bind both equipment pieces to the rig')
        if family['attachment_type']=='companion' and slot=='weapon':
            check({'tags','chain','companion'}<=drawn,'Bind tags, chain and companion in the same package')
    if slot=='bundle':
        members=item['members']
        check(isinstance(members,list) and 0<len(members)<=100 and len(set(members))==len(members),'Invalid bundle members')
        manifest['members']=[identifier(member) for member in members]
    if slot=='character':
        check(item['outfit'] in OUTFITS[family['rig_id']],'Unknown fighter outfit')
        manifest['outfit']=item['outfit']
    for key in ('display_name','collection_id','rarity'):
        check(isinstance(item[key],str) and 0<len(item[key])<=80,f'Invalid {key}')
    catalog={k:item[k] for k in ('cosmetic_id','fighter_id','collection_id','rarity','display_name')}
    catalog.update(slot=slot,weapon_id=family['weapon_id'] if slot=='weapon' else None,description=item.get('description',''))
    product=item.get('product_id')
    if item.get('acquisition_method')=='purchase':
        import uuid
        product=str(uuid.UUID(product))
    else:
        check(item.get('acquisition_method') in ('included','default') and product is None,'Specify included or purchase with existing product_id')
    targets=item.get('compatibility',[])
    check(isinstance(targets,list) and all(t in FAMILIES for t in targets) and len(set(targets))==len(targets),'Unknown or duplicate compatible fighter')
    check(not (targets and family['attachment_type']=='companion' and slot=='weapon'),'Dog-tag packages are Wescoastin-specific')
    catalog['compatibility']=targets
    catalog['is_default']=item.get('acquisition_method')=='default'
    catalog['product_id']=product
    payload['catalog.json']=json.dumps(catalog,ensure_ascii=False,indent=2).encode()
    payload['revision.json']=json.dumps(dict(cosmetic_id=cosmetic,asset_version=version,release_status='draft',asset_manifest=manifest),ensure_ascii=False).encode()
    # Encode trusted import data as UTF-8 bytes. Identifiers and strings stay data.
    def record(table, name):
        encoded=payload[name].hex()
        return f"select * from jsonb_populate_record(null::public.{table},convert_from(decode('{encoded}','hex'),'UTF8')::jsonb)"
    catalog_row=record('guest_cosmetics','catalog.json')
    revision_row=record('guest_cosmetic_versions','revision.json')
    sql=f"""begin;
insert into public.guest_cosmetics {catalog_row} on conflict(cosmetic_id) do nothing;
do $$ begin
 if not exists(select * from ({catalog_row}) expected intersect select * from public.guest_cosmetics)
 then raise exception 'Existing catalog identity or metadata differs'; end if;
end $$;
insert into public.guest_cosmetic_versions {revision_row};
commit;
"""
    payload['stage.sql']=sql.encode()
    return Path(cosmetic)/f'v{version}',payload

def ingest(archive, destination, base, preview=False):
    check(urlsplit(base).scheme=='https' and urlsplit(base).netloc and not urlsplit(base).query and not urlsplit(base).fragment,'Provide an HTTPS asset base')
    with ZipFile(archive) as z:
        members=z.infolist()
        check(len(members)<=2048 and sum(i.file_size for i in members)<=LIMIT,'Package exceeds entry or size budget')
        files=set()
        for i in members:
            name=i.filename.rstrip('/')
            safe_path(name)
            check(not stat.S_ISLNK(i.external_attr>>16) and not i.flag_bits&1 and name not in files and i.file_size<=32*1024*1024,'Duplicate, linked, encrypted or oversized member: '+name)
            files.add(name)
        manifests=sorted(n for n in files if PurePosixPath(n).name=='manifest.json')
        check(manifests,'Missing manifest.json')
        staged={}
        for name in manifests:
            try:
                item=json.loads(z.read(name))
                path,data=prepare(z,item,PurePosixPath(name).parent,files,base.rstrip('/'))
                check(path.parent not in {p.parent for p in staged},'Duplicate cosmetic ID in collection')
                staged[path]=data
            except (ValueError,TypeError,KeyError,AttributeError,OverflowError) as exc:
                raise ValueError(f'{name}: {exc}') from exc
    if preview:
        return list(map(str,staged))
    destination.mkdir(parents=True,exist_ok=True)
    with (destination/'.import.lock').open('a') as lock, tempfile.TemporaryDirectory(dir=destination) as temp:
        fcntl.flock(lock,fcntl.LOCK_EX)
        for path,data in staged.items():
            check(not (destination/path).exists(),f'{path}: revision exists, increment asset_version')
            folder=Path(temp)/path
            folder.mkdir(parents=True)
            for name,content in data.items(): (folder/name).write_bytes(content)
        installed=[]
        try:
            for path in staged:
                (destination/path.parent).mkdir(exist_ok=True)
                os.rename(Path(temp)/path,destination/path)
                installed.append(path)
        except OSError:
            for path in installed: shutil.rmtree(destination/path)
            raise
    return list(map(str,staged))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip',type=Path)
    parser.add_argument('private_staging',type=Path)
    parser.add_argument('--asset-base',required=True)
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    try: print('\n'.join(ingest(args.zip,args.private_staging,args.asset_base,args.check)))
    except Exception as exc: parser.exit(1,f'Import rejected: {exc}\n')
