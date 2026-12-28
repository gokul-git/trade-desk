"""Run before publishing: python3 release.py
Gives every file the same new number, so a browser never mixes old and new ones."""
import pathlib, re, time
v = time.strftime("%y%m%d%H%M")
here = pathlib.Path(__file__).parent
for f in [*here.glob("*.js"), here / "setup/setup.js", here / "alerts/alerts.js"]:
    s = f.read_text()
    f.write_text(re.sub(r'((?:from |import\()")(\.{1,2}/[\w/.-]+\.js)(?:\?v=\d+)?"', rf'\1\2?v={v}"', s))
for f in [here / "index.html", here / "join/index.html", here / "setup/index.html", here / "alerts/index.html"]:
    s = f.read_text()
    f.write_text(re.sub(r'((?:src|href)=")((?:\.\./)?[\w/.-]+\.(?:js|css))(?:\?v=\d+)?"', rf'\1\2?v={v}"', s))
print(v)
