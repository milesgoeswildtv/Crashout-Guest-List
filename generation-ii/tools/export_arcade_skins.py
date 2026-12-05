"""Materialize isolated arcade skin art and validate future per-look clip registrations."""
import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re

from PIL import Image

from build_review import PROJECT, asset, image_findings

RUNTIME = PROJECT.parent
PUBLIC = RUNTIME / "public"
SLOTS = {"idle", "HIGH", "MID", "LOW"}
ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")


def art_revision(fighter, skin_id, revisions):
    if not revisions:
        raise ValueError(f'{fighter["id"]}/{skin_id} has no master candidate')
    revision = revisions[-1]
    path = asset(PROJECT, Path("characters") / fighter["id"] / "masters" / revision["file"])
    if hashlib.sha256(path.read_bytes()).hexdigest() != revision["sha256"]:
        raise ValueError(f"{path.name} differs from its recorded revision")
    if not all(image_findings(path)["checks"].values()):
        raise ValueError(f"{path.name} failed portrait checks")
    return revision, path


def validate_clips(fighter_id, skin_id, registration, rig, revision):
    if registration is None:
        return {}
    prefix=f"{fighter_id}/{skin_id}"
    if registration["rig"] != rig or registration["artRevision"] != revision:
        raise ValueError(f"{prefix} uses mismatched rig or artwork revision")
    clips = registration["clips"]
    if not clips.keys() <= SLOTS:
        raise ValueError(f"{prefix} has unknown animation keys")
    for slot, clip in clips.items():
        url = clip["src"]
        required = f"/roster/gen2/{fighter_id}/{skin_id}-"
        if not url.startswith(required) or ".." in url or "?" in url or "#" in url:
            raise ValueError(f"{prefix}/{slot} must reference its own appearance assets")
        path = asset(PUBLIC,url.removeprefix("/"))
        kind = clip["kind"]
        expected = {"webp":{"WEBP"},"gif":{"GIF"},"sheet":{"PNG","WEBP"}}.get(kind,set())
        with Image.open(path) as media:
            if media.format not in expected:
                raise ValueError(f"{prefix}/{slot} has an unexpected image format")
            if kind == "sheet":
                values=[clip.get(key) for key in ("frames","columns","width","height","fps")]
                if (not all(type(value) is int and value >= 1 for value in values) or
                    values[0]>240 or values[2]>1024 or values[3]>1024 or values[4]>60):
                    raise ValueError(f"{prefix}/{slot} sheet metadata is invalid")
                frames,columns,width,height,_=values
                if media.width < columns*width or media.height < ((frames+columns-1)//columns)*height:
                    raise ValueError(f"{prefix}/{slot} sheet is missing frames")
            else:
                duration=clip.get("durationMs")
                if media.n_frames < 2 or (slot!="idle" and (type(duration) is not int or duration <= 0)):
                    raise ValueError(f"{prefix}/{slot} needs an animated image and attack duration")
    return clips


def store_art(fighter_id, skin_id, role, source, dims):
    image=source.copy()
    image.thumbnail(dims,Image.Resampling.LANCZOS)
    data=BytesIO()
    image.save(data,"WEBP",quality=88,method=5)
    content=data.getvalue()
    version=hashlib.sha256(content).hexdigest()[:14]
    name=f"roster/gen2/{fighter_id}/{skin_id}-{role}.{version}.webp"
    target=PUBLIC/name
    target.parent.mkdir(parents=True,exist_ok=True)
    if not target.exists():
        target.write_bytes(content)
    return "/"+name


def make_skin(fighter_id, skin_id, label, source, registration, rig):
    revision,path=source
    with Image.open(path) as artwork:
        left,top,right,bottom=artwork.getchannel("A").point(lambda x: 255 if x>=128 else 0).getbbox()
        height=bottom-top
        portrait_size=round(height*.37)
        mid=(left+right)//2
        portrait=artwork.crop((mid-portrait_size//2,top-18,mid+portrait_size//2,top-18+portrait_size))
        return {
            "label":label,"rig":rig,"artRevision":revision["id"],
            "portrait":store_art(fighter_id,skin_id,"portrait",portrait,(246,246)),
            "fullBody":store_art(fighter_id,skin_id,"full",artwork,(500,750)),
            "mirrorSafe":(registration or {}).get("mirrorSafe",False) is True,
            "animations":validate_clips(fighter_id,skin_id,registration,rig,revision["id"])
        }


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--defaults-only",action="store_true",help="Build only default art for a narrow development smoke test")
    options=parser.parse_args()
    roster=json.loads((PROJECT/"manifests/roster.json").read_text())["fighters"]
    motion=json.loads((PROJECT/"manifests/arcade-animations.json").read_text())
    fighters=[]
    available_pairs=set()
    for fighter in roster:
        id=fighter["id"]
        variants={"default":{"label":"Default","revisions":fighter["revisions"]},**fighter.get("skinRevisions",{})}
        if not options.defaults_only and "killer" not in variants:
            raise ValueError(f"{id} needs a Killer skin")
        skins={}
        for skin_id,skin in variants.items():
            if not ID.fullmatch(id) or not ID.fullmatch(skin_id):
                raise ValueError("Invalid stable fighter or skin ID")
            if options.defaults_only and skin_id!="default":
                continue
            source=art_revision(fighter,skin_id,skin["revisions"])
            registration=motion["fighters"].get(id,{}).get(skin_id)
            skins[skin_id]=make_skin(id,skin_id,skin["label"],source,registration,motion["rig"])
            available_pairs.add((id,skin_id))
        fighters.append({
            "id":f"gen2-{id}","name":fighter["name"],"displayName":fighter["name"],
            "generation":2,"availability":"preview","weapon":fighter["equipment"]["guestListEquipment"],
            "biography":fighter["identity"]["personality"],"skins":skins,
        })
    registrations={(id,skin) for id,variants in motion["fighters"].items() for skin in variants}
    if not options.defaults_only and registrations-available_pairs:
        raise ValueError("Animation manifest contains an unknown fighter or skin")
    (RUNTIME/"assets/generation-ii.json").write_text(json.dumps({"fighters":fighters},indent=2,ensure_ascii=False)+"\n")
    print(f"Exported {len(fighters)} staging fighters and {len(available_pairs)} individual appearances.")


if __name__=="__main__":
    main()
