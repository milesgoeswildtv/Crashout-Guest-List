"""Reconstruct the supplied lighter Guest and render an editable entrance test."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

SOURCE=Path(__file__).resolve().parent
sys.path.insert(0,str(SOURCE))
from build import check_contract, key
from rig import armature, ball, box, camera_scene, control, ik, limb, line, material, poly, profile, rigid


def sculpture():
    makes={
        'leather':'282028','cloth':'19161C','fold':'41313A','rust':'873030','scarlet':'CF4D46',
        'skin':'CA8F73','shade':'A06151','lips':'7B433B','ink':'272025','steel':'BDAFA8',
        'brass':'D49E51','brass_dark':'886341','shirt':'251D23','ash':'E1C185',
        'red':'B83D37','dark_red':'622937','pale_hair':'EAB482','smoke':'564044',
        'orange':'FFA443','hot':'FFF4C4','lens':'191720'}
    return {name:material(name,color) for name,color in makes.items()}


def skeleton():
    base={
        'ROOT':((0,0,0),(0,0,.18),None),
        'PELVIS':((0,0,1.075),(0,0,1.18),'ROOT'),
        'SPINE_LOW':((0,0,1.18),(0,0,1.30),'PELVIS'),
        'SPINE_MID':((0,0,1.30),(0,0,1.44),'SPINE_LOW'),
        'CHEST':((0,0,1.44),(0,0,1.62),'SPINE_MID'),
        'NECK':((0,0,1.62),(0,0,1.75),'CHEST'),
        'HEAD':((0,0,1.75),(0,0,2.02),'NECK'),
        'HAIR_FRONT':((0,0,2.03),(.02,-.06,1.95),'HEAD'),
        'BLAZER_TAIL':((0,.02,1.22),(0,.02,1.08),'PELVIS'),
        'WAIST_CHAIN':((0,-.12,1.105),(-.10,-.14,.96),'PELVIS')}
    coords={}
    for side,sign in [('L',-1),('R',1)]:
        shoulder=(sign*.247,0,1.56)
        elbow=(-.345,-.031,1.31) if side=='L' else (.323,-.010,1.29)
        wrist=(-.444,-.229,1.47) if side=='L' else (.254,-.191,1.12)
        knuckles=(-.435,-.255,1.546) if side=='L' else (.254,-.23,1.047)
        hip=(sign*.109,0,1.06)
        knee=(sign*.171,-.062,.611)
        ankle=(sign*.220,.007,.137)
        toe=(sign*.237,-.166,.076)
        coords[side]=(Vector(shoulder),Vector(elbow),Vector(wrist),Vector(knuckles),Vector(hip),
                      Vector(knee),Vector(ankle),Vector(toe))
        for name,head,tail,parent in [
            ('CLAVICLE',(0,0,1.579),shoulder,'CHEST'),('UPPER_ARM',shoulder,elbow,side+'_CLAVICLE'),
            ('FOREARM',elbow,wrist,side+'_UPPER_ARM'),('HAND',wrist,knuckles,side+'_FOREARM'),
            ('THIGH',hip,knee,'PELVIS'),('SHIN',knee,ankle,side+'_THIGH'),('FOOT',ankle,toe,side+'_SHIN'),
            ('TOE',toe,(toe[0],toe[1]-.075,toe[2]),side+'_FOOT')]:
            base[f'{side}_{name}']=(head,tail,parent)
    return armature(base),coords


def stroke(name, points, width, mat, rig, bone, ends=.65):
    return line(name,[(p,ends if i in (0,len(points)-1) else 1) for i,p in enumerate(points)],
                width,mat,rig,bone)


def ring(name, center, width, height, tube, mat, rig, bone, phase=0):
    coords=[]
    for j in range(9):
        angle=2*math.pi*j/8
        coords.append((center[0]+width*math.cos(angle),center[1]+phase*width*math.cos(angle),
                       center[2]+height*math.sin(angle)))
    return stroke(name,coords,tube,mat,rig,bone,1)


def wardrobe(rig,joints,m):
    jacket=[
        (0,.014,1.075,.186,.107),(0,.009,1.119,.219,.130),(0,0,1.178,.216,.140),
        (0,0,1.256,.210,.144),(0,0,1.335,.218,.151),(0,.003,1.417,.234,.146),
        (0,.014,1.509,.255,.145),(0,.012,1.556,.263,.122),(0,.019,1.601,.215,.100),
        (0,.028,1.632,.104,.077)]
    skinning=[
        {'PELVIS':.72,'BLAZER_TAIL':.28},{'PELVIS':1},{'PELVIS':.48,'SPINE_LOW':.52},
        {'SPINE_LOW':.77,'SPINE_MID':.23},{'SPINE_MID':.9,'CHEST':.1},
        {'SPINE_MID':.49,'CHEST':.51},*([{'CHEST':1}]*4)]
    profile('Weighted leather jacket',jacket,[m['leather'],m['fold'],m['cloth']],rig,skinning,
            [2,1,0,0,0,0,0,1,0],radial=44)
    profile('Cargo waist and belt',[(0,0,1.007,.164,.101),(0,0,1.049,.198,.125),
        (0,0,1.112,.193,.130),(0,0,1.140,.183,.118)],[m['cloth'],m['leather']],rig,'PELVIS',[0,1,0])
    profile('Padded hood',[(0,.09,1.515,.172,.098),(0,.089,1.588,.164,.097),(0,.077,1.646,.145,.088),
        (0,.069,1.69,.105,.072)], [m['cloth'],m['fold']],rig,'CHEST',[0,1,0])
    profile('Neck',[(0,.007,1.577,.074,.073),(0,0,1.762,.068,.060)], [m['skin']],rig,'NECK')
    poly('Left lapel',[(-.066,-.126,1.575),(-.202,-.101,1.532),(-.158,-.130,1.329),
                      (-.091,-.152,1.429)],m['cloth'],rig,'CHEST')
    poly('Right lapel',[(.067,-.126,1.575),(.202,-.101,1.523),(.156,-.13,1.35),
                        (.105,-.150,1.438)],m['cloth'],rig,'CHEST')
    for sign in (-1,1):
        x=sign*.10
        for z,y,bone in [(1.514,-.134,'CHEST'),(1.421,-.147,'CHEST'),(1.337,-.157,'SPINE_MID'),(1.248,-.155,'SPINE_LOW')]:
            stroke('Red topstitch rail',[(x-sign*.019,y,z-.044),(x,y-.007,z),(x+sign*.019,y+.004,z+.039)],.004, m['rust'],rig,bone,1)
        for i in range(3):
            z=1.522-i*.059
            bx=sign*(.183-i*.010)
            y=-.113-i*.008
            box('Leather buckle strap',(bx,y,z),(.054,.017,.028),m['cloth'],rig,'CHEST',.003)
            ring('Square-edge strap hardware',(bx,y-.013,z),.021,.013,.0049,m['steel'],rig,'CHEST')
        stroke('Diagonal pocket seam',[(sign*.174,-.114,1.272),(sign*.137,-.139,1.247),
               (sign*.110,-.153,1.227)],.004,m['fold'],rig,'SPINE_LOW')
    for i in range(18):
        y=-.138-.024*math.sin(i*math.pi/17)
        x=.031+.062*math.sin(i*1.67)
        z=1.157+i*.022
        r=.012+(i%4)*.006
        poly('Paint across the black jacket',[(x-r,y,z),(x-r*.42,y-.002,z+r*.56),(x+r*.32,y-.001,z+r*.15),
            (x+r,y,z-r*.87),(x,y-.002,z-r*.48)],m['rust' if i%3 else 'scarlet'],rig,
             'SPINE_LOW' if z<1.30 else 'SPINE_MID' if z<1.407 else 'CHEST')
    for row in range(2):
        for i in range(14):
            x=(i-6.5)*.015
            z=1.589- row*.018-(.048+row*.034)*(1-(x/.112)**2)
            ring('Layered neck chain',(x,-.144-(row*.005),z),.008,.006,.0018,m['steel'],rig,'CHEST',.5 if i%2 else -.65)
    box('Chain pendant',(.022,-.161,1.449),(.026,.010,.055),m['steel'],rig,'CHEST',.005)
    for i in range(19):
        t=i/18
        x,z=-.030-.174*t,1.104-.16*t-.021*math.sin(math.pi*t)
        ring('Swinging wallet chain',(x,-.143+.027*t,z),.0075,.011,.0024,m['steel'],rig,'WAIST_CHAIN',.45 if i%2 else -.8)
    for side,(s,e,w,h,hip,knee,ankle,toe) in joints.items():
        u,f,hand=side+'_UPPER_ARM',side+'_FOREARM',side+'_HAND'
        thigh,shin,foot=side+'_THIGH',side+'_SHIN',side+'_FOOT'
        sign=-1 if side=='L' else 1
        left=side=='L'
        sleeve=[
            (s+Vector((-sign*.043,0,.021)),.066,.073,{'CHEST':.76,u:.24}),
            (s,.107,.100,{'CHEST':.40,u:.60}),
            (s.lerp(e,.29),.098,.092,{u:1}),
            (s.lerp(e,.67),.088,.078,{u:.85,f:.15}),
            (e,.079,.071,{u:.52,f:.48}),
            (e.lerp(w,.30),.075,.068,{u:.12,f:.88}),
            (e.lerp(w,.45),.071,.064,{f:1}),
            (e.lerp(w,.53 if left else .74),.067,.058,{f:1}),
            (e.lerp(w,.57 if left else .88),.058,.050,{f:1}),
            (e.lerp(w,.62 if left else .92),.054,.046,{f:1})]
        limb(side+' weighted biker sleeve',sleeve,[m['leather'],m['cloth']],rig,[0,0,0,0,0,0,0,0,1])
        limb(side+' exposed forearm',[
            (e.lerp(w,.43 if left else .78),.052,.041,{f:1}),
            (e.lerp(w,.74 if left else .89),.043,.037,{f:1}),
            (w,.036,.031,{f:1})],[m['skin']],rig)
        for i in range(4):
            p=e.lerp(w,.68+i*.062)-Vector((0,.038,0))
            if left:
                stroke('Tattooed accent',[p+Vector((-.025,0,-.031)),p+Vector((-.021,-.006,.013)),
                    p+Vector((.015,-.004,.018)),p+Vector((.020,0,-.015))],.004,m['ink'],rig,f,.5)
        for i in range(2):
            center=w.lerp(e,.08+i*.06)
            ring('Wrist chain or watch',(center.x,center.y-.025,center.z),.044,.014,.005,
                m['steel' if i==0 else 'ink'],rig,f,.4)
        palm=w.lerp(h,.52)
        ball(side+' palm',palm,(.040,.037,.058),m['skin'],rig,hand)
        for i in range(4):
            x=(i-1.5)*.015
            curled=Vector((x,-.026,.002)) if left else Vector((x,.010,.010))
            start=palm+Vector((x,-.024,0))
            tip=h+curled+Vector((x*.22,0,-abs(i-1.4)*.005))
            stroke(side+' sculpted bent finger',[start,tip+Vector((0,-.010,.014)),tip],.010,m['skin'],rig,hand)
            if i in (1,3):
                ring('Clasp ring',(tip.x,tip.y-.008,tip.z+.003),.011,.008,.003,m['steel'],rig,hand)
        start=palm+Vector((sign*.031,-.011,-.008))
        thumb=h+Vector((sign*.026,-.030,-.014))
        stroke(side+' thumb', [start,start.lerp(thumb,.47)+Vector((0,-.012,0)),thumb],.015,m['skin'],rig,hand)
        pants=[]
        for t in [0,.10,.23,.33,.46,.62,.76,.89,.98,1]:
            mix=max(0,(t-.84)/.32)
            radius=(.127-.039*t)+(.009 if t in (.23,.33,.76) else 0)
            pants.append((hip.lerp(knee,t),radius,radius*.84,{thigh:1-mix,shin:mix}))
        for t in [.085,.19,.32,.45,.60,.76,.87,.94,1]:
            mix=max(0,.5-3.4*t)
            radius=.081-.019*t+(.009 if t in (.19,.45,.87) else 0)
            pants.append((knee.lerp(ankle,t),radius,radius*.92,{thigh:mix,shin:1-mix}))
        limb(side+' skinned cargo pants',pants,[m['leather']],rig)
        pocket=hip.lerp(knee,.44)
        box('Cargo pocket',(pocket.x+sign*.035,-.098,pocket.z),(.133,.034,.126),m['leather'],rig,thigh,.013)
        box('Pocket flap',(pocket.x+sign*.032,-.12,pocket.z+.050),(.133,.022,.039),m['fold'],rig,thigh,.009)
        ring('Pocket clasp',(pocket.x+sign*.037,-.137,pocket.z+.01),.013,.017,.004,m['steel'],rig,thigh)
        for i in range(5):
            p=hip.lerp(knee,.22+.13*i)
            d=.008+.003*(i%3)
            px=p.x-sign*.051
            y=p.y-.086
            poly('Red paint on cargos',[(px-d,y,p.z+d),(px+d,y,p.z+d*.25),(px+d*.10,y,p.z-d*1.5),
                 (px-d*.2,y,p.z-d*.38)],m['rust'],rig,thigh)
        x,y,_=ankle
        profile(side+' heavy lace-up boot',[(x,y-.068,.053,.097,.163),(x,y-.067,.094,.091,.156),
            (x,y-.073,.129,.087,.130),(x,y-.042,.159,.075,.096),(x,y-.012,.201,.073,.080),
            (x,y-.006,.266,.071,.069)],[m['leather'],m['fold']],rig,foot,[0,0,1,0,0],radial=30)
        profile('Platform tread',[(x,y-.067,.007,.109,.169),(x,y-.067,.022,.109,.168),
            (x,y-.064,.054,.098,.161)],[m['cloth'],m['fold']],rig,foot,[0,1])
        for i in range(5):
            for side_offset in (-.070,.070):
                box('Sole tread block',(x+side_offset,y-.183+.045*i,.025),(.038,.030,.035),m['cloth'],rig,foot,.004)
            stroke('Silver boot lace',[(x-.026,y-.155+.016*i,.128+.019*i),
                   (x,y-.16+.018*i,.134+.019*i),(x+.026,y-.155+.016*i,.14+.019*i)],
                   .0033,m['steel'],rig,foot)


def portrait(rig,m):
    profile('Angular jaw and face',[
        (0,-.043,1.712,.038,.038),(0,-.032,1.733,.070,.060),(0,-.016,1.761,.104,.082),
        (0,-.003,1.801,.116,.103),(0,.003,1.847,.126,.106),(0,.013,1.911,.119,.104),
        (0,.026,1.973,.107,.092),(0,.035,2.023,.069,.049),(0,.033,2.046,.028,.028)],
        [m['skin'],m['shade']],rig,'HEAD',[1,0,0,0,0,0,0,0],radial=54)
    ball('Sharp nose ridge',(0,-.109,1.816),(.025,.026,.043),m['skin'],rig,'HEAD')
    ball('Nose tip',(0,-.135,1.789),(.024,.022,.017),m['skin'],rig,'HEAD')
    stroke('Mouth crease',[(-.040,-.104,1.761),(-.010,-.117,1.759),(.020,-.117,1.759),(.044,-.103,1.766)],
           .006,m['lips'],rig,'HEAD')
    stroke('Chin rim',[(-.033,-.100,1.737),(0,-.106,1.727),(.033,-.099,1.737)],.005,m['shade'],rig,'HEAD')
    for s in (-1,1):
        ball('Angular ear',(s*.121,.012,1.824),(.026,.021,.039),m['skin'],rig,'HEAD')
        stroke('Shaded jaw scrub',[(s*.028,-.100,1.727),(s*.065,-.090,1.740),
            (s*.087,-.073,1.764),(s*.102,-.053,1.792)],.006,m['shade'],rig,'HEAD')
        frame=[(s*.015,-.132,1.863),(s*.036,-.138,1.877),(s*.111,-.083,1.889),
               (s*.122,-.068,1.878),(s*.109,-.092,1.841),(s*.038,-.136,1.830),
               (s*.022,-.135,1.838)]
        poly('Dark squared sunglasses',frame,m['lens'],rig,'HEAD')
        stroke('Charcoal glasses frame',frame+[frame[0]],.0064,m['ink'],rig,'HEAD',1)
        stroke('Lens reflection',[(s*.038,-.142,1.861),(s*.067,-.127,1.865),(s*.106,-.097,1.874)],
               .0033,m['fold'],rig,'HEAD',.30)
        stroke('Sunglasses temple',[(s*.114,-.077,1.876),(s*.129,-.022,1.86),(s*.139,.021,1.852)],
               .006,m['ink'],rig,'HEAD')
    stroke('Glasses bridge',[(-.018,-.136,1.859),(0,-.151,1.861),(.019,-.137,1.860)],.005,m['ink'],rig,'HEAD',1)
    stroke('Red temple marking',[(.078,-.080,1.956),(.091,-.089,1.935),(.083,-.092,1.909)],
           .0043,m['rust'],rig,'HEAD',.42)
    profile('Close hair shape',[(0,.064,1.861,.097,.063),(0,.059,1.919,.139,.104),
        (0,.039,1.991,.126,.108),(0,.033,2.041,.102,.094),(0,.024,2.069,.072,.061)],
        [m['dark_red'],m['red']],rig,'HEAD',[0,0,1,1],radial=40)
    for i in range(14):
        x=(i-6.8)*.019
        lean=-1 if i<4 else 1
        tip=(x*.82+lean*.051,-.107+.018*abs(x)/.1,1.922+.025*((i*11)%7)/7)
        points=[(x*.59,.059,2.044),(x*.80,.016,2.086+.012*math.sin(i)),
                (x+.034,-.055,2.055+.009*math.cos(i)),tip]
        color='pale_hair' if i in (6,7,10) else 'red'
        line('Red or bleached swept hair lock',list(zip(points,[.72,1,.68,.055])),
             .020 if color=='red' else .015,m[color],rig,'HAIR_FRONT')
        stroke('Hair rim strand',[(x,y-.009,z+.004) for x,y,z in points],.0036,m[color],rig,'HAIR_FRONT',.2)
    for side in (-1,1):
        for i in range(4):
            strand=[((side*(.059+i*.012),.033,2.066-i*.006),.56),
                    ((side*(.125+i*.007),.005,2.034-i*.011),1),
                    ((side*(.150+i*.006),-.018,1.991-i*.016),.60),
                    ((side*(.143+i*.008),-.027,1.954-i*.016),.04)]
            line('Tapered temple hair',strand,.013,m['red' if i % 3 else 'dark_red'],rig,'HAIR_FRONT')


def orient(obj, bone, rotate_identity, order='XYZ'):
    obj.rotation_mode=order
    obj.rotation_euler=rotate_identity.to_euler(order)
    match=bone.constraints.new('COPY_ROTATION')
    match.target=obj
    match.target_space=match.owner_space='WORLD'


def controls(rig,joints):
    sockets={}
    for side,sign in [('L',-1),('R',1)]:
        _,_,w,h,_,_,a,_=joints[side]
        wrist=control(side+'_WRIST_IK',w)
        pole=control(side+'_ELBOW_POLE',(sign*.62,.14,1.31))
        base=rig.data.bones[side+'_HAND'].matrix_local.to_quaternion()
        orient(wrist,rig.pose.bones[side+'_HAND'],base)
        # Keep the guard elbow below the wrist and outside the ribcage as the hand rises.
        ik(rig.pose.bones[side+'_FOREARM'],wrist,pole,math.radians(90 if side=='L' else 45))
        foot=control(side+'_ANKLE_IK',a)
        orient(foot,rig.pose.bones[side+'_FOOT'],rig.data.bones[side+'_FOOT'].matrix_local.to_quaternion())
        knee=control(side+'_KNEE_POLE',(sign*.26,-.75,.59))
        ik(rig.pose.bones[side+'_SHIN'],foot,knee,math.radians(-90 if side=='L' else 90))
        hand_socket=control('HAND_'+side+'_WEAPON_SOCKET',h)
        bpy.context.view_layer.update()
        rigid(hand_socket,rig,side+'_HAND')
        sockets[side]=(wrist,foot,base,hand_socket)
    for kind,z in [('HIGH',1.77),('MID',1.26),('LOW',.47)]:
        control('FX_'+kind+'_ZONE',(.65,-.23,z))
    return sockets


def lighter(rig,joints,m):
    # At bind, the case is inside the left fingers. Entire assembly follows its hand bone.
    h=joints['L'][3]
    origin=h+Vector((.007,-.030,.020))
    prop=control('WEAPON_ROOT',origin)
    bpy.context.view_layer.update()
    rigid(prop,rig,'L_HAND')
    lid=control('LIGHTER_LID_HINGE',(-.028,0,.024),prop)
    def mount(name,c,size,mat,parent,bevel=.004):
        obj=box(name,c,size,m[mat],bevel=bevel)
        obj.parent=parent
        return obj
    mount('Worn brass lighter casing',(0,0,-.012),(.056,.032,.069),'brass',prop,.006)
    mount('Patina inlay',(.001,-.017,-.012),(.042,.004,.051),'brass_dark',prop,.002)
    mount('Brushed front face',(.001,-.019,-.010),(.035,.003,.044),'brass',prop,.002)
    for i,(x,z,w) in enumerate([(-.007,.006,.014),(.008,-.007,.011),(-.006,-.020,.020)]):
        mark=mount('Etched engraving',(x,-.021,z),(w,.002,.003),'ink',prop,.0008)
        mark.rotation_euler.y=(i-1)*.35
    mount('Burner cage',(0,0,.030),(.036,.028,.026),'steel',prop,.003)
    for i in range(3):
        mount('Vent mark',(-.010+i*.010,-.0145,.034),(.005,.002,.009),'ink',prop,.001)
    mount('Rigid brass lid',(.028,0,.014),(.056,.035,.029),'brass',lid,.004)
    mount('Lid hinge barrel',(-.027,0,.024),(.012,.038,.009),'brass_dark',prop,.003)
    for name,pos in [('WEAPON_TRAIL_START',(-.027,0,-.039)),('WEAPON_TRAIL_END',(.028,0,.042)),
                     ('FX_WEAPON',(0,0,.052))]:
        control(name,pos,prop)
    flame=control('PRACTICAL_FLAME',(0,-.002,.045),prop)
    for name,w,h,mat in [('Amber flame silhouette',.013,.053,'orange'),('Ivory flame core',.007,.037,'hot')]:
        shape=profile(name,[(0,0,0,w*.25,w*.19),(0,0,h*.20,w,w*.71),(.001,0,h*.53,w*.74,w*.50),
             (.004,0,h,w*.02,w*.02)],[m[mat]],rig,None,radial=20)
        shape.parent=flame
    tag=control('DANGLING_TAG',(-.022,0,-.044),prop)
    for i in range(4):
        drop=ball('Tag chain steel',(.003,0,-.014*i),(.006,.004,.008),m['steel'])
        drop.parent=tag
    mount('Rectangular brass tag',(.012,0,-.080),(.033,.008,.046),'brass',tag,.004)
    mount('Tag edge stamp',(.012,-.005,-.080),(.023,.002,.007),'brass_dark',tag,.002)
    return lid,flame,tag


def animate(scene,rig,joints,sockets,lid,flame,tag):
    # Each performance key describes a performed beat. Left arm carries the lighter.
    # frame, hip shift, chest yaw, head yaw, head lean, left wrist, right wrist
    beats=[
        (0,(-.025,0,-.018),-7,-19,13,(-.437,-.225,1.48),(.254,-.190,1.12)),
        (25,(-.037,0,-.023),-9,-24,15,(-.433,-.244,1.492),(.251,-.197,1.115)),
        (42,(-.033,0,-.023),-7,-23,12,(-.421,-.239,1.497),(.253,-.190,1.119)),
        (53,(-.025,0,-.022),-5,-19,10,(-.418,-.243,1.51),(.253,-.185,1.124)),
        (59,(-.018,.003,-.024),-3, -7, 6,(-.423,-.245,1.51),(.255,-.184,1.129)),
        (72,(.018,.003,-.035),4, 11, 5,(-.437,-.207,1.453),(.285,-.204,1.225)),
        (85,(.056,-.020,-.065),14,18,3,(-.429,-.198,1.35),(.330,-.260,1.39)),
        (103,(.097,-.060,-.123),21,19,-6,(-.363,-.175,1.193),(.372,-.299,1.54)),
        (112,(.103,-.067,-.145),25,20,-9,(-.346,-.158,1.155),(.389,-.317,1.52)),
        (130,(.097,-.052,-.105),21,23,-6,(-.355,-.177,1.169),(.363,-.292,1.55)),
        (161,(.087,-.057,-.123),19,18,-4,(-.352,-.184,1.157),(.371,-.300,1.534)),
        (193,(.093,-.052,-.113),20,19,-6,(-.362,-.180,1.163),(.365,-.292,1.55)),
        (239,(.088,-.057,-.124),19,18,-4,(-.353,-.184,1.154),(.370,-.300,1.535))]
    for frame,hip,twist,look,lean,left,right in beats:
        pelvis=rig.pose.bones['PELVIS']
        pelvis.location=pelvis.bone.matrix_local.to_3x3().inverted()@Vector(hip)
        for name,angles in {
            'PELVIS':(-hip[2]*15,twist*.22,hip[0]*22),
            'SPINE_LOW':(0,twist*.16,hip[0]*25),
            'SPINE_MID':(hip[2]*42,twist*.18,hip[0]*12),
            'CHEST':(hip[2]*64,twist*.45,hip[0]*20),
            'NECK':(abs(lean)*-.24,lean*.17,lean*.24),
            'HEAD':(-6+lean*.56,look,lean*.74),
            'L_CLAVICLE':(lean*.14,0,-hip[0]*18),
            'R_CLAVICLE':(hip[0]*15,twist*.15,hip[0]*22),
        }.items():
            bone=rig.pose.bones[name]
            bone.rotation_euler=[math.radians(a) for a in angles]
            key(bone,('rotation_euler',),frame)
        key(pelvis,('location',),frame)
        for side,position in [('L',left),('R',right)]:
            wrist,_,identity,_=sockets[side]
            wrist.location=position
            settled=max(0,min(1,(frame-66)/42))
            yaw=(-4+settled*25) if side=='L' else (-settled*15)
            pitch=(settled*-49) if side=='L' else (settled*-124)
            delta=Euler((math.radians(pitch),0,math.radians(yaw)),'XYZ').to_quaternion()
            wrist.rotation_euler=(delta@identity).to_euler('XYZ',wrist.rotation_euler)
            key(wrist,('location','rotation_euler'),frame)
    foot=sockets['R'][1]
    ankle=joints['R'][6]
    rest_foot=rig.data.bones['R_FOOT'].matrix_local.to_quaternion()
    for frame,shift,pivot in [(0,(0,0,0),0),(69,(0,0,0),0),(82,(.055,-.046,.080),11),
                              (95,(.147,-.112,.052),19),(101,(.172,-.127,0),25),(239,(.172,-.127,0),25)]:
        foot.location=ankle+Vector(shift)
        foot.rotation_euler=(Euler((0,0,math.radians(pivot))).to_quaternion()@rest_foot).to_euler('XYZ')
        key(foot,('location','rotation_euler'),frame)
    for frame,nudge,delay in [(0,0,0),(37,1,0),(57,1,-8),(61,-2,5),(80,-4,-18),(99,-9,-10),
                               (111,11,21),(128,-5,-11),(145,2,4),(178,-1,-3),(215,1,2),(239,0,0)]:
        for name,angles in [('HAIR_FRONT',(0,nudge*.5,nudge)),('WAIST_CHAIN',(delay*.6,0,delay)),
                            ('BLAZER_TAIL',(delay*.37,nudge*.35,delay*.56))]:
            bone=rig.pose.bones[name]
            bone.rotation_euler=[math.radians(a) for a in angles]
            key(bone,('rotation_euler',),frame)
        tag.rotation_euler=(math.radians(delay*.7),math.radians(delay*1.1),math.radians(-nudge*.9))
        key(tag,('rotation_euler',),frame)
    for frame,degrees in [(0,-114),(48,-114),(51,-119),(56,0),(58,-6),(63,0),(239,0)]:
        lid.rotation_euler.y=math.radians(degrees)
        key(lid,('rotation_euler',),frame)
    for frame in range(0,55,2):
        flicker=1+.11*math.sin(frame*.97)+.08*math.sin(frame*1.58)
        flame.scale=(1/flicker,1/flicker,flicker)
        flame.rotation_euler.y=math.sin(frame*.48)*.12
        key(flame,('scale','rotation_euler'),frame)
    flame.scale=(0,0,0)
    for frame in (56,239):
        key(flame,('scale',),frame)
    for act in bpy.data.actions:
        for curve in act.fcurves:
            for point in curve.keyframe_points:
                point.handle_left_type=point.handle_right_type='AUTO_CLAMPED'
    for frame,title in [(0,'LIGHTER_LIT'),(56,'LIGHTER_CLICK'),(101,'FRONT_BOOT_PLANT'),(130,'GUARD_SETTLED')]:
        scene.timeline_markers.new(title,frame=frame)


def measure(scene,rig,sockets):
    parentage={bone.name:bone.parent.name if bone.parent else None for bone in rig.data.bones}
    worst={}
    projections={}
    for frame in range(240):
        scene.frame_set(frame)
        actor=rig.evaluated_get(bpy.context.evaluated_depsgraph_get())
        prop=bpy.data.objects['WEAPON_ROOT']
        for side,(wrist,foot,_,_) in sockets.items():
            for kind,bone,obj in [('wrist','FOREARM',wrist),('ankle','SHIN',foot)]:
                name=side+'_'+kind
                error=(actor.pose.bones[side+'_'+bone].tail-obj.matrix_world.translation).length
                if error>worst.get(name,{'m':-1})['m']:
                    worst[name]={'m':error,'frame':frame}
        def project(vec):
            x,y,_=world_to_camera_view(scene,scene.camera,vec)
            return [x,1-y]
        projections[frame]={
            'bones':{bone.name:[project(bone.head),project(bone.tail)] for bone in actor.pose.bones},
            'grip':project(prop.matrix_world.translation)}
    scene.frame_set(0)
    return {'skeleton':parentage,'maxIkError':worst,'frameProjections':projections,
            'rigidPropParent':bpy.data.objects['WEAPON_ROOT'].parent_bone}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out',type=Path)
    parser.add_argument('--frames',default='all',help='all, none, or comma-separated review samples')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    out=args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=camera_scene(360,640,60)
    scene.frame_start,scene.frame_end=0,239
    camera=scene.camera
    camera.location=(.56,-8,2.19)
    camera.rotation_euler=(Vector((.015,0,1.09))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale=2.52
    palette=sculpture()
    rig,joints=skeleton()
    wardrobe(rig,joints,palette)
    portrait(rig,palette)
    sockets=controls(rig,joints)
    lid,flame,tag=lighter(rig,joints,palette)
    check_contract(rig,json.loads((SOURCE/'contract.json').read_text())['rig'])
    animate(scene,rig,joints,sockets,lid,flame,tag)
    metrics=measure(scene,rig,sockets)
    (out/'articulation-qc.json').write_text(json.dumps(metrics,indent=2)+'\n')
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active=rig
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_perspective='CAMERA'
                area.spaces.active.shading.color_type='MATERIAL'
    scene.render.resolution_x,scene.render.resolution_y=2160,3840
    scene.render.filepath='//rgba/'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Guest_Lighter_Entrance.blend'))
    scene.render.resolution_x,scene.render.resolution_y=360,640
    scene.display.render_aa='FXAA'
    scene.render.image_settings.compression=40
    path=out/'rgba'
    path.mkdir(exist_ok=True)
    frames=range(240) if args.frames=='all' else [] if args.frames=='none' else [int(n) for n in args.frames.split(',')]
    for frame in frames:
        scene.frame_set(frame)
        scene.render.filepath=str(path/f'{frame:04d}.png')
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    main()
