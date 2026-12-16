#!/usr/bin/env python3
"""Bundle src/ into www/ (the app Capacitor loads on iPhone) and copy it into desktop/app (the Windows app)."""
import pathlib, shutil
root = pathlib.Path(__file__).parent
css = (root / 'src/app.css').read_text()
lame = (root / 'vendor/lame.min.js').read_text()
# statements and OmniVoice languages for making cloned voices (shared with Voice Cloner)
vc_data = '{"statements":' + (root / 'data/statements.json').read_text() + ',"languages":' + (root / 'data/omnivoice_languages.json').read_text() + '}'
js = 'const VC_DATA = ' + vc_data + ';\n' + '\n'.join((root / 'src' / f).read_text() for f in ['mp4.js', 'audio.js', 'engine.js', 'captions.js', 'ai.js', 'ocr.js', 'pdfimport.js', 'clipedit.js', 'voices.js', 'langs.js', 'app.js', 'quick.js', 'studio.js'])
theme_js = """<script>try{var p=localStorage.getItem('abs_theme')||'auto';if(p==='dark'||(p==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');}catch(e){}</script>"""
html = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" id="theme-color" content="#f2f2f7">
<link rel="icon" type="image/png" href="icon.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
{theme_js}
<title>Audiobook Studio</title>
<style>
{css}
</style>
</head>
<body>
<div id="app"></div>
<div id="modal"></div>
<div id="toast"></div>
<script>
{lame}
</script>
<script>
{js}
</script>
</body>
</html>
'''
www = root / 'www'
www.mkdir(exist_ok=True)
(www / 'index.html').write_text(html)
shutil.copy(root / 'resources/icon-512.png', www / 'icon.png')
shutil.copy(root / 'resources/apple-touch-icon.png', www / 'apple-touch-icon.png')
shutil.copytree(root / 'vendor/pdfjs', www / 'vendor/pdfjs', dirs_exist_ok=True)

# Windows desktop app gets an identical copy of the web app
desk = root / 'desktop'
if desk.exists():
    shutil.rmtree(desk / 'app', ignore_errors=True)
    shutil.copytree(www, desk / 'app')
    (desk / 'build').mkdir(exist_ok=True)
    shutil.copy(root / 'resources/icon.ico', desk / 'build/icon.ico')
    shutil.copy(root / 'resources/icon-512.png', desk / 'build/icon.png')
print('built', len(html) // 1024, 'KB')
