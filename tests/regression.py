"""Dependency-light release checks, run from any working directory."""
from pathlib import Path
import hashlib,json,re,shutil,subprocess,unittest
from html.parser import HTMLParser
ROOT=Path(__file__).resolve().parents[1]
class Markup(HTMLParser):
    def __init__(self):
        super().__init__(); self.ids=[]; self.assets=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
        if tag=='script' and 'src' in a:self.assets.append(a['src'])
        if tag=='link' and a.get('rel')=='stylesheet':self.assets.append(a['href'])
html=(ROOT/'index.html').read_text(); js=(ROOT/'js/app.js').read_text(); markup=Markup();markup.feed(html)
class Regression(unittest.TestCase):
    def test_version(self): self.assertEqual((ROOT/'VERSION').read_text().strip(),'1.0.0')
    def test_nojekyll(self): self.assertTrue((ROOT/'.nojekyll').is_file())
    def test_html_unique_ids(self): self.assertEqual(len(markup.ids),len(set(markup.ids)))
    def test_local_assets(self):
        for path in markup.assets:self.assertTrue((ROOT/path).is_file(),path)
    def test_js_dom_references(self):
        for id in re.findall(r"\$\('([^']+)'\)",js):self.assertIn(id,markup.ids)
    def test_vendor_hashes(self):
        for line in (ROOT/'assets/SHA256SUMS').read_text().splitlines():
            digest,path=line.split();self.assertEqual(hashlib.sha256((ROOT/path).read_bytes()).hexdigest(),digest,path)
    def test_country_topology(self):
        geo=json.loads((ROOT/'assets/geography/countries-110m.json').read_text())
        self.assertEqual(geo['type'],'Topology');self.assertEqual(len(geo['objects']['countries']['geometries']),177)
    def test_demo_disclosure(self):
        self.assertIn('DEMONSTRATION',html);self.assertIn('No live attack telemetry',html)
    def test_geo_disclaimer(self):self.assertIn('not verified attacker locations',html)
    def test_no_remote_runtime_assets(self):
        for path in markup.assets:self.assertFalse('://' in path or path.startswith('/'))
        self.assertEqual(re.findall(r"fetch\('([^']+)'\)",js),['assets/geography/countries-110m.json'])
    def test_brand(self):
        self.assertIn('BLUECORE TECH SECURITY',html);self.assertIn('SEE. DETECT. DEFEND.',html)
    @unittest.skipUnless(shutil.which('node'),'node unavailable; JS syntax check skipped')
    def test_javascript_syntax(self):subprocess.run(['node','--check',str(ROOT/'js/app.js')],check=True)
    def test_demo_layer(self):
        demo=(ROOT/'js/demo.js').read_text()
        self.assertIn('js/demo.js',markup.assets)
        self.assertIn('demo-paths',markup.ids)
        self.assertIn('demo-status',markup.ids)
        self.assertIn('configureLiveGeometry(earth)',js)
        self.assertNotIn('configureDemo(earth)',js)
        self.assertIn('prefers-reduced-motion',demo)
        self.assertNotIn('fetch(',demo)
        self.assertIn('fictional illustrations',html)

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_demo_syntax(self):
        subprocess.run(
            ['node','--check',str(ROOT/'js/demo.js')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_dynamic_demo_engine(self):
        subprocess.run(
            ['node',str(ROOT/'tests/demo_engine_test.js')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_simulation_history(self):
        subprocess.run(
            ['node',str(ROOT/'tests/history_test.js')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_simulation_filters(self):
        subprocess.run(
            ['node',str(ROOT/'tests/filter_test.js')],
            check=True
        )

    def test_kev_summary(self):
        import sys
        subprocess.run(
            [sys.executable,str(ROOT/'tests/kev_test.py')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_kev_syntax(self):
        subprocess.run(
            ['node','--check',str(ROOT/'js/kev.js')],
            check=True
        )

    def test_kev_runtime(self):
        import sys
        subprocess.run(
            [sys.executable,str(ROOT/'tests/kev_runtime_test.py')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_kev_status(self):
        subprocess.run(
            ['node',str(ROOT/'tests/kev_status_test.js')],
            check=True
        )

    @unittest.skipUnless(shutil.which('node'),'node unavailable')
    def test_monitor_mode(self):
        subprocess.run(
            ['node',str(ROOT/'tests/monitor_test.js')],
            check=True
        )

if __name__=='__main__':unittest.main(verbosity=2)
