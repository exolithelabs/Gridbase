#!/usr/bin/env python3
"""Inventory the system libraries bundled in the Linux AppImage, and collect their sources.

Run by the release workflow on the Ubuntu runner that built the AppImage, right
after the build, so the package versions recorded are exactly the ones bundled.

    python3 scripts/appimage-sources.py <Gridbase.AppImage> <out dir>

Writes to <out dir>:
  <AppImage name>.packages.tsv   every bundled file -> Ubuntu binary package, version,
                                 source package and source version
  <AppImage name>.sources.tar    the Ubuntu source packages (.dsc, orig and debian
                                 tarballs) of every bundled package at those versions,
                                 the AppImage runtime's source, each package's Debian
                                 copyright file, and the packages list

The AppImage's own files (Gridbase's binary, icon, desktop file and notices) are
listed as "gridbase". Fails if any file can't be matched to a package or any source
can't be downloaded, so a release isn't published without its sources.

See THIRD_PARTY_NOTICES.md, "Linux AppImage: bundled system libraries".
"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

LIB_DIRS = ["/usr/lib/x86_64-linux-gnu", "/lib/x86_64-linux-gnu", "/usr/lib", "/lib"]
# The AppImage's own files, and the files the AppImage tools generate while bundling.
OWN = re.compile(r"^(usr/bin/gridbase|usr/lib/Gridbase/.*|usr/share/applications/.*|usr/share/icons/.*|[^/]+\.(png|desktop))$")
GENERATED = re.compile(
    r"^(AppRun|AppRun\.wrapped|apprun-hooks/.*|usr/share/doc/.*"
    r"|usr/lib/gdk-pixbuf-2\.0/2\.10\.0/loaders\.cache|usr/lib/gtk-3\.0/3\.0\.0/immodules\.cache"
    r"|usr/lib/gio/modules/giomodule\.cache|usr/share/glib-2\.0/schemas/gschemas\.compiled)$"
)


def run(*cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw).stdout


def dpkg_owner(path):
    """Binary package that installed `path`, or None."""
    for p in (path, re.sub(r"^/lib/", "/usr/lib/", path), re.sub(r"^/usr/lib/", "/lib/", path)):
        r = subprocess.run(["dpkg", "-S", p], capture_output=True, text=True)
        if r.returncode == 0:
            for line in r.stdout.splitlines():
                if not line.startswith("diversion"):
                    return line.split(":", 1)[0]
    return None


def soname(path):
    out = subprocess.run(["readelf", "-d", path], capture_output=True, text=True).stdout
    m = re.search(r"\(SONAME\).*\[(.+)\]", out)
    return m.group(1) if m else None


def is_elf(path):
    with open(path, "rb") as f:
        return f.read(4) == b"\x7fELF"


def system_copy(rel, path):
    """The installed file a bundled file was copied from."""
    if is_elf(path):
        name = soname(path) or os.path.basename(path)
        for d in LIB_DIRS:
            hit = run("find", d, "-name", name).splitlines() if os.path.isdir(d) else []
            if hit:
                return os.path.realpath(hit[0])
    # Plugin folders and data keep their layout below usr/lib or usr/share.
    tail = rel[len("usr/lib/"):] if rel.startswith("usr/lib/") else None
    candidates = ["/" + rel]
    if tail:
        candidates += [f"/usr/lib/x86_64-linux-gnu/{tail}", f"/usr/lib/{tail}"]
    for c in candidates:
        if os.path.exists(c):
            return os.path.realpath(c)
    return None


def code_hash(path):
    """Hash of an ELF file's code. The bundler rewrites library search paths,
    so whole files differ from the installed copies; their code must not."""
    with tempfile.NamedTemporaryFile() as t:
        r = subprocess.run(["objcopy", "-O", "binary", "--only-section=.text", path, t.name], capture_output=True)
        if r.returncode != 0:
            return None
        return hashlib.sha256(Path(t.name).read_bytes()).hexdigest()


def query(pkg, field):
    return run("dpkg-query", "-W", f"-f=${{{field}}}", pkg)


def runtime_commit(appimage):
    """AppImage type2-runtime commit, from the runtime's version string."""
    data = Path(appimage).read_bytes()[:4 << 20]
    m = re.search(rb"github\.com/AppImage/type2-runtime/commit/([0-9a-f]{7,40})", data)
    return m.group(1).decode() if m else None


