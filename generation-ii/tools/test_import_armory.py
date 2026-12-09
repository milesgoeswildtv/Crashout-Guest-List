import io
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile
from PIL import Image
from import_armory import ingest

class ImportTest(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root=Path(self.folder.name)
        buf=io.BytesIO()
        pic=Image.new('RGBA',(16,16))
        pic.putpixel((4,4),(255,0,255,255))
        pic.save(buf,'PNG')
        self.png=buf.getvalue()
        self.pose={'frame':0,'sockets':{'command':[.5,.5,0,1]},'pieces':[{'role':'companion','socket':'command','local':[0,0,0,1],'width':.2,'height':.2}]}
        self.pose["pieces"] += [dict(self.pose["pieces"][0],role=role) for role in ("tags","chain")]
        self.item=dict(cosmetic_id='dev_tags',fighter_id='wescoastin',weapon_id='wescoastin_dog_tags',asset_version=1,
            release_status='draft',acquisition_method='included',collection_id='Development',rarity='TEST',display_name='Development-only tag fixture',
            files={role:{'path':'fixture.png','width':16,'height':16} for role in ('hero','thumbnail','tags','chain','companion','portrait','preview_default','preview_killer','preview_idle','preview_enter','preview_exit')},
            tracks={skin:{move:[self.pose] for move in ('idle','HIGH','MID','LOW')} for skin in ('default','killer')})

    def run_import(self, extra=None):
        file=self.root/'input.zip'
        with ZipFile(file,'w') as z:
            z.writestr('kit/manifest.json',json.dumps(self.item))
            z.writestr('kit/fixture.png',self.png)
            for name,content in (extra or {}).items(): z.writestr(name,content)
        return ingest(file,self.root/'private','https://assets.invalid')

    def test_draft_and_immutable_version(self):
        self.assertEqual(self.run_import(),['dev_tags/v1'])
        with self.assertRaisesRegex(ValueError,'revision exists'): self.run_import()
        revision=json.loads((self.root/'private/dev_tags/v1/revision.json').read_text())
        self.assertEqual(revision['release_status'],'draft')
        self.assertIn('companion',revision['asset_manifest']['images'])

    def test_archive_and_companion_validation(self):
        with self.assertRaisesRegex(ValueError,'Unsafe archive path'): self.run_import({'../escape':'bad'})
        del self.item['files']['portrait']
        with self.assertRaisesRegex(ValueError,'missing image roles'): self.run_import()
        self.assertFalse((self.root/'private').exists())

    def test_collection_validation_precedes_install(self):
        with self.assertRaisesRegex(ValueError,'second/manifest'): self.run_import({'second/manifest.json':'{}'})
        self.assertFalse((self.root/'private').exists())

    def test_reject_bad_attachment_and_publication(self):
        self.pose['pieces'][0]['socket']='unknown'
        with self.assertRaisesRegex(ValueError,'socket'): self.run_import()
        self.item['release_status']='published'
        with self.assertRaisesRegex(ValueError,'draft'): self.run_import()

if __name__=='__main__': unittest.main()
