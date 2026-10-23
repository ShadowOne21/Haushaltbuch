"""Basic packaging/privacy regressions for the offline Android prototype."""
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
A='{http://schemas.android.com/apk/res/android}'

class ProjectContractTests(unittest.TestCase):
    def test_package_and_version(self):
        gradle=(ROOT/'app/build.gradle').read_text()
        self.assertIn("applicationId 'com.shadow.haushaltsbuch.plus'", gradle)
        self.assertRegex(gradle, r'versionCode\s+([5-9]|[1-9][0-9]+)\b')
        self.assertIn("versionName '0.1'", gradle)

    def test_fixed_name_and_no_internet_or_cloud_backup(self):
        root=ET.parse(ROOT/'app/src/main/AndroidManifest.xml').getroot()
        app=root.find('application')
        self.assertEqual(app.attrib[A+'label'], 'Haushaltsbuch')
        self.assertEqual(app.attrib[A+'allowBackup'], 'false')
        self.assertFalse(any(p.attrib.get(A+'name')=='android.permission.INTERNET'
            for p in root.findall('uses-permission')))

    def test_assets_and_res_icon(self):
        for path in (
            'app/src/main/assets/index.html',
            'app/src/main/assets/assistant.js',
            'app/src/main/assets/app_icon.png',
            'app/src/main/res/drawable/ic_launcher.png',
            'app/src/main/java/com/shadow/haushaltsbuch/MainActivity.java'
        ):
            with self.subTest(path=path):
                self.assertTrue((ROOT/path).is_file(), path)
        html=(ROOT/'app/src/main/assets/index.html').read_text()
        self.assertIn('<script src="assistant.js"></script>',html)
        self.assertIn('de.haushaltsbuch.v1',html)
        self.assertNotIn('<script src="https://', html)

    def test_sensitive_file_ignore_patterns(self):
        ignored=(ROOT/'.gitignore').read_text()
        for ext in ('*.jks','*.keystore','*.db','*.apk'):
            self.assertIn(ext, ignored)

if __name__=='__main__':
    unittest.main()