def download_source(src, version, dest):
    """Ubuntu source package files, with apt, or from Launchpad when apt no longer has the version."""
    r = subprocess.run(["apt-get", "source", "--download-only", f"{src}={version}"], cwd=dest, capture_output=True, text=True)
    if r.returncode == 0:
        return
    api = "https://api.launchpad.net/1.0/ubuntu/+archive/primary?" + urllib.parse.urlencode(
        {"ws.op": "getPublishedSources", "source_name": src, "version": version, "exact_match": "true"}
    )
    entries = json.load(urllib.request.urlopen(api, timeout=60))["entries"]
    if not entries:
        raise SystemExit(f"no source found for {src} {version}:\n{r.stderr}")
    urls = json.load(urllib.request.urlopen(entries[0]["self_link"] + "?ws.op=sourceFileUrls", timeout=60))
    for url in urls:
        name = urllib.parse.unquote(url.rsplit("/", 1)[1])
        with urllib.request.urlopen(url, timeout=600) as resp, open(os.path.join(dest, name), "wb") as out:
            shutil.copyfileobj(resp, out)


def main():
    appimage, out = os.path.abspath(sys.argv[1]), Path(sys.argv[2]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    name = os.path.basename(appimage)
    work = Path(tempfile.mkdtemp())
    os.chmod(appimage, 0o755)
    subprocess.run([appimage, "--appimage-extract"], cwd=work, check=True, capture_output=True)
    root = work / "squashfs-root"

    rows, unmatched, changed = [], [], []
    for path in sorted(p for p in root.rglob("*") if p.is_file() and not p.is_symlink()):
        rel = path.relative_to(root).as_posix()
        if OWN.match(rel):
            rows.append([rel, "gridbase", "", "", ""])
            continue
        if GENERATED.match(rel):
            rows.append([rel, "generated", "", "", ""])
            continue
        sys_path = system_copy(rel, str(path))
        pkg = dpkg_owner(sys_path) if sys_path else None
        if not pkg:
            unmatched.append(rel)
            continue
        # The installed package must be the build that was bundled.
        if is_elf(str(path)) and code_hash(str(path)) != code_hash(sys_path):
            changed.append(f"{rel} (installed: {pkg} {query(pkg, 'Version')})")
        rows.append([rel, pkg, query(pkg, "Version"), query(pkg, "source:Package"), query(pkg, "source:Version")])
    if unmatched:
        raise SystemExit("bundled files with no Ubuntu package:\n  " + "\n  ".join(unmatched))
    if changed:
        raise SystemExit(
            "bundled files that differ from the installed packages (were packages updated after the build?):\n  "
            + "\n  ".join(changed)
        )

    tsv = out / f"{name}.packages.tsv"
    with open(tsv, "w") as f:
        f.write("file\tpackage\tversion\tsource\tsource_version\n")
        for r in rows:
            f.write("\t".join(r) + "\n")

    stage = work / "sources"
    (stage / "ubuntu").mkdir(parents=True)
    (stage / "copyright").mkdir()
    packages = sorted({(r[1], r[2], r[3], r[4]) for r in rows if r[2]})
    for pkg, _, src, _ in packages:
        c = Path(f"/usr/share/doc/{pkg}/copyright")
        if c.exists():
            shutil.copy(c, stage / "copyright" / pkg)
    sources = sorted({(src, sv) for _, _, src, sv in packages})
    for src, sv in sources:
        d = stage / "ubuntu" / f"{src}_{sv}"
        d.mkdir()
        download_source(src, sv, d)
        print(f"source: {src} {sv}", flush=True)

    commit = runtime_commit(appimage)
    if not commit:
        raise SystemExit("couldn't find the AppImage runtime's commit")
    url = f"https://codeload.github.com/AppImage/type2-runtime/tar.gz/{commit}"
    with urllib.request.urlopen(url, timeout=600) as resp, open(stage / f"type2-runtime-{commit}.tar.gz", "wb") as f:
        shutil.copyfileobj(resp, f)
    shutil.copy(tsv, stage / tsv.name)
    (stage / "README.txt").write_text(
        f"Sources of the third-party components bundled in {name}.\n\n"
        f"ubuntu/     Ubuntu 22.04 source packages at the exact versions bundled ({len(sources)} packages);\n"
        f"            unpack one with `dpkg-source -x <name>.dsc`.\n"
        f"copyright/  each bundled binary package's Debian copyright file.\n"
        f"type2-runtime-{commit}.tar.gz   the AppImage runtime (https://github.com/AppImage/type2-runtime).\n"
        f"{tsv.name}   which bundled file comes from which package.\n\n"
        "See THIRD_PARTY_NOTICES.md in Gridbase for their licenses.\n"
    )
    with tarfile.open(out / f"{name}.sources.tar", "w") as tar:
        tar.add(stage, arcname=f"{name}.sources")
    print(f"{len(rows)} files, {len(packages)} packages, {len(sources)} source packages; runtime {commit}")


if __name__ == "__main__":
    main()
