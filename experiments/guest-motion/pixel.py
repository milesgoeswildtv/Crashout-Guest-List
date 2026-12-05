"""The Pixel reconstruction pilot. Geometry is drawn in meter-scale bind space."""
import math
import bpy
from mathutils import Vector
from rig import armature, ball, box, control, ik, aim, limb, line, loft, material, poly, profile


def make_pixel():
    ink,punk,shadow,edge=[material(n,c) for n,c in (
        ('Black denim','17131D'),('Warm charcoal','302431'),('Deep cloth','0F0B13'),('Seam thread','4F3B4B'))]
    hair,gloss,pink,rose=[material(n,c) for n,c in (
        ('Black mullet','16121D'),('Hair edge','322131'),('Magenta dye','DE4581'),('Tawny pink','993454'))]
    skin,shade,lip,white,iris,silver=[material(n,c) for n,c in (
        ('Warm skin','DC9B89'),('Blush','BF716A'),('Lip','9C4C61'),('Warm ivory','F0D4CC'),
        ('Cool gray eyes','9D929B'),('Brushed steel','A79DA8'))]
    coordinates = {
        'ROOT':((0,0,0),(0,0,.20),None),
        'PELVIS':((0,0,1.06),(0,0,1.18),'ROOT'),
        'SPINE_LOW':((0,0,1.18),(0,0,1.28),'PELVIS'),
        'SPINE_MID':((0,0,1.28),(0,0,1.39),'SPINE_LOW'),
        'CHEST':((0,0,1.39),(0,0,1.57),'SPINE_MID'),
        'NECK':((0,0,1.57),(0,0,1.67),'CHEST'),
        'HEAD':((0,0,1.67),(0,0,1.92),'NECK'),
        'HAIR_FRONT':((0,.01,1.98),(.015,-.02,1.81),'HEAD'),
        'HAIR_BACK':((0,.07,1.91),(0,.13,1.56),'HEAD'),
        'SKIRT_FRONT':((0,0,1.15),(0,-.03,1.02),'PELVIS'),
    }
    joints={}
    for side,sign in [('L',-1),('R',1)]:
        shoulder=(sign*.225,0,1.504)
        elbow=(sign*.365,-.01,1.235)
        wrist=(sign*.42,-.24,1.285)
        hand=(sign*.385,-.305,1.29)
        hip=(sign*.105,0,1.095)
        knee=(sign*.185,-.065,.61)
        ankle=(sign*.25,.012,.145)
        toe=(sign*.27,-.165,.088)
        joints[side]=(shoulder,elbow,wrist,hand,hip,knee,ankle,toe)
        for name,head,tail,parent in [
            ('CLAVICLE',(0,0,1.524),shoulder,'CHEST'),('UPPER_ARM',shoulder,elbow,side+'_CLAVICLE'),
            ('FOREARM',elbow,wrist,side+'_UPPER_ARM'),('HAND',wrist,hand,side+'_FOREARM'),
            ('THIGH',hip,knee,'PELVIS'),('SHIN',knee,ankle,side+'_THIGH'),
            ('FOOT',ankle,toe,side+'_SHIN'),('TOE',toe,(toe[0],toe[1]-.08,toe[2]),side+'_FOOT')]:
            coordinates[side+'_'+name]=(head,tail,parent)
    rig=armature(coordinates)
    weighted=lambda *bones: dict(bones)

    hoodie=[
        (0,0,1.075,.210,.129),(0,0,1.101,.229,.148),(0,.008,1.142,.245,.152),
        (0,.005,1.203,.230,.146),(0,0,1.280,.194,.135),(0,0,1.388,.209,.147),
        (0,.009,1.481,.231,.139),(0,.016,1.520,.232,.124),(0,.021,1.553,.174,.106),
        (0,.01,1.585,.114,.089)]
    body_weights=[{'PELVIS':1}]*3+[weighted(('PELVIS',.6),('SPINE_LOW',.4)),
        weighted(('SPINE_LOW',.66),('SPINE_MID',.34)),weighted(('SPINE_MID',.48),('CHEST',.52))]+[{'CHEST':1}]*4
    profile('Tailored oversized hoodie',hoodie,[ink,shadow,punk],rig,body_weights,[1,2,0,0,0,0,2,0,2],radial=40)
    profile('Neck',[(0,.008,1.546,.063,.057),(0,0,1.69,.060,.051)],[skin],rig,'NECK')
    hood=profile('Folded hood',[(0,.095,1.501,.158,.089),(0,.087,1.554,.164,.079),
        (0,.086,1.595,.122,.079),(0,.072,1.615,.083,.067)],[shadow,punk],rig,'CHEST',[0,1,0])
    hood.name='Folded hood / collar volume'
    line('Hood seam',[((-.157,-.061,1.563),.7),((0,-.087,1.536),1),((.157,-.060,1.572),.7)],.013,punk,rig,'CHEST')
    for s in (-1,1):
        line('Drawstring',[((s*.083,-.110,1.549),.75),((s*.074,-.149,1.455),1),
            ((s*.082,-.154,1.382),.5)],.004,edge,rig,'CHEST')
        line('Pocket stitching',[((s*.158,-.127,1.248),.5),((s*.091,-.143,1.214),1),
            ((s*.063,-.148,1.182),.4)],.005,edge,rig,'SPINE_LOW')
    # Author the hoodie emblem on its own 3D surface; no source-image projection.
    for i in range(-8,9):
        for j in range(9):
            if abs(i-(j-4)*1.55) > 2.3 and ((i*17+j*11)%13 > 1 or abs(i)>6):
                continue
            x,z=i*.016,1.302+j*.017
            y=-.147*math.sqrt(1-(x/.235)**2)-.006
            points=[(x+sx*.0075,y+sx*x*.033,z+sz*.008) for sx,sz in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            poly('Woven glitch / magenta ink',points,pink if (13*i+j)%9<6 else rose,rig,
                 'SPINE_MID' if z<1.37 else 'CHEST')

    skirt=[]
    for z,xr,yr in [(1.008,.211,.147),(1.024,.221,.154),(1.076,.202,.142),(1.13,.185,.126)]:
        skirt.append(((0,0,z),(xr,0,0),(0,yr,0)))
    pleats=loft('Pleated mini skirt',skirt,[ink,punk],rig,'SKIRT_FRONT',radial=72)
    for v in pleats.data.vertices:
        if v.index<144 and v.index%6 in (0,1,2):
            v.co.x*=.91
            v.co.y*=.88
    for p in pleats.data.polygons:
        if len(p.vertices)==4:
            p.material_index=int(p.index%6 in (4,5))

    for side,(s,e,w,h,hip,knee,ankle,toe) in joints.items():
        upper,fore,hand=side+'_UPPER_ARM',side+'_FOREARM',side+'_HAND'
        thigh,shin,foot=side+'_THIGH',side+'_SHIN',side+'_FOOT'
        lerp=lambda a,b,t: tuple(Vector(a).lerp(Vector(b),t))
        limb(side+' shaped sleeve',[
            ((s[0]*.81,s[1],s[2]+.028),.061,.081,{'CHEST':.78,upper:.22}),(s,.100,.095,{'CHEST':.43,upper:.57}),
            (lerp(s,e,.33),.096,.084,{upper:1}),(lerp(s,e,.72),.087,.072,{upper:.86,fore:.14}),
            (e,.085,.070,{upper:.50,fore:.50}),(lerp(e,w,.20),.091,.075,{upper:.14,fore:.86}),
            (lerp(e,w,.49),.080,.062,{fore:1}),(lerp(e,w,.74),.068,.054,{fore:1}),
            (lerp(e,w,.86),.048,.047,{fore:1}),(w,.041,.039,{fore:.89,hand:.11})],
            [ink,punk,shadow],rig,[0,0,1,0,2,0,1,0,2])
        # Hands have independent finger and thumb geometry. The grips stay rigid.
        direction=Vector(h)-Vector(w)
        hand_center=Vector(w)+direction*.44
        ball(side+' palm',hand_center,(.043,.047,.031),skin,rig,hand)
        for i in range(4):
            shift=Vector(((i-1.5)*.017,0,-.009))
            tip=Vector(w)+direction*(1.09-(.11 if i in (0,3) else 0))+shift
            line(side+' gripped finger',[(hand_center+shift,1),(tip+Vector((0,-.008,.008)),.96),
                (tip+Vector((0,.002,.023)),.69)],.009,skin,rig,hand)
            ball(side+' lacquer nail',tip+Vector((0,-.002,.026)),(.005,.007,.004),pink,rig,hand)
        thumb=hand_center+Vector((-.043 if side=='R' else .043,-.012,-.006))
        line(side+' thumb opposition',[(thumb,.85),(thumb+direction*.44,.87),(thumb+direction*.62+Vector((0,0,.014)),.52)],.014,skin,rig,hand)
        # Garment stripes are sections of the skinned mesh, so they cross flexing joints.
        leg=[]
        blends={thigh:1}
        for t in [0,.15,.27,.36,.46,.56,.66,.76,.87,.96,1]:
            center=lerp(hip,knee,t)
            radius=.101-.047*t
            if t>.84:
                weight=(t-.84)/.32
                blends={thigh:1-weight,shin:weight}
            leg.append((center,radius,radius*.90,blends))
        for t in [.075,.15,.255,.36,.465,.57,.675,.78,.885,.96,1]:
            center=lerp(knee,ankle,t)
            radius=.051+.015*math.sin(math.pi*t)-.013*t
            weight=max(0,.5-t*3.333)
            leg.append((center,radius,radius*.87,{thigh:weight,shin:1-weight}))
        leg_materials=[skin,shadow,white,edge]
        stripe=[0]*4+[1+(i%2) for i in range(len(leg)-7)]+[3,2]
        limb(side+' balanced leg and stripe stockings',leg,leg_materials,rig,stripe)
        x,y,z=ankle
        profile(side+' platform boot upper',[(x,y-.064,.067,.087,.150),(x,y-.066,.107,.083,.147),
            (x,y-.075,.134,.073,.121),(x,y-.037,.169,.064,.098),(x,y-.005,.222,.060,.069),
            (x,y,.254,.063,.060)],[shadow,punk,edge],rig,foot,[0,1,0,1,0])
        profile(side+' platform boot outsole',[(x,y-.064,.008,.090,.150),(x,y-.064,.021,.094,.155),
            (x,y-.064,.070,.092,.153),(x,y-.064,.080,.087,.147)],[shadow,edge],rig,foot,[0,0,1],radial=32)
        for i in range(8):
            for offset in (-.075,.075):
                box(side+' outsole lug',(x+offset,y-.199+.031*i,.034),(.033,.025,.063),shadow,rig,foot,.002)
        for i in range(5):
            for sign in (-1,1):
                ball(side+' boot eyelet',(x+sign*.026,y-.133+.014*i,.145+.018*i),(.009,.005,.009),silver,rig,foot)
            line(side+' boot lace', [((x-.030,y-.138+.014*i,.144+.018*i),.7),
                ((x,y-.139+.014*i,.151+.018*i),1),((x+.030,y-.138+.014*i,.156+.018*i),.7)],.003,edge,rig,foot)

    build_face(rig,hair,gloss,pink,rose,skin,shade,lip,white,iris,silver,shadow,ink)
    return rig,joints


def build_face(rig,hair,gloss,pink,rose,skin,shade,lip,white,iris,silver,shadow,ink):
    profile('Sculpted head',[
        (0,-.046,1.670,.029,.034),(0,-.030,1.690,.062,.060),(0,-.013,1.725,.094,.083),
        (0,-.007,1.769,.116,.100),(0,.001,1.816,.121,.110),(0,.013,1.873,.122,.109),
        (0,.026,1.926,.108,.095),(0,.033,1.969,.062,.056),(0,.033,1.983,.023,.026)],
        [skin,shade],rig,'HEAD',[1,0,0,0,0,0,0,0],radial=52)
    ball('Nose bridge',(0,-.107,1.788),(.014,.017,.030),skin,rig,'HEAD')
    ball('Nose tip',(0,-.125,1.768),(.020,.021,.015),skin,rig,'HEAD')
    for s in (-1,1):
        ball('Nose shadow',(s*.013,-.133,1.760),(.006,.005,.004),shade,rig,'HEAD')
        ball('Ear',(s*.112,.002,1.779),(.025,.020,.037),skin,rig,'HEAD')
        ball('Ear shadow',(s*.127,-.011,1.775),(.012,.008,.021),shade,rig,'HEAD')
        poly('Long winged eyeliner',[(s*.021,-.111,1.800),(s*.048,-.111,1.815),
            (s*.072,-.101,1.819),(s*.105,-.067,1.836),(s*.079,-.091,1.795),
            (s*.049,-.110,1.793)],shadow,rig,'HEAD')
        poly('Eye whites',[(s*.029,-.113,1.801),(s*.051,-.112,1.810),
            (s*.071,-.103,1.812),(s*.082,-.093,1.805),(s*.068,-.105,1.799),(s*.050,-.113,1.797)],white,rig,'HEAD')
        ball('Iris',(s*.055,-.113,1.805),(.010,.005,.008),iris,rig,'HEAD')
        ball('Pupil',(s*.057,-.118,1.805),(.004,.003,.007),shadow,rig,'HEAD')
        ball('Eye catchlight',(s*.054,-.121,1.807),(.002,.002,.002),white,rig,'HEAD')
        brow=line('Angular brow',[((s*.022,-.108,1.833),.78),((s*.060,-.106,1.843),1.05),
             ((s*.091,-.079,1.847),.20)],.0055,shadow,rig,'HEAD')
        brow['expression']='brow compression via local morph offset'
        for i in range(3):
            ball('Ear piercings',(s*(.128-i*.002),-.015,1.757+i*.014),(.006,.006,.005),silver,rig,'HEAD')
        line('Chain drop', [((s*.129,-.015,1.757),.8),((s*.130,-.021,1.731),.55),
            ((s*.120,-.027,1.716),.28)],.005,silver,rig,'HEAD')
    mouth=poly('Expression / mouth opening',[(-.034,-.105,1.731),(-.011,-.109,1.737),(0,-.112,1.734),
        (.010,-.109,1.738),(.036,-.102,1.742),(.020,-.108,1.724),(0,-.112,1.718),(-.019,-.108,1.722)],lip,rig,'HEAD')
    mouth.shape_key_add(name='Smirk')
    open_key=mouth.shape_key_add(name='Open on exertion')
    for i in (5,6,7): open_key.data[i].co.z-=.012
    line('Lip edge',[((-.032,-.107,1.731),.25),((0,-.114,1.730),.7),((.035,-.103,1.742),.3)],.004,shadow,rig,'HEAD')
    profile('Choker band',[(0,0,1.606,.065,.060),(0,0,1.626,.067,.061)],[shadow],rig,'NECK')
    for i in range(8):
        t=(i+.5)*math.pi/8
        ball('Choker stud',(.071*math.cos(t),-.063*math.sin(t),1.616),(.005,.005,.005),silver,rig,'NECK')
    for s in (-1,1):
        ball('Headphone ear shell',(s*.119,-.070,1.563),(.041,.046,.056),ink,rig,'CHEST')
        ball('Headphone accent',(s*.135,-.098,1.562),(.029,.021,.043),rose,rig,'CHEST')
        line('Headphone frame',[((s*.145,-.096,1.515),.55),((s*.162,-.093,1.554),1),
            ((s*.148,-.087,1.603),.65)],.005,silver,rig,'CHEST')
    for j in range(3):
        line('Layered neck chains',[((-.079,-.066,1.578-j*.008),1),((0,-.126,1.537-j*.016),1),
            ((.081,-.067,1.578-j*.008),1)],.0045-j*.0005,silver,rig,'CHEST')
    profile('Layered hair crown',[(0,.061,1.708,.127,.081),(0,.066,1.762,.148,.103),
        (0,.046,1.876,.145,.116),(0,.019,1.942,.143,.125),(0,.028,1.992,.113,.109),
        (0,.03,2.022,.054,.067)],[hair,gloss],rig,'HEAD',[0,0,0,0,1],radial=40)
    styles=[
        ((-.026,-.088,2.006),(-.120,-.099,1.946),(-.127,-.119,1.853),(-.093,-.127,1.765),(-.108,-.133,1.619)),
        ((-.035,-.082,1.999),(-.144,-.106,1.945),(-.150,-.070,1.841),(-.170,-.072,1.755),(-.154,-.068,1.666)),
        ((-.062,-.046,1.994),(-.149,-.002,1.950),(-.169,-.010,1.877),(-.205,-.002,1.830),(-.210,.023,1.780)),
        ((-.050,-.015,2.015),(-.121,.015,2.011),(-.165,.058,1.984),(-.187,.058,1.944),(-.221,.074,1.921)),
        ((-.012,-.111,2.011),(-.044,-.142,1.941),(-.021,-.137,1.900),(-.049,-.113,1.864),(-.062,-.100,1.855)),
        ((.015,-.106,2.008),(.064,-.126,1.959),(.083,-.125,1.920),(.048,-.122,1.872),(.020,-.112,1.854)),
        ((.030,-.096,2.010),(.107,-.112,1.967),(.132,-.087,1.913),(.130,-.064,1.849),(.147,-.102,1.647)),
        ((.037,-.007,2.012),(.131,.028,1.976),(.151,.012,1.903),(.158,-.003,1.823),(.207,.053,1.784)),
        ((.050,.031,2.008),(.138,.067,1.978),(.155,.087,1.928),(.197,.074,1.878),(.224,.045,1.872)),
        ((.093,.072,1.976),(.143,.093,1.877),(.151,.119,1.769),(.180,.103,1.672),(.152,.091,1.583)),
        ((-.087,.088,1.965),(-.139,.091,1.868),(-.168,.126,1.751),(-.193,.100,1.681),(-.168,.058,1.563))
    ]
    for i,points in enumerate(styles):
        bone='HAIR_BACK' if i>=9 else 'HAIR_FRONT'
        strand=list(zip(points,[.62,1,.88,.54,.09]))
        line('Tapered mullet lock',strand,[.040,.034,.030,.023][i%4],hair,rig,bone)
        if i in (0,1,6,9):
            accent=[((x,y-.020,z),w*.70) for (x,y,z),w in strand]
            line('Hot pink highlight',accent,.016 if i in (0,6) else .010,pink if i in (0,6) else rose,rig,bone)
        elif i in (2,4,7):
            accent=[((x,y-.019,z),w*.66) for (x,y,z),w in strand]
            line('Hair ink accent',accent,.010,gloss,rig,bone)
    for i in range(3):
        z=1.908+i*.016
        line('Silver temple barrette',[((.089,-.130,z),.9),((.138,-.101,z+.018),.85)],.004,silver,rig,'HAIR_FRONT')


def keyboard():
    body=material('Keyboard charcoal','262131')
    rail=material('Magenta enclosure','A32965')
    rubber=material('Keycaps charcoal','393040')
    switch=material('Exposed switches','D35B9B')
    white=material('Keycap bone','C5ABB9')
    damage=material('Gouged aluminum','806576')
    prop=control('WEAPON_ROOT',(0,0,0))
    def component(name,loc,dim,mat,bevel=.004):
        obj=box(name,loc,dim,mat,bevel=bevel)
        obj.parent=prop
        return obj
    component('Rigid aluminum keyboard frame',(0,0,0),(.746,.067,.267),body,.016)
    component('Hot-pink lower trim',(0,-.036,-.005),(.707,.012,.226),rail)
    component('Recessed key bed',(0,-.044,.006),(.681,.017,.203),body)
    for row, cols in enumerate([14,14,13,13,12]):
        for col in range(cols):
            x=(col-(cols-1)/2)*.046
            z=.093-row*.044
            if (row,col) in {(0,0),(1,7),(2,7),(2,8),(4,11)}:
                component('Exposed mechanical switch',(x,-.059,z),(.018,.011,.017),switch,.002)
                continue
            component('Rigid keycap',(x,-.061,z),(.037,.019,.030),white if (col+row*2)%9==1 else rubber)
            if (col+2*row)%3==0:
                component('Printed keycap legend',(x-.007,-.071,z+.004),(.011,.002,.003),damage,.001)
    for i in range(5):
        chip=component('Scraped corner',(.291+i*.011,-.043,-.105+i*.002),(.013,.003,.005),damage,.001)
        chip.rotation_euler.y=.4+i*.08
    component('Glitch label',(-.299,-.043,-.103),(.069,.004,.014),switch,.002)
    component('USB cable socket',(.350,.012,-.065),(.033,.026,.046),damage)
    for x in (-.335,.335):
        component('Reverse grip strip',(x,.043,0),(.045,.029,.146),rubber,.006)
    control('WEAPON_TRAIL_START',(-.377,-.040,0),prop)
    control('WEAPON_TRAIL_END',(.377,-.040,0),prop)
    control('FX_WEAPON',(.28,-.067,.146),prop)
    return prop, switch, white


def controls(rig,joints,prop):
    setup={}
    for side, sign in [('L',-1),('R',1)]:
        ankle=joints[side][6]
        grip=control('HAND_'+side+'_WEAPON_SOCKET',(sign*.340,.044,.008),prop)
        wrist=control(side+'_WRIST_IK',(sign*.378,.108,-.022),prop)
        elbow=control(side+'_ELBOW_POLE',(sign*.62,.13,1.17))
        ik(rig.pose.bones[side+'_FOREARM'],wrist,elbow, math.radians(90 if side=='L' else -90))
        aim(rig.pose.bones[side+'_HAND'],grip)
        plant=control(side+'_ANKLE_IK',ankle)
        pole=control(side+'_KNEE_POLE',(sign*.27,-.8,.63))
        ik(rig.pose.bones[side+'_SHIN'],plant,pole,math.radians(-90 if side=='L' else 90))
        # A wrist needs to aim at a grip. A planted foot also needs a fixed roll.
        plant.rotation_mode='QUATERNION'
        plant.rotation_quaternion=rig.data.bones[side+'_FOOT'].matrix_local.to_quaternion()
        flat=rig.pose.bones[side+'_FOOT'].constraints.new('COPY_ROTATION')
        flat.target=plant
        flat.target_space=flat.owner_space='WORLD'
        setup[side]=(plant,elbow,wrist,grip)
    for name,z in [('HIGH',1.77),('MID',1.22),('LOW',.47)]:
        control('FX_'+name+'_ZONE',(.78,-.27,z))
    return setup
