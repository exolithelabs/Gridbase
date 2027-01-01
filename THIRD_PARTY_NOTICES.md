# Third-party notices

Gridbase is licensed under Apache-2.0. The dependencies listed below are licensed separately. This inventory covers every package in `pnpm-lock.yaml` (250 npm packages) and `src-tauri/Cargo.lock` (532 crates), including build tools and packages for other platforms, plus components that no lockfile lists, and the system libraries bundled in the Linux AppImage (see [Linux AppImage: bundled system libraries](#linux-appimage-bundled-system-libraries)). License expressions are taken from package metadata. `THIRD_PARTY_LICENSES.txt` contains the license and notice files of every listed package and component. When a published package contains no license file, the text comes from the upstream source listed under [License texts not included in published packages](#license-texts-not-included-in-published-packages). Both files are bundled with every release build (`bundle.resources` in `src-tauri/tauri.conf.json`). Regenerate and re-audit them whenever dependencies or the Rust toolchain change.

The **In release builds** column shows where a package's code is distributed:

- For npm packages, it shows whether the package is in the frontend bundle, which ships on all platforms.
- For Rust crates, it shows which release targets link it into the binary.

"No" marks build tools, procedural macros, build scripts, and packages for platforms Gridbase does not release for.

## Summary of license obligations

Release builds distribute 101 npm packages, in the frontend bundle, and 320 Rust crates, compiled into the binary: 275 on Linux, 211 on Windows, and 217 on each macOS architecture. They also distribute SQLite and the Rust standard library (see [Components not listed in lockfiles](#components-not-listed-in-lockfiles)). Gridbase does not modify any third-party source.

- **Permissive licenses: notice and license text.** This covers MIT, ISC, BSD-3-Clause, Zlib, 0BSD, Unicode-3.0, and the MIT-0/CC0 and Unlicense options. Each requires the copyright notice and license text to accompany copies. Bundling both notice files with every release meets this.
- **Apache-2.0:**
  - Release builds include the license text.
  - No distributed Apache-2.0 component ships a NOTICE file in its published package. The NOTICE files of `typescript` and `@typescript/*`, and `NOTICES.md` of `cfg_aliases`, belong to build-time-only packages.
  - No modified files are distributed, so section 4(b) change notices do not apply.
- **Multi-licensed packages (`OR`).** Gridbase uses them under the permissive options, normally MIT or Apache-2.0. It does not elect the LGPL-2.1-or-later option of `r-efi`, which is not distributed anyway.
- **MPL-2.0 (file-level copyleft):**
  - **Distributed:** only `option-ext` 0.2.0, unmodified, in all release binaries.
  - **Obligation:** MPL-2.0 section 3.2 requires telling recipients of the executable how to obtain the source of the covered files. That source is available at https://crates.io/crates/option-ext/0.2.0 and https://github.com/soc/option-ext, and its license text is in `THIRD_PARTY_LICENSES.txt`.
  - **Build-time only:** the other MPL-2.0 packages (`cssparser`, `cssparser-macros`, `dtoa-short`, `selectors`, `lightningcss*`) are not distributed.
- **LGPL and GPL (Linux AppImage only).** The AppImage bundles unmodified Ubuntu libraries from 46 source packages whose bundled files are under the LGPL or offer it as a choice (including GTK, GLib, WebKitGTK, GStreamer, gnutls and libgcrypt), and jbigkit under the GPL (see the caveats). Their license texts are included, they stay replaceable shared libraries, and their complete source at the exact bundled versions is attached to every release (see [Linux AppImage: bundled system libraries](#linux-appimage-bundled-system-libraries)).
- **Unicode-3.0.** The ICU4X crates are distributed. The license requires its notice in copies, and that notice is included.
- **ring.** `ring` (Apache-2.0 AND ISC) contains code derived from BoringSSL. Its `LICENSE`, `LICENSE-BoringSSL` and `LICENSE-other-bits` files are included.
- **SQLite.** SQLite 3.54.1 is in the public domain and carries no license obligation. Its notice is included for attribution.

## Unresolved items and caveats

These need a decision or review before relying on this inventory for a release:

1. **Linux AppImage: GPL components.** The AppImage's system libraries are inventoried and their sources attached to each release (see [Linux AppImage: bundled system libraries](#linux-appimage-bundled-system-libraries)). Two bundled components are under the GPL rather than the LGPL:
   - **jbigkit** (`libjbig.so.0`, GPL-2.0-or-later). Only gdk-pixbuf's TIFF image loader plugin (`usr/lib/gdk-pixbuf-2.0/2.10.0/loaders/libpixbufloader-tiff.so`) needs `libtiff.so.5`, which needs `libjbig.so.0`; nothing else in the AppImage links either library. GTK loads that plugin only to decode a TIFF image through gdk-pixbuf, which Gridbase never does (its images are shown by WebKit, and GTK's own icons are PNG and SVG). Whether bundling a GPL library with an Apache-2.0 application makes the combination subject to the GPL (Apache-2.0 is compatible with GPL-3.0, so that would mean GPL-3.0 for the AppImage as a whole) is a legal question. **Decision (January 2027): kept as is and documented here**, given that it is only a dependency of an image plugin Gridbase doesn't use. If that changes, the simplest remedy is to delete the TIFF loader on the CI runner before the build and refresh the loader cache (`gdk-pixbuf-query-loaders --update-cache`), so neither libtiff nor jbigkit is bundled; the only effect is that GTK can't decode TIFF images.
   - **libdazzle** contributes only a GObject introspection typelib (GPL-3.0-or-later), a data file Gridbase never loads. linuxdeploy-plugin-gtk copies every installed typelib; none of the bundled typelibs is used by Gridbase, which is written in Rust.
   - **Other platforms:** on Windows, the NSIS installer uses Tauri's default WebView2 bootstrapper download and does not embed the WebView2 runtime. macOS uses the system WebKit.
2. **objc2 crates and Apple SDKs (macOS releases).**
   - Eleven objc2-family crates are linked into macOS builds: `objc2`, `objc2-foundation`, `objc2-encode`, `objc2-exception-helper`, `objc2-core-foundation`, `objc2-app-kit`, `objc2-quartz-core`, `objc2-web-kit`, `objc2-osa-kit`, `block2` and `dispatch2`.
   - Upstream's `LICENSE.md` provides no copyright notice. It also says these crates are generated from Apple SDK headers, and that "it is unclear whether distributing derived works such as these crates are allowed" under the Xcode license.
   - This is a legal question that only Apple's terms or counsel can settle.
3. **Licenses that rely on standard texts.**
   - Some upstream packages state a license but supply no license text: the objc2 family, `cesu8` and `selectors`. Standard texts from the SPDX License List and mozilla.org are included for these, with no copyright line beyond what upstream provides.
   - `cesu8` and `selectors` are not distributed.
4. **Sources that are not the exact publishing commit:**
   - **`react-remove-scroll-bar` 2.3.8 (distributed):** its publishing commit is not in the public repository. The `LICENSE` file used was added upstream on 2025-05-21, after the 2024-12-15 release. It is consistent with the declared MIT license.
   - **`winapi-*-pc-windows-gnu` 0.4.0 (not distributed):** these crates record no commit. Their texts come from winapi-rs tag 0.3.9.
   - **npm packages using release tags:** `@tauri-apps/cli-*`, `@rolldown/binding-*` and `@tailwindcss/oxide-wasm32-wasi` record no commit. Their texts come from their release tags.
   - **Platform builds not installed here:** many npm platform builds are not installed on this machine. Their license files were read from the published packages through jsDelivr, with file hashes checked. Where a platform build has none, the files from its linux-x64 sibling's upstream release are used.
5. **Version-specific components.** The Rust standard library entry reflects the 1.99.0 toolchain used for this audit. CI builds with the current stable toolchain. The license (MIT OR Apache-2.0) has not changed between versions, but the version number should be updated when this inventory is regenerated.

## Components not listed in lockfiles

| Package | Version | Declared license | In release builds | Source |
| --- | --- | --- | --- | --- |
| SQLite | 3.54.1 | blessing (public domain) | Linux, macOS, Windows | https://sqlite.org/copyright.html |
| Rust standard library | 1.99.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/rust |

## Linux AppImage: bundled system libraries

The Linux AppImage bundles the system libraries Gridbase needs at run time, so it runs on any distribution. They are copied from the Ubuntu 22.04 packages installed on the `ubuntu-22.04` CI runner that builds the release (Tauri's AppImage bundler, with linuxdeploy and its GTK plugin). Windows and macOS releases use the system's WebView and bundle none of these. This list was audited from the v0.2.0 AppImage: 250 bundled files from 129 binary packages, built from the 97 source packages below.

**For each release**, the release workflow checks, on the runner that built the AppImage, that every bundled library is byte-for-byte the code of an installed Ubuntu package, and attaches two files to the GitHub release (`scripts/appimage-sources.py`):

- `Gridbase_<version>_amd64.AppImage.packages.tsv`: every bundled file, with its Ubuntu binary package, exact version, source package and source version.
- `Gridbase_<version>_amd64.AppImage.sources.tar`: the complete Ubuntu source packages (`.dsc`, original and Debian tarballs) of every bundled package at exactly those versions, the AppImage runtime's source, and each package's Debian copyright file.

Versions below are upstream versions; the Ubuntu revision can change between releases as security updates land, and the release's `packages.tsv` records the exact one.

**Licenses and notices.** The license column summarizes the terms of the libraries and data files that are bundled. The authoritative statement is each package's Debian copyright file: the AppImage contains those files under `usr/share/doc/<package>/copyright`, and `THIRD_PARTY_LICENSES.txt` contains the ones the AppImage lacks, plus the full texts of the standard licenses (GPL, LGPL, MPL-1.1, CC0 and others) that the copyright files refer to. Where a package offers a choice, Gridbase uses it under the LGPL or permissive option.

**Source code.** Many of these libraries are under the LGPL, and a few under the GPL, which require the corresponding source to be available to recipients of the binaries. It is attached to every release, next to the AppImage, as `…AppImage.sources.tar`. The libraries are unmodified, and they are shared libraries inside the AppImage that users can replace: extract it with `./Gridbase_<version>_amd64.AppImage --appimage-extract`, swap a library in `squashfs-root/usr/lib`, and run `squashfs-root/AppRun`.

**AppImage tooling.** The AppImage also contains:

- The AppImage **type2 runtime** (https://github.com/AppImage/type2-runtime, MIT), the part of the file that mounts it, at the commit recorded in its version string (`fedfad5` in v0.2.0). It is statically linked with libfuse 3 (LGPL-2.1), squashfuse (BSD-2-Clause), zstd, zlib and musl (MIT). Its source at that commit is in the release's `sources.tar`.
- linuxdeploy's `AppRun` launcher and the linuxdeploy-plugin-gtk hook script (https://github.com/linuxdeploy, MIT).
- Caches generated while bundling (GTK input-method and gdk-pixbuf loader caches, the GIO module cache, compiled GSettings schemas).

| Source package | Version | Binary packages | License of bundled files | Copyright file |
| --- | --- | --- | --- | --- |
| at-spi2-atk | 2.38.0 | libatk-bridge2.0-0 | LGPL-2.0-or-later | In the AppImage |
| at-spi2-core | 2.44.0 | gir1.2-atspi-2.0, libatspi2.0-0 | LGPL-2.0-or-later | In the AppImage |
| atk1.0 | 2.36.0 | gir1.2-atk-1.0, libatk1.0-0 | LGPL-2.0-or-later | In the AppImage |
| avahi | 0.8 | libavahi-client3, libavahi-common3 | LGPL-2.1-or-later | In the AppImage |
| ayatana-ido | 0.9.1 | gir1.2-ayatanaido3-0.4 | LGPL-2.1 OR LGPL-3.0 (typelib only) | THIRD_PARTY_LICENSES.txt |
| brotli | 1.0.9 | libbrotli1 | MIT | In the AppImage |
| bzip2 | 1.0.8 | libbz2-1.0 | bzip2-1.0.6 | THIRD_PARTY_LICENSES.txt |
| cairo | 1.16.0 | libcairo-gobject2, libcairo2 | LGPL-2.1 OR MPL-1.1 | In the AppImage |
| colord | 1.4.6 | libcolord2 | LGPL-2.1-or-later | In the AppImage |
| cups | 2.4.1op1 | libcups2 | Apache-2.0 WITH GPL-2.0/LGPL-2.0 exception | In the AppImage |
| dbus | 1.12.20 | libdbus-1-3 | AFL-2.1 OR GPL-2.0-or-later | THIRD_PARTY_LICENSES.txt |
| dconf | 0.40.0 | dconf-gsettings-backend | LGPL-2.1-or-later | THIRD_PARTY_LICENSES.txt |
| elfutils | 0.186 | libdw1, libelf1 | LGPL-3.0-or-later OR GPL-2.0-or-later | In the AppImage |
| enchant-2 | 2.3.2 | libenchant-2-2 | LGPL-2.1-or-later | In the AppImage |
| gcc-12 | 12.3.0 | libatomic1 | GPL-3.0-or-later WITH GCC-exception-3.1 (libatomic) | In the AppImage |
| gdk-pixbuf | 2.42.8+dfsg | gir1.2-gdkpixbuf-2.0, libgdk-pixbuf-2.0-0 | LGPL-2.1-or-later | In the AppImage |
| glib-networking | 2.72.0 | glib-networking | LGPL-2.1-or-later | THIRD_PARTY_LICENSES.txt |
| glib2.0 | 2.72.4 | libglib2.0-0, libglib2.0-dev | LGPL-2.1-or-later | In the AppImage |
| gnutls28 | 3.7.3 | libgnutls30 | LGPL-2.1-or-later | In the AppImage |
| gobject-introspection | 1.72.0 | gir1.2-freedesktop, gir1.2-glib-2.0 | LGPL-2.0-or-later (typelibs only) | THIRD_PARTY_LICENSES.txt |
| graphite2 | 1.3.14 | libgraphite2-3 | LGPL-2.1-or-later OR MPL-1.1 OR GPL-2.0-or-later | In the AppImage |
| gsettings-desktop-schemas | 42.0 | gsettings-desktop-schemas | LGPL-2.1-or-later (schemas only) | THIRD_PARTY_LICENSES.txt |
| gst-plugins-base1.0 | 1.20.1 | libgstreamer-gl1.0-0, libgstreamer-plugins-base1.0-0 | LGPL-2.0-or-later | In the AppImage |
| gstreamer1.0 | 1.20.3 | libgstreamer1.0-0 | LGPL-2.0-or-later | In the AppImage |
| gtk+3.0 | 3.24.33 | gir1.2-gtk-3.0, libgtk-3-0, libgtk-3-common | LGPL-2.0-or-later | In the AppImage |
| harfbuzz | 2.7.4 | gir1.2-harfbuzz-0.0, libharfbuzz-icu0 | MIT | In the AppImage |
| hyphen | 2.8.8 | libhyphen0 | LGPL-2.1-or-later OR MPL-1.1 OR GPL-2.0-or-later | In the AppImage |
| icu | 70.1 | libicu70 | ICU (MIT-style) | In the AppImage |
| jbigkit | 2.1 | libjbig0 | **GPL-2.0-or-later** (see caveats) | In the AppImage |
| json-glib | 1.6.6 | gir1.2-json-1.0 | LGPL-2.1-or-later (typelib only) | THIRD_PARTY_LICENSES.txt |
| keyutils | 1.6.1 | libkeyutils1 | LGPL-2.0-or-later | THIRD_PARTY_LICENSES.txt |
| krb5 | 1.19.2 | libgssapi-krb5-2, libk5crypto3, libkrb5-3, libkrb5support0 | MIT (krb5) | In the AppImage |
| lcms2 | 2.12~rc1 | liblcms2-2 | MIT | In the AppImage |
| libayatana-appindicator | 0.5.90 | gir1.2-ayatanaappindicator3-0.1 | LGPL-2.1 OR LGPL-3.0 (typelib only) | THIRD_PARTY_LICENSES.txt |
| libbsd | 0.11.5 | libbsd0 | BSD-3-Clause and other BSD-style | In the AppImage |
| libcap2 | 2.44 | libcap2 | BSD-3-Clause OR GPL-2.0 | THIRD_PARTY_LICENSES.txt |
| libdatrie | 0.2.13 | libdatrie1 | LGPL-2.1-or-later | In the AppImage |
| libdazzle | 3.44.0 | gir1.2-dazzle-1.0 | GPL-3.0-or-later (typelib only; see caveats) | THIRD_PARTY_LICENSES.txt |
| libdbusmenu | 16.04.1+18.10.20180917 | gir1.2-dbusmenu-glib-0.4 | LGPL-2.1 OR LGPL-3.0 (typelib only) | THIRD_PARTY_LICENSES.txt |
| libdeflate | 1.10 | libdeflate0 | MIT | In the AppImage |
| libepoxy | 1.5.10 | libepoxy0 | MIT | In the AppImage |
| libevdev | 1.12.1+dfsg | libevdev2 | MIT | In the AppImage |
| libffi | 3.4.2 | libffi8 | MIT | In the AppImage |
| libgcrypt20 | 1.9.4 | libgcrypt20 | LGPL-2.1-or-later | In the AppImage |
| libgudev | 237 | libgudev-1.0-0 | LGPL-2.0-or-later | In the AppImage |
| libidn2 | 2.3.2 | libidn2-0 | LGPL-3.0-or-later OR GPL-2.0-or-later | In the AppImage |
| libjpeg-turbo | 2.1.2 | libjpeg-turbo8 | IJG AND BSD-3-Clause AND Zlib | In the AppImage |
| libmanette | 0.2.6 | libmanette-0.2-0 | LGPL-2.1-or-later | In the AppImage |
| libmd | 1.0.4 | libmd0 | BSD-3-Clause and other BSD-style | In the AppImage |
| libpng1.6 | 1.6.37 | libpng16-16 | libpng-2.0 | In the AppImage |
| libproxy | 0.4.17 | libproxy1v5 | LGPL-2.1-or-later | In the AppImage |
| libpsl | 0.21.0 | libpsl5 | MIT | In the AppImage |
| librsvg | 2.52.5+dfsg | gir1.2-rsvg-2.0, librsvg2-2, librsvg2-common | LGPL-2.0-or-later | In the AppImage |
| libseccomp | 2.5.3 | libseccomp2 | LGPL-2.1 | In the AppImage |
| libsecret | 0.20.5 | gir1.2-secret-1, libsecret-1-0 | LGPL-2.1-or-later | In the AppImage |
| libselinux | 3.3 | libselinux1 | Public domain | THIRD_PARTY_LICENSES.txt |
| libsoup3 | 3.0.7 | gir1.2-soup-3.0, libsoup-3.0-0 | LGPL-2.0-or-later | In the AppImage |
| libtasn1-6 | 4.18.0 | libtasn1-6 | LGPL-2.1-or-later | In the AppImage |
| libthai | 0.1.29 | libthai0 | LGPL-2.1-or-later | In the AppImage |
| libunistring | 1.0 | libunistring2 | LGPL-3.0-or-later OR GPL-2.0-or-later | In the AppImage |
| libunwind | 1.3.2 | libunwind8 | MIT | In the AppImage |
| libwebp | 1.2.2 | libwebp7, libwebpdemux2, libwebpmux3 | BSD-3-Clause | In the AppImage |
| libwmf | 0.2.12 | libwmf-dev | LGPL-2.0-or-later (static loader archive) | THIRD_PARTY_LICENSES.txt |
| libxau | 1.0.9 | libxau6 | MIT (X11) | In the AppImage |
| libxcb | 1.14 | libxcb-randr0, libxcb-render0, libxcb-shm0 | MIT (X11) | In the AppImage |
| libxcomposite | 0.4.5 | libxcomposite1 | MIT (X11) | In the AppImage |
| libxcursor | 1.2.0 | libxcursor1 | MIT (X11) | In the AppImage |
| libxdamage | 1.1.5 | libxdamage1 | MIT (X11) | In the AppImage |
| libxdmcp | 1.1.3 | libxdmcp6 | MIT (X11) | In the AppImage |
| libxext | 1.3.4 | libxext6 | MIT (X11) | In the AppImage |
| libxfixes | 6.0.0 | libxfixes3 | MIT (X11) | In the AppImage |
| libxi | 1.8 | libxi6 | MIT (X11) | In the AppImage |
| libxinerama | 1.1.4 | libxinerama1 | MIT (X11) | In the AppImage |
| libxkbcommon | 1.4.0 | libxkbcommon0 | MIT (X11) | In the AppImage |
| libxml2 | 2.9.13+dfsg | libxml2 | MIT | In the AppImage |
| libxrandr | 1.5.2 | libxrandr2 | MIT (X11) | In the AppImage |
| libxrender | 0.9.10 | libxrender1 | MIT (X11) | In the AppImage |
| libxslt | 1.1.34 | libxslt1.1 | MIT | In the AppImage |
| libzstd | 1.4.8+dfsg | libzstd1 | BSD-3-Clause OR GPL-2.0 | In the AppImage |
| lz4 | 1.9.3 | liblz4-1 | BSD-2-Clause | In the AppImage |
| nettle | 3.7.3 | libhogweed6, libnettle8 | LGPL-3.0-or-later OR GPL-2.0-or-later | In the AppImage |
| nghttp2 | 1.43.0 | libnghttp2-14 | MIT | In the AppImage |
| orc | 0.4.32 | liborc-0.4-0 | BSD-2-Clause | In the AppImage |
| p11-kit | 0.24.0 | libp11-kit0 | BSD-3-Clause | In the AppImage |
| pango1.0 | 1.50.6+ds | gir1.2-pango-1.0, libpango-1.0-0, libpangocairo-1.0-0, libpangoft2-1.0-0 | LGPL-2.0-or-later | In the AppImage |
| pcre2 | 10.39 | libpcre2-8-0 | BSD-3-Clause WITH PCRE2-exception | In the AppImage |
| pcre3 | 8.39 | libpcre3 | BSD-3-Clause | THIRD_PARTY_LICENSES.txt |
| pixman | 0.40.0 | libpixman-1-0 | MIT | In the AppImage |
| policykit-1 | 0.105 | gir1.2-polkit-1.0 | LGPL-2.0-or-later (typelib only) | THIRD_PARTY_LICENSES.txt |
| sqlite3 | 3.37.2 | libsqlite3-0 | Public domain | In the AppImage |
| systemd | 249.11 | libsystemd0, libudev1 | LGPL-2.1-or-later | In the AppImage |
| tiff | 4.3.0 | libtiff5 | libtiff | In the AppImage |
| util-linux | 2.37.2 | libblkid1, libmount1 | LGPL-2.1-or-later | In the AppImage |
| wayland | 1.20.0 | libwayland-cursor0, libwayland-egl1, libwayland-server0 | MIT | In the AppImage |
| webkit2gtk | 2.50.4 | libjavascriptcoregtk-4.1-0, libwebkit2gtk-4.1-0 | LGPL-2.0-or-later AND BSD-2-Clause (and others, see copyright file) | In the AppImage |
| woff2 | 1.0.2 | libwoff1 | MIT | In the AppImage |
| xz-utils | 5.2.5 | liblzma5 | Public domain | THIRD_PARTY_LICENSES.txt |

## License texts not included in published packages

These packages publish no license file in their npm package or crate archive, or one the earlier collection missed. The texts in `THIRD_PARTY_LICENSES.txt` come from the sources below. Each section there starts with a bracketed line giving its exact source URL.

| Package | Version | Ecosystem | License files used | Upstream source (pinned) | Notes |
| --- | --- | --- | --- | --- | --- |
| @rolldown/binding-* (13 platform builds) | 1.3.4 | npm | LICENSE | https://github.com/rolldown/rolldown/tree/v1.3.4 | Same upstream files as the linux-x64 builds above. Not installed on this machine; not in release builds. |
| @rolldown/binding-linux-x64-gnu | 1.3.4 | npm | LICENSE | https://github.com/rolldown/rolldown/tree/v1.3.4 | Not in release builds. |
| @rolldown/binding-linux-x64-musl | 1.3.4 | npm | LICENSE | https://github.com/rolldown/rolldown/tree/v1.3.4 | Not in release builds. |
| @tailwindcss/oxide-wasm32-wasi | 4.3.5 | npm | LICENSE | https://github.com/tailwindlabs/tailwindcss/tree/v4.3.5 | Not in release builds. |
| @tauri-apps/cli-* (9 platform builds) | 2.13.0 | npm | packages/cli/LICENSE-APACHE-2.0, packages/cli/LICENSE-MIT | https://github.com/tauri-apps/tauri/tree/@tauri-apps/cli-v2.13.0 | Same upstream files as the linux-x64 builds above. Not installed on this machine; not in release builds. |
| @tauri-apps/cli-linux-x64-gnu | 2.13.0 | npm | packages/cli/LICENSE-APACHE-2.0, packages/cli/LICENSE-MIT | https://github.com/tauri-apps/tauri/tree/@tauri-apps/cli-v2.13.0 | Not in release builds. |
| @tauri-apps/cli-linux-x64-musl | 2.13.0 | npm | packages/cli/LICENSE-APACHE-2.0, packages/cli/LICENSE-MIT | https://github.com/tauri-apps/tauri/tree/@tauri-apps/cli-v2.13.0 | Not in release builds. |
| react-remove-scroll-bar | 2.3.8 | npm | LICENSE | https://github.com/theKashey/react-remove-scroll-bar/blob/8ca9ba5ea52de03308fe8ced94f7b159a44d28ff/LICENSE | Publishing commit not public; LICENSE added upstream after this release. In release builds: Yes (frontend). |
| alloc-stdlib | 0.3.0 | Rust | LICENSE | https://github.com/dropbox/rust-alloc-no-stdlib/tree/0a81fd6928ea3b33c8cd484aa4575d50ffb98012 | In release builds: Linux, macOS, Windows. |
| block2 | 0.6.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/b4167b582b2f75f9a1be75495c41b765344fd03c | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| cesu8 | 1.1.0 | Rust | COPYRIGHT-RUST.txt (in crate) + source header + standard MIT/Apache-2.0 texts | https://github.com/emk/cesu8-rs | Crate records no commit and upstream has no LICENSE-MIT/LICENSE-APACHE. Not in release builds. |
| dispatch2 | 0.3.1 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/8852b424193ca41602281b3d7540d7c8ed51e49a | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| dlopen2 | 0.8.2 | Rust | LICENSE | https://github.com/OpenByteDev/dlopen2/tree/cc80e4a0a90d499b677fdf7743699b4b3a43a989 | In release builds: Linux. |
| dlopen2_derive | 0.4.3 | Rust | LICENSE | https://github.com/OpenByteDev/dlopen2/tree/cc80e4a0a90d499b677fdf7743699b4b3a43a989 | Not in release builds. |
| jni | 0.22.4 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/jni-rs/jni-rs/tree/5ae9458a4ec44c5318f37ddc7569c1d4ae8a69e7 | Not in release builds. |
| jni-macros | 0.22.4 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/jni-rs/jni-rs/tree/33045a124105c939d1e2cbdcb5a39e5d868ffa03 | Not in release builds. |
| jni-sys-macros | 0.4.1 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/jni-rs/jni-sys/tree/64d77b7a5f119d7b55b4e2c169a4668067ff59e6 | Not in release builds. |
| libappindicator-sys | 0.10.0 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/tauri-apps/libappindicator-rs/tree/d9cfa26a20f9f1f91869d0253acd7d5adeda9999 | Repository inferred and verified from the recorded commit. Not in release builds. |
| ndk | 0.9.0 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/rust-mobile/ndk/tree/49bbbba16c58ff63cb8a0ad0eca5a9fb7ecaec25 | Not in release builds. |
| ndk-context | 0.1.1 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/rust-windowing/android-ndk-rs/tree/10f2ba388fca20f7349996ebae26ccda7a6fda5c | Not in release builds. |
| ndk-sys | 0.6.0+11769913 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/rust-mobile/ndk/tree/49bbbba16c58ff63cb8a0ad0eca5a9fb7ecaec25 | Not in release builds. |
| objc2 | 0.6.5 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/d7d2fa23ceaa5e6096c923b081040e5d81b3b9df | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-app-kit | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-cloud-kit | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-core-data | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-core-foundation | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-core-graphics | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-core-image | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-core-location | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-core-text | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-encode | 4.1.0 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/8d214f5477365ffcbcbb7de058c86ed9a518efb7 | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-exception-helper | 0.1.1 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/8d214f5477365ffcbcbb7de058c86ed9a518efb7 | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-foundation | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-io-surface | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-osa-kit | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-quartz-core | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| objc2-ui-kit | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-user-notifications | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. Not in release builds. |
| objc2-web-kit | 0.3.2 | Rust | LICENSE.md | https://github.com/madsmtm/objc2/tree/7b1abfd750a2cacaea71d6a56ecfb83cb7de560b | Upstream LICENSE.md names the license only (no copyright notice); standard texts appended. In release builds: macOS. |
| r-efi | 5.3.0 | Rust | AUTHORS | https://github.com/r-efi/r-efi/tree/97b55bed1c2c91dcbf787674849f05337ff80b33 | License terms are in AUTHORS, which the earlier collection did not pick up. Gridbase relies on the MIT or Apache-2.0 option, not LGPL-2.1-or-later. Not in release builds. |
| r-efi | 6.0.0 | Rust | AUTHORS | https://github.com/r-efi/r-efi/tree/7e1b0322d31d625f81a5656096330934f9cd835d | License terms are in AUTHORS, which the earlier collection did not pick up. Gridbase relies on the MIT or Apache-2.0 option, not LGPL-2.1-or-later. Not in release builds. |
| rsqlite-vfs | 0.2.0 | Rust | LICENSE | https://github.com/Spxg/sqlite-wasm-rs/tree/3d8318430bacd7d6a1aafdf5b5e54fb0fee8d451 | Not in release builds. |
| rustls-platform-verifier-android | 0.2.0 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/rustls/rustls-platform-verifier/tree/252e25161a91af476cbea620e29d277592d27ec7 | Crate-directory files are symlinks to the repository-root files, which were used. Not in release builds. |
| selectors | 0.41.0 | Rust | Source-file MPL-2.0 header + standard MPL-2.0 text | https://github.com/servo/stylo/tree/34d25f741765a0bdb894f8271852e633299352d8 | No license file upstream. Not in release builds. |
| tauri-plugin | 2.8.0 | Rust | LICENSE-APACHE-2.0, LICENSE-MIT, LICENSE.spdx | https://github.com/tauri-apps/tauri/tree/9379ff12ec0d87b969bb3e845acc5e34f19f5b31 | Not in release builds. |
| webview2-com | 0.39.1 | Rust | LICENSE | https://github.com/wravery/webview2-rs/tree/edc2caf886175ccaebe86078c9cfe1ae2a187328 | In release builds: Windows. |
| webview2-com-macros | 0.8.1 | Rust | LICENSE | https://github.com/wravery/webview2-rs/tree/dffa41a8a46d3f5565eefbff2de57d38d399f158 | Not in release builds. |
| webview2-com-sys | 0.39.1 | Rust | LICENSE | https://github.com/wravery/webview2-rs/tree/edc2caf886175ccaebe86078c9cfe1ae2a187328 | In release builds: Windows. |
| winapi-i686-pc-windows-gnu | 0.4.0 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/retep998/winapi-rs/tree/0.3.9 | No commit recorded in the crate; taken at winapi tag 0.3.9. Not in release builds. |
| winapi-x86_64-pc-windows-gnu | 0.4.0 | Rust | LICENSE-APACHE, LICENSE-MIT | https://github.com/retep998/winapi-rs/tree/0.3.9 | No commit recorded in the crate; taken at winapi tag 0.3.9. Not in release builds. |

## JavaScript dependencies

| Package | Version | Declared license | In release builds | Source |
| --- | --- | --- | --- | --- |
| tslib | 2.9.1 | 0BSD | Yes (frontend) | https://www.typescriptlang.org/ |
| @typescript/typescript-aix-ppc64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-darwin-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-darwin-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-freebsd-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-freebsd-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-arm | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-loong64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-mips64el | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-ppc64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-riscv64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-s390x | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-linux-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-netbsd-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-netbsd-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-openbsd-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-openbsd-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-sunos-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-win32-arm64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @typescript/typescript-win32-x64 | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| class-variance-authority | 0.7.1 | Apache-2.0 | Yes (frontend) | https://github.com/joe-bell/cva#readme |
| detect-libc | 2.1.2 | Apache-2.0 | No | https://github.com/lovell/detect-libc#readme |
| typescript | 7.0.2 | Apache-2.0 | No | https://www.typescriptlang.org/ |
| @tauri-apps/api | 2.13.0 | Apache-2.0 OR MIT | Yes (frontend) | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-darwin-arm64 | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-darwin-x64 | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-arm-gnueabihf | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-arm64-gnu | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-arm64-musl | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-riscv64-gnu | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-x64-gnu | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-linux-x64-musl | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-win32-arm64-msvc | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-win32-ia32-msvc | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| @tauri-apps/cli-win32-x64-msvc | 2.13.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri#readme |
| source-map-js | 1.2.4 | BSD-3-Clause | No | https://github.com/7rulnik/source-map-js |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | No | https://github.com/isaacs/node-graceful-fs#readme |
| lucide-react | 1.83.0 | ISC | Yes (frontend) | https://lucide.dev |
| picocolors | 1.1.1 | ISC | No | https://github.com/alexeyraspopov/picocolors#readme |
| @floating-ui/core | 1.8.0 | MIT | Yes (frontend) | https://floating-ui.com |
| @floating-ui/dom | 1.8.0 | MIT | Yes (frontend) | https://floating-ui.com |
| @floating-ui/react-dom | 2.1.9 | MIT | Yes (frontend) | https://floating-ui.com/docs/react-dom |
| @floating-ui/utils | 0.2.12 | MIT | Yes (frontend) | https://floating-ui.com |
| @jridgewell/gen-mapping | 0.3.13 | MIT | No | https://github.com/jridgewell/sourcemaps/tree/main/packages/gen-mapping |
| @jridgewell/remapping | 2.3.5 | MIT | No | https://github.com/jridgewell/sourcemaps/tree/main/packages/remapping |
| @jridgewell/resolve-uri | 3.1.3 | MIT | No | https://github.com/jridgewell/resolve-uri#readme |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | No | https://github.com/jridgewell/sourcemaps/tree/main/packages/sourcemap-codec |
| @jridgewell/trace-mapping | 0.3.31 | MIT | No | https://github.com/jridgewell/sourcemaps/tree/main/packages/trace-mapping |
| @oxc-project/types | 0.160.0 | MIT | No | https://oxc.rs |
| @radix-ui/number | 1.1.3 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/primitive | 1.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-accessible-icon | 1.2.0 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-accordion | 1.3.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-alert-dialog | 1.2.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-arrow | 1.1.17 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-aspect-ratio | 1.2.0 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-avatar | 1.3.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-checkbox | 1.4.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-collapsible | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-collection | 1.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-compose-refs | 1.1.5 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-context | 1.3.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-context-menu | 2.4.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-dialog | 1.3.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-direction | 1.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-dismissable-layer | 1.2.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-dropdown-menu | 2.2.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-focus-guards | 1.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-focus-scope | 1.3.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-form | 0.3.0 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-hover-card | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-id | 1.1.4 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-label | 2.1.17 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-menu | 2.2.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-menubar | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-navigation-menu | 1.4.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-one-time-password-field | 0.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-password-toggle-field | 0.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-popover | 1.3.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-popper | 1.4.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-portal | 1.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-presence | 1.1.11 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-primitive | 2.2.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-progress | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-radio-group | 1.5.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-roving-focus | 1.2.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-scroll-area | 1.4.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-select | 2.4.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-separator | 1.2.0 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-slider | 1.6.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-slot | 1.5.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-switch | 1.4.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-tabs | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-toast | 1.3.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-toggle | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-toggle-group | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-toolbar | 1.2.1 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-tooltip | 1.4.1 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-callback-ref | 1.1.5 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-controllable-state | 1.3.0 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-effect-event | 0.0.5 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-escape-keydown | 1.1.6 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-use-is-hydrated | 0.1.3 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-layout-effect | 1.1.4 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-use-previous | 1.1.4 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-use-rect | 1.1.4 | MIT | No | https://radix-ui.com/primitives |
| @radix-ui/react-use-size | 1.1.5 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/react-visually-hidden | 1.2.13 | MIT | Yes (frontend) | https://radix-ui.com/primitives |
| @radix-ui/rect | 1.1.3 | MIT | No | https://radix-ui.com/primitives |
| @rolldown/binding-android-arm-eabi | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-android-arm64 | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-darwin-arm64 | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-darwin-x64 | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-freebsd-x64 | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-arm-gnueabihf | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-arm64-gnu | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-arm64-musl | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-ppc64-gnu | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-s390x-gnu | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-x64-gnu | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-linux-x64-musl | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-openharmony-arm64 | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-wasm32-wasi | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-win32-arm64-msvc | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/binding-win32-x64-msvc | 1.3.4 | MIT | No | https://rolldown.rs/ |
| @rolldown/pluginutils | 1.1.1 | MIT | No | https://github.com/rolldown/plugins/tree/main/packages/pluginutils#readme |
| @tailwindcss/node | 4.3.5 | MIT | No | https://tailwindcss.com |
| @tailwindcss/oxide | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-android-arm64 | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-darwin-arm64 | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-darwin-x64 | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-freebsd-x64 | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-linux-arm-gnueabihf | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-linux-arm64-gnu | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-linux-arm64-musl | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-linux-x64-gnu | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-linux-x64-musl | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-wasm32-wasi | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss#readme |
| @tailwindcss/oxide-win32-arm64-msvc | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/oxide-win32-x64-msvc | 4.3.5 | MIT | No | https://github.com/tailwindlabs/tailwindcss |
| @tailwindcss/vite | 4.3.5 | MIT | No | https://tailwindcss.com |
| @tanstack/react-table | 8.21.3 | MIT | Yes (frontend) | https://tanstack.com/table |
| @tanstack/react-virtual | 3.14.28 | MIT | Yes (frontend) | https://tanstack.com/virtual |
| @tanstack/table-core | 8.21.3 | MIT | Yes (frontend) | https://tanstack.com/table |
| @tanstack/virtual-core | 3.19.13 | MIT | Yes (frontend) | https://tanstack.com/virtual |
| @tiptap/core | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-blockquote | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-bold | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-bubble-menu | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-bullet-list | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-code | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-code-block | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-document | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-dropcursor | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-floating-menu | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-gapcursor | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-hard-break | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-heading | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-horizontal-rule | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-italic | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-link | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-list | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-list-item | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-list-keymap | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-ordered-list | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/extension-paragraph | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-strike | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-text | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extension-underline | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/extensions | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/markdown | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/pm | 3.35.4 | MIT | No | https://tiptap.dev |
| @tiptap/react | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @tiptap/starter-kit | 3.35.4 | MIT | Yes (frontend) | https://tiptap.dev |
| @types/node | 26.6.11 | MIT | No | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node |
| @types/react | 19.3.3 | MIT | No | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react |
| @types/react-dom | 19.3.0 | MIT | No | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react-dom |
| @types/use-sync-external-store | 0.0.6 | MIT | No | https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/use-sync-external-store |
| @vitejs/plugin-react | 6.3.0 | MIT | No | https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react#readme |
| aria-hidden | 1.2.6 | MIT | Yes (frontend) | https://github.com/theKashey/aria-hidden#readme |
| clsx | 2.1.1 | MIT | Yes (frontend) | https://github.com/lukeed/clsx#readme |
| cmdk | 1.1.1 | MIT | Yes (frontend) | https://github.com/pacocoursey/cmdk#readme |
| csstype | 3.2.4 | MIT | No | https://github.com/frenic/csstype#readme |
| detect-node-es | 1.1.0 | MIT | No | https://github.com/thekashey/detect-node |
| enhanced-resolve | 5.27.0 | MIT | No | https://github.com/webpack/enhanced-resolve#readme |
| fast-equals | 5.4.8 | MIT | Yes (frontend) | https://github.com/planttheidea/fast-equals#readme |
| fdir | 6.5.0 | MIT | No | https://github.com/thecodrr/fdir#readme |
| fsevents | 2.3.3 | MIT | No | https://github.com/fsevents/fsevents |
| get-nonce | 1.0.1 | MIT | Yes (frontend) | https://github.com/theKashey/get-nonce |
| jiti | 2.7.0 | MIT | No | https://github.com/unjs/jiti#readme |
| linkifyjs | 4.4.0 | MIT | Yes (frontend) | https://linkify.js.org |
| magic-string | 1.4.5 | MIT | No | https://github.com/Rich-Harris/magic-string#readme |
| marked | 17.0.6 | MIT | Yes (frontend) | https://marked.js.org |
| nanoid | 3.3.20 | MIT | No | https://github.com/ai/nanoid#readme |
| napi-windows-process-start-time | 0.1.0 | MIT | No | https://github.com/sapphi-red/napi-windows-process-start-time#readme |
| orderedmap | 2.1.1 | MIT | Yes (frontend) | https://github.com/marijnh/orderedmap#readme |
| picomatch | 4.0.7 | MIT | No | https://github.com/micromatch/picomatch |
| postcss | 8.5.34 | MIT | No | https://postcss.org/ |
| prosemirror-changeset | 2.5.1 | MIT | No | https://code.haverbeke.berlin/prosemirror/prosemirror-changeset |
| prosemirror-commands | 1.7.3 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-commands |
| prosemirror-dropcursor | 1.8.4 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-dropcursor |
| prosemirror-gapcursor | 1.4.1 | MIT | Yes (frontend) | https://github.com/prosemirror/prosemirror-gapcursor#readme |
| prosemirror-history | 1.5.3 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-history |
| prosemirror-inputrules | 1.7.0 | MIT | No | https://code.haverbeke.berlin/prosemirror/prosemirror-inputrules |
| prosemirror-keymap | 1.2.3 | MIT | Yes (frontend) | https://github.com/prosemirror/prosemirror-keymap#readme |
| prosemirror-model | 1.26.0 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-model |
| prosemirror-schema-list | 1.6.1 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-schema-list |
| prosemirror-state | 1.4.4 | MIT | Yes (frontend) | https://github.com/prosemirror/prosemirror-state#readme |
| prosemirror-tables | 1.8.5 | MIT | No | https://github.com/ProseMirror/prosemirror-tables#readme |
| prosemirror-transform | 1.14.0 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-transform |
| prosemirror-view | 1.46.0 | MIT | Yes (frontend) | https://code.haverbeke.berlin/prosemirror/prosemirror-view |
| radix-ui | 1.8.1 | MIT | No | https://radix-ui.com/primitives |
| react | 19.3.1 | MIT | Yes (frontend) | https://react.dev/ |
| react-dom | 19.3.1 | MIT | Yes (frontend) | https://react.dev/ |
| react-remove-scroll | 2.7.2 | MIT | Yes (frontend) | https://github.com/theKashey/react-remove-scroll#readme |
| react-remove-scroll-bar | 2.3.8 | MIT | Yes (frontend) | https://github.com/theKashey/react-remove-scroll-bar#readme |
| react-style-singleton | 2.2.3 | MIT | Yes (frontend) | https://github.com/theKashey/react-style-singleton#readme |
| rolldown | 1.3.4 | MIT | No | https://rolldown.rs/ |
| rope-sequence | 1.3.4 | MIT | Yes (frontend) | https://github.com/marijnh/rope-sequence#readme |
| scheduler | 0.28.0 | MIT | Yes (frontend) | https://react.dev/ |
| tailwind-merge | 3.7.1 | MIT | Yes (frontend) | https://github.com/dcastil/tailwind-merge |
| tailwindcss | 4.3.5 | MIT | Yes (frontend) | https://tailwindcss.com |
| tapable | 2.3.4 | MIT | No | https://github.com/webpack/tapable |
| tinyglobby | 0.2.17 | MIT | No | https://superchupu.dev/tinyglobby |
| tw-animate-css | 1.4.0 | MIT | Yes (frontend) | https://github.com/Wombosvideo/tw-animate-css#readme |
| undici-types | 8.9.0 | MIT | No | https://undici.nodejs.org |
| use-callback-ref | 1.3.3 | MIT | Yes (frontend) | https://github.com/theKashey/use-callback-ref#readme |
| use-sidecar | 1.1.3 | MIT | Yes (frontend) | https://github.com/theKashey/use-sidecar |
| use-sync-external-store | 1.7.0 | MIT | Yes (frontend) | https://github.com/react/react#readme |
| vite | 8.4.0 | MIT | No | https://vite.dev |
| w3c-keyname | 2.2.8 | MIT | Yes (frontend) | https://github.com/marijnh/w3c-keyname#readme |
| zustand | 5.1.0 | MIT | Yes (frontend) | https://github.com/pmndrs/zustand |
| @tauri-apps/plugin-dialog | 2.8.4 | MIT OR Apache-2.0 | Yes (frontend) | https://github.com/tauri-apps/plugins-workspace#readme |
| @tauri-apps/plugin-opener | 2.7.3 | MIT OR Apache-2.0 | Yes (frontend) | https://github.com/tauri-apps/plugins-workspace#readme |
| @tauri-apps/plugin-process | 2.4.0 | MIT OR Apache-2.0 | Yes (frontend) | https://github.com/tauri-apps/plugins-workspace#readme |
| @tauri-apps/plugin-updater | 2.14.1 | MIT OR Apache-2.0 | Yes (frontend) | https://github.com/tauri-apps/plugins-workspace#readme |
| lightningcss | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | No | https://github.com/parcel-bundler/lightningcss#readme |

## Rust dependencies

| Package | Version | Declared license | In release builds | Source |
| --- | --- | --- | --- | --- |
| adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/oyvindln/adler2 |
| aho-corasick | 1.1.5 | Unlicense OR MIT | Linux, macOS, Windows | https://github.com/BurntSushi/aho-corasick |
| alloc-no-stdlib | 3.0.0 | BSD-3-Clause | Linux, macOS, Windows | https://github.com/dropbox/rust-alloc-no-stdlib |
| alloc-stdlib | 0.3.0 | BSD-3-Clause | Linux, macOS, Windows | https://github.com/dropbox/rust-alloc-no-stdlib |
| android_log-sys | 0.3.2 | MIT OR Apache-2.0 | No | https://github.com/rust-mobile/android_log-sys-rs |
| android_logger | 0.15.1 | MIT OR Apache-2.0 | No | https://github.com/rust-mobile/android_logger-rs |
| android_system_properties | 0.1.6 | MIT OR Apache-2.0 | No | https://github.com/nical/android_system_properties |
| anyhow | 1.0.105 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/anyhow |
| async-broadcast | 0.7.2 | MIT OR Apache-2.0 | Linux | https://github.com/smol-rs/async-broadcast |
| async-channel | 2.5.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-channel |
| async-executor | 1.14.1 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-executor |
| async-io | 2.6.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-io |
| async-lock | 3.5.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-lock |
| async-process | 2.5.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-process |
| async-recursion | 1.2.0 | MIT OR Apache-2.0 | No | https://github.com/dcchut/async-recursion |
| async-signal | 0.2.14 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-signal |
| async-task | 4.7.1 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/async-task |
| async-trait | 0.1.92 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/async-trait |
| atk | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| atk-sys | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| atomic-waker | 1.1.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/smol-rs/atomic-waker |
| autocfg | 1.5.1 | Apache-2.0 OR MIT | No | https://github.com/cuviper/autocfg |
| base64 | 0.21.7 | MIT OR Apache-2.0 | No | https://github.com/marshallpierce/rust-base64 |
| base64 | 0.23.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/marshallpierce/rust-base64 |
| bit-set | 0.11.1 | Apache-2.0 OR MIT | No | https://github.com/contain-rs/bit-vec |
| bit-vec | 0.10.2 | Apache-2.0 OR MIT | No | https://github.com/contain-rs/bit-vec |
| bitflags | 2.13.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/bitflags/bitflags |
| block-buffer | 0.12.1 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/utils |
| block2 | 0.6.2 | MIT | macOS | https://github.com/madsmtm/objc2 |
| blocking | 1.7.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/blocking |
| brotli | 9.1.3 | BSD-3-Clause AND MIT | Linux, macOS, Windows | https://github.com/dropbox/rust-brotli |
| brotli-decompressor | 6.4.0 | BSD-3-Clause/MIT | Linux, macOS, Windows | https://github.com/dropbox/rust-brotli-decompressor |
| bs58 | 0.5.1 | MIT/Apache-2.0 | No | https://github.com/Nullus157/bs58-rs |
| bumpalo | 3.20.4 | MIT OR Apache-2.0 | No | https://github.com/fitzgen/bumpalo |
| bytemuck | 1.25.2 | Zlib OR Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/Lokathor/bytemuck |
| byteorder | 1.5.0 | Unlicense OR MIT | No | https://github.com/BurntSushi/byteorder |
| byteorder-lite | 0.1.0 | Unlicense OR MIT | Linux, macOS, Windows | https://github.com/image-rs/byteorder-lite |
| bytes | 1.12.2 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/bytes |
| cairo-rs | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| cairo-sys-rs | 0.22.9 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| camino | 1.2.6 | MIT OR Apache-2.0 | No | https://github.com/camino-rs/camino |
| cargo-platform | 0.3.3 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/cargo |
| cargo_metadata | 0.23.1 | MIT | No | https://github.com/oli-obk/cargo_metadata |
| cargo_toml | 1.0.1 | Apache-2.0 OR MIT | No | https://gitlab.com/lib.rs/cargo_toml |
| cc | 1.12.0 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/cc-rs |
| cesu8 | 1.1.0 | Apache-2.0/MIT | No | https://github.com/emk/cesu8-rs |
| cfb | 0.14.0 | MIT | Linux, macOS, Windows | https://github.com/mdsteele/rust-cfb |
| cfg-expr | 0.20.11 | MIT OR Apache-2.0 | No | https://github.com/EmbarkStudios/cfg-expr |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/cfg-if |
| cfg_aliases | 0.2.2 | MIT | No | https://github.com/katharostech/cfg_aliases |
| chrono | 0.4.45 | MIT OR Apache-2.0 | No | https://github.com/chronotope/chrono |
| color_quant | 1.1.0 | MIT | Linux, macOS, Windows | https://github.com/image-rs/color_quant.git |
| combine | 4.6.9 | MIT | No | https://github.com/Marwes/combine |
| concurrent-queue | 2.5.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/concurrent-queue |
| const-oid | 0.10.3 | Apache-2.0 OR MIT | No | https://github.com/RustCrypto/formats |
| constant_time_eq | 0.6.2 | CC0-1.0 OR MIT-0 OR Apache-2.0 | Windows | https://codeberg.org/cesarb/constant_time_eq |
| cookie | 0.18.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/SergioBenitez/cookie-rs |
| core-foundation | 0.10.1 | MIT OR Apache-2.0 | macOS | https://github.com/servo/core-foundation-rs |
| core-foundation | 0.9.4 | MIT OR Apache-2.0 | macOS | https://github.com/servo/core-foundation-rs |
| core-foundation-sys | 0.8.7 | MIT OR Apache-2.0 | macOS | https://github.com/servo/core-foundation-rs |
| core-graphics | 0.25.0 | MIT OR Apache-2.0 | macOS | https://github.com/servo/core-foundation-rs |
| core-graphics-types | 0.2.0 | MIT OR Apache-2.0 | macOS | https://github.com/servo/core-foundation-rs |
| cpufeatures | 0.3.1 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/utils |
| crc32fast | 1.5.6 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/srijs/rust-crc32fast |
| crossbeam-channel | 0.5.17 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/crossbeam-rs/crossbeam |
| crossbeam-utils | 0.8.23 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/crossbeam-rs/crossbeam |
| crypto-common | 0.2.2 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/traits |
| cssparser | 0.38.0 | MPL-2.0 | No | https://github.com/servo/rust-cssparser |
| cssparser-macros | 0.7.1 | MPL-2.0 | No | https://github.com/servo/rust-cssparser |
| ctor | 1.0.14 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/mmastrac/linktime |
| darling | 0.24.1 | MIT | No | https://github.com/TedDriggs/darling |
| darling_core | 0.24.1 | MIT | No | https://github.com/TedDriggs/darling |
| darling_macro | 0.24.1 | MIT | No | https://github.com/TedDriggs/darling |
| dbus | 0.9.12 | Apache-2.0/MIT | Linux | https://github.com/diwic/dbus-rs |
| deranged | 0.5.9 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/jhpratt/deranged |
| derive_more | 2.1.1 | MIT | No | https://github.com/JelteF/derive_more |
| derive_more-impl | 2.1.1 | MIT | No | https://github.com/JelteF/derive_more |
| digest | 0.11.3 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/traits |
| dirs | 7.0.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://codeberg.org/dirs/dirs-rs |
| dirs-sys | 0.5.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dirs-dev/dirs-sys-rs |
| dispatch2 | 0.3.1 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| displaydoc | 0.2.7 | MIT OR Apache-2.0 | No | https://github.com/yaahc/displaydoc |
| dlib | 0.5.3 | MIT | Linux | https://github.com/elinorbgr/dlib |
| dlopen2 | 0.8.2 | MIT | Linux | https://github.com/OpenByteDev/dlopen2 |
| dlopen2_derive | 0.4.3 | MIT | No | https://github.com/OpenByteDev/dlopen2 |
| dom_query | 0.30.0 | MIT | No | https://github.com/niklak/dom_query |
| downcast-rs | 1.2.1 | MIT/Apache-2.0 | Linux | https://github.com/marcianx/downcast-rs |
| dpi | 0.1.2 | Apache-2.0 AND MIT | Linux, macOS, Windows | https://github.com/rust-windowing/winit |
| dtoa | 1.0.11 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/dtoa |
| dtoa-short | 0.3.5 | MPL-2.0 | No | https://github.com/upsuper/dtoa-short |
| dunce | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | Linux, macOS, Windows | https://gitlab.com/kornelski/dunce |
| dyn-clone | 1.0.20 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/dyn-clone |
| embed-resource | 3.0.12 | MIT | No | https://github.com/nabijaczleweli/rust-embed-resource |
| embed_plist | 1.2.2 | MIT OR Apache-2.0 | macOS | https://github.com/nvzqz/embed-plist-rs |
| endi | 1.1.1 | MIT | Linux | https://github.com/zeenix/endi |
| enumflags2 | 0.7.12 | MIT OR Apache-2.0 | Linux | https://github.com/meithecatte/enumflags2 |
| enumflags2_derive | 0.7.12 | MIT OR Apache-2.0 | No | https://github.com/meithecatte/enumflags2 |
| env_filter | 0.1.4 | MIT OR Apache-2.0 | No | https://github.com/rust-cli/env_logger |
| equivalent | 1.0.3 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/indexmap-rs/equivalent |
| erased-serde | 0.4.11 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/erased-serde |
| errno | 0.3.15 | MIT OR Apache-2.0 | Linux, macOS | https://github.com/lambda-fairy/rust-errno |
| event-listener | 5.4.2 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/event-listener |
| event-listener-strategy | 0.5.4 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/event-listener-strategy |
| fallible-iterator | 0.3.0 | MIT/Apache-2.0 | Linux, macOS, Windows | https://github.com/sfackler/rust-fallible-iterator |
| fallible-streaming-iterator | 0.1.9 | MIT/Apache-2.0 | Linux, macOS, Windows | https://github.com/sfackler/fallible-streaming-iterator |
| fastrand | 2.5.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/smol-rs/fastrand |
| fdeflate | 0.3.7 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/fdeflate |
| fern | 0.7.1 | MIT | Linux, macOS, Windows | https://github.com/daboross/fern |
| field-offset | 0.3.6 | MIT OR Apache-2.0 | Linux | https://github.com/Diggsey/rust-field-offset |
| filetime | 0.2.30 | MIT/Apache-2.0 | Linux, macOS | https://github.com/alexcrichton/filetime |
| find-msvc-tools | 0.1.16 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/cc-rs |
| flate2 | 1.1.11 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/flate2-rs |
| fnv | 1.0.7 | Apache-2.0 / MIT | Linux, macOS, Windows | https://github.com/servo/rust-fnv |
| foldhash | 0.2.0 | Zlib | Linux, macOS, Windows | https://github.com/orlp/foldhash |
| foreign-types | 0.5.0 | MIT/Apache-2.0 | macOS | https://github.com/sfackler/foreign-types |
| foreign-types-macros | 0.2.4 | MIT/Apache-2.0 | No | https://github.com/sfackler/foreign-types |
| foreign-types-shared | 0.3.1 | MIT/Apache-2.0 | macOS | https://github.com/sfackler/foreign-types |
| form_urlencoded | 1.2.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/servo/rust-url |
| futures-channel | 0.3.34 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/futures-rs |
| futures-core | 0.3.34 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/futures-rs |
| futures-executor | 0.3.34 | MIT OR Apache-2.0 | Linux | https://github.com/rust-lang/futures-rs |
| futures-io | 0.3.34 | MIT OR Apache-2.0 | Linux | https://github.com/rust-lang/futures-rs |
| futures-lite | 2.6.1 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/futures-lite |
| futures-macro | 0.3.34 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/futures-rs |
| futures-sink | 0.3.34 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/futures-rs |
| futures-task | 0.3.34 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/futures-rs |
| futures-util | 0.3.34 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/futures-rs |
| gdk | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gdk-pixbuf | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| gdk-pixbuf-sys | 0.22.9 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| gdk-sys | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gdkwayland-sys | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gdkx11 | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gdkx11-sys | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| getrandom | 0.2.17 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-random/getrandom |
| getrandom | 0.3.4 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-random/getrandom |
| getrandom | 0.4.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-random/getrandom |
| gif | 0.14.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/image-gif |
| gio | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| gio-sys | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| glib | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| glib-macros | 0.22.11 | MIT | No | https://github.com/gtk-rs/gtk-rs-core |
| glib-sys | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| glob | 0.3.4 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/glob |
| gobject-sys | 0.22.9 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| gtk | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gtk-sys | 0.19.0 | MIT | Linux | https://github.com/gtk-rs/gtk3-rs |
| gtk3-macros | 0.19.0 | MIT | No | https://github.com/gtk-rs/gtk3-rs |
| hashbrown | 0.12.3 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/hashbrown |
| hashbrown | 0.17.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/hashbrown |
| hashlink | 0.12.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/djc/hashlink |
| heck | 0.5.0 | MIT OR Apache-2.0 | No | https://github.com/withoutboats/heck |
| hermit-abi | 0.5.3 | MIT OR Apache-2.0 | No | https://github.com/hermit-os/hermit-rs |
| hex | 0.4.3 | MIT OR Apache-2.0 | Linux | https://github.com/KokaKiwi/rust-hex |
| html5ever | 0.40.1 | MIT OR Apache-2.0 | No | https://github.com/servo/html5ever |
| http | 1.5.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/hyperium/http |
| http-body | 1.1.0 | MIT | Linux, macOS, Windows | https://github.com/hyperium/http-body |
| http-body-util | 0.1.5 | MIT | Linux, macOS, Windows | https://github.com/hyperium/http-body |
| http-range | 0.1.6 | MIT | Linux, macOS, Windows | https://github.com/bancek/rust-http-range.git |
| httparse | 1.10.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/seanmonstar/httparse |
| hybrid-array | 0.4.15 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/hybrid-array |
| hyper | 1.13.0 | MIT | Linux, macOS, Windows | https://github.com/hyperium/hyper |
| hyper-rustls | 0.27.10 | Apache-2.0 OR ISC OR MIT | Linux, macOS, Windows | https://github.com/rustls/hyper-rustls |
| hyper-util | 0.1.21 | MIT | Linux, macOS, Windows | https://github.com/hyperium/hyper-util |
| iana-time-zone | 0.1.65 | MIT OR Apache-2.0 | No | https://github.com/strawlab/iana-time-zone |
| iana-time-zone-haiku | 0.1.2 | MIT OR Apache-2.0 | No | https://github.com/strawlab/iana-time-zone |
| ico | 0.6.0 | MIT | No | https://github.com/mdsteele/rust-ico |
| icu_collections | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_locale_core | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_normalizer | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_normalizer_data | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_properties | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_properties_data | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| icu_provider | 2.4.0 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| ident_case | 1.0.1 | MIT/Apache-2.0 | No | https://github.com/TedDriggs/ident_case |
| idna | 1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/servo/rust-url/ |
| idna_adapter | 1.2.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/hsivonen/idna_adapter |
| image | 0.25.10 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/image |
| image-webp | 0.2.4 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/image-webp |
| indexmap | 1.9.3 | Apache-2.0 OR MIT | No | https://github.com/bluss/indexmap |
| indexmap | 2.14.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/indexmap-rs/indexmap |
| infer | 0.22.0 | MIT | Linux, macOS, Windows | https://github.com/bojand/infer |
| ipnet | 2.12.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/krisprice/ipnet |
| is-docker | 0.2.0 | MIT | Linux | https://github.com/TheLarkInn/is-docker |
| is-wsl | 0.4.0 | MIT | Linux | https://github.com/TheLarkInn/is-wsl |
| itoa | 1.0.19 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/itoa |
| javascriptcore-rs | 2.0.0 | MIT | Linux | https://github.com/tauri-apps/javascriptcore-rs |
| javascriptcore-rs-sys | 2.0.0 | MIT | Linux | https://github.com/tauri-apps/javascriptcore-rs |
| jiff | 0.2.46 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff | 1.0.3 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-core | 0.1.8 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-core | 1.0.2 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-static | 0.2.46 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-static | 1.0.3 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-tzdb | 0.1.10 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-tzdb | 1.0.0 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-tzdb-platform | 0.1.3 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jiff-tzdb-platform | 1.0.0 | Unlicense OR MIT | No | https://github.com/BurntSushi/jiff |
| jni | 0.21.1 | MIT/Apache-2.0 | No | https://github.com/jni-rs/jni-rs |
| jni | 0.22.4 | MIT OR Apache-2.0 | No | https://github.com/jni-rs/jni-rs |
| jni-macros | 0.22.4 | MIT OR Apache-2.0 | No | https://github.com/jni-rs/jni-rs |
| jni-sys | 0.3.1 | MIT OR Apache-2.0 | No | https://github.com/jni-rs/jni-sys |
| jni-sys | 0.4.1 | MIT OR Apache-2.0 | No | https://github.com/jni-rs/jni-sys |
| jni-sys-macros | 0.4.1 | MIT OR Apache-2.0 | No | https://github.com/jni-rs/jni-sys |
| js-sys | 0.3.107 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/js-sys |
| json-patch | 5.0.0 | MIT/Apache-2.0 | Linux, macOS, Windows | https://github.com/idubrov/json-patch |
| jsonptr | 0.8.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/chanced/jsonptr |
| keyboard-types | 0.8.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-windowing/keyboard-types |
| libappindicator | 0.10.0 | Apache-2.0 OR MIT | No |  |
| libappindicator-sys | 0.10.0 | Apache-2.0 OR MIT | No |  |
| libc | 0.2.191 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/libc |
| libdbus-sys | 0.2.7 | Apache-2.0/MIT | Linux | https://github.com/diwic/dbus-rs |
| libloading | 0.8.9 | ISC | Linux | https://github.com/nagisa/rust_libloading/ |
| libloading | 0.9.1 | ISC | No | https://github.com/nagisa/rust_libloading/ |
| libredox | 0.1.25 | MIT | No | https://gitlab.redox-os.org/redox-os/libredox.git |
| libsqlite3-sys | 0.40.0 | MIT | Linux, macOS, Windows | https://github.com/rusqlite/rusqlite |
| link-section | 0.19.4 | Apache-2.0 OR MIT | No | https://github.com/mmastrac/linktime |
| linux-raw-sys | 0.12.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | Linux | https://github.com/sunfishcode/linux-raw-sys |
| litemap | 0.8.3 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| lock_api | 0.4.14 | MIT OR Apache-2.0 | Linux, Windows | https://github.com/Amanieu/parking_lot |
| log | 0.4.35 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/log |
| markup5ever | 0.40.0 | MIT OR Apache-2.0 | No | https://github.com/servo/html5ever |
| memchr | 2.8.3 | Unlicense OR MIT | Linux, macOS, Windows | https://github.com/BurntSushi/memchr |
| memoffset | 0.9.1 | MIT | Linux | https://github.com/Gilnaa/memoffset |
| mime | 0.3.18 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/hyperium/mime |
| mime_guess | 2.0.5 | MIT | Linux, macOS, Windows | https://github.com/abonander/mime_guess |
| minisign-verify | 0.3.0 | MIT | Linux, macOS, Windows | https://github.com/jedisct1/rust-minisign-verify |
| miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 | Linux, macOS, Windows | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| miniz_oxide | 0.9.1 | MIT OR Zlib OR Apache-2.0 | Linux, macOS, Windows | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| mio | 1.2.5 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/mio |
| moxcms | 0.8.1 | BSD-3-Clause OR Apache-2.0 | Linux, macOS, Windows | https://github.com/awxkee/moxcms.git |
| muda | 0.22.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/muda |
| ndk | 0.9.0 | MIT OR Apache-2.0 | No | https://github.com/rust-mobile/ndk |
| ndk-context | 0.1.1 | MIT OR Apache-2.0 | No | https://github.com/rust-windowing/android-ndk-rs |
| ndk-sys | 0.6.0+11769913 | MIT OR Apache-2.0 | No | https://github.com/rust-mobile/ndk |
| new_debug_unreachable | 1.0.6 | MIT | No | https://github.com/mbrubeck/rust-debug-unreachable |
| nix | 0.32.0 | MIT | No | https://github.com/nix-rust/nix |
| num-conv | 0.2.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/jhpratt/num-conv |
| num-traits | 0.2.19 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-num/num-traits |
| num_enum | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | No | https://github.com/illicitonion/num_enum |
| num_enum_derive | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | No | https://github.com/illicitonion/num_enum |
| num_threads | 0.1.8 | MIT OR Apache-2.0 | Linux, macOS | https://github.com/jhpratt/num_threads |
| objc2 | 0.6.5 | MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-app-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-cloud-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-core-data | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-core-foundation | 0.3.2 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-core-graphics | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-core-image | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-core-location | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-core-text | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-encode | 4.1.0 | MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-exception-helper | 0.1.1 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-foundation | 0.3.2 | MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-io-surface | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-osa-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-quartz-core | 0.3.2 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| objc2-ui-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-user-notifications | 0.3.2 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/madsmtm/objc2 |
| objc2-web-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | macOS | https://github.com/madsmtm/objc2 |
| once_cell | 1.21.4 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/matklad/once_cell |
| open | 5.4.5 | MIT | Linux, macOS, Windows | https://github.com/Byron/open-rs |
| openssl-probe | 0.2.2 | MIT OR Apache-2.0 | Linux | https://github.com/rustls/openssl-probe |
| option-ext | 0.2.0 | MPL-2.0 | Linux, macOS, Windows | https://github.com/soc/option-ext.git |
| ordered-stream | 0.2.0 | MIT OR Apache-2.0 | Linux | https://github.com/danieldg/ordered-stream |
| osakit | 0.3.1 | MIT OR Apache-2.0 | macOS | https://github.com/mdevils/rust-osakit |
| pango | 0.22.9 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| pango-sys | 0.22.11 | MIT | Linux | https://github.com/gtk-rs/gtk-rs-core |
| parking | 2.2.1 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/parking |
| parking_lot | 0.12.5 | MIT OR Apache-2.0 | Linux, Windows | https://github.com/Amanieu/parking_lot |
| parking_lot_core | 0.9.12 | MIT OR Apache-2.0 | Linux, Windows | https://github.com/Amanieu/parking_lot |
| percent-encoding | 2.3.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/servo/rust-url/ |
| phf | 0.14.0 | MIT | Linux, macOS, Windows | https://github.com/rust-phf/rust-phf |
| phf_codegen | 0.14.0 | MIT | No | https://github.com/rust-phf/rust-phf |
| phf_generator | 0.14.0 | MIT | No | https://github.com/rust-phf/rust-phf |
| phf_macros | 0.14.0 | MIT | No | https://github.com/rust-phf/rust-phf |
| phf_shared | 0.14.0 | MIT | Linux, macOS, Windows | https://github.com/rust-phf/rust-phf |
| pin-project-lite | 0.2.18 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/taiki-e/pin-project-lite |
| piper | 0.2.5 | MIT OR Apache-2.0 | Linux | https://github.com/smol-rs/piper |
| pkg-config | 0.3.34 | MIT OR Apache-2.0 | No | https://github.com/rust-lang/pkg-config-rs |
| plist | 1.10.5 | MIT | Linux, macOS, Windows | https://github.com/ebarnard/rust-plist/ |
| png | 0.18.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/image-png |
| polling | 3.11.0 | Apache-2.0 OR MIT | Linux | https://github.com/smol-rs/polling |
| pollster | 0.4.0 | Apache-2.0/MIT | Linux | https://github.com/zesterer/pollster |
| portable-atomic | 1.15.0 | Apache-2.0 OR MIT | No | https://github.com/taiki-e/portable-atomic |
| portable-atomic-util | 0.2.8 | Apache-2.0 OR MIT | No | https://github.com/taiki-e/portable-atomic-util |
| potential_utf | 0.1.6 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| powerfmt | 0.2.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/jhpratt/powerfmt |
| precomputed-hash | 0.1.1 | MIT | No | https://github.com/emilio/precomputed-hash |
| proc-macro-crate | 3.5.0 | MIT OR Apache-2.0 | No | https://github.com/bkchr/proc-macro-crate |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | Linux | https://github.com/dtolnay/proc-macro2 |
| pxfm | 0.1.30 | BSD-3-Clause OR Apache-2.0 | Linux, macOS, Windows | https://github.com/awxkee/pxfm |
| quick-error | 2.0.1 | MIT/Apache-2.0 | Linux, macOS, Windows | http://github.com/tailhook/quick-error |
| quick-xml | 0.41.0 | MIT | No | https://github.com/tafia/quick-xml |
| quick-xml | 0.42.0 | MIT | Linux, macOS, Windows | https://github.com/tafia/quick-xml |
| quote | 1.0.47 | MIT OR Apache-2.0 | Linux | https://github.com/dtolnay/quote |
| r-efi | 5.3.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | No | https://github.com/r-efi/r-efi |
| r-efi | 6.0.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | No | https://github.com/r-efi/r-efi |
| raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib | Linux, macOS, Windows | https://github.com/rust-windowing/raw-window-handle |
| redox_syscall | 0.5.18 | MIT | No | https://gitlab.redox-os.org/redox-os/syscall |
| redox_users | 0.5.3 | MIT | No | https://gitlab.redox-os.org/redox-os/users |
| ref-cast | 1.0.27 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/ref-cast |
| ref-cast-impl | 1.0.27 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/ref-cast |
| regex | 1.13.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/regex |
| regex-automata | 0.4.19 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/regex |
| regex-syntax | 0.8.12 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/regex |
| reqwest | 0.13.5 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/seanmonstar/reqwest |
| rfd | 0.17.2 | MIT | Linux, macOS, Windows | https://github.com/PolyMeilex/rfd |
| ring | 0.17.14 | Apache-2.0 AND ISC | Linux, macOS, Windows | https://github.com/briansmith/ring |
| rsqlite-vfs | 0.2.0 | MIT | No | https://github.com/Spxg/sqlite-wasm-rs |
| rusqlite | 0.43.0 | MIT | Linux, macOS, Windows | https://github.com/rusqlite/rusqlite |
| rustc-hash | 2.1.3 | Apache-2.0 OR MIT | No | https://github.com/rust-lang/rustc-hash |
| rustc_version | 0.4.1 | MIT OR Apache-2.0 | No | https://github.com/djc/rustc-version-rs |
| rustix | 1.1.6 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | Linux, macOS | https://github.com/bytecodealliance/rustix |
| rustls | 0.23.48 | Apache-2.0 OR ISC OR MIT | Linux, macOS, Windows | https://github.com/rustls/rustls |
| rustls-native-certs | 0.8.5 | Apache-2.0 OR ISC OR MIT | Linux | https://github.com/rustls/rustls-native-certs |
| rustls-pki-types | 1.16.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rustls/pki-types |
| rustls-platform-verifier | 0.7.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rustls/rustls-platform-verifier |
| rustls-platform-verifier-android | 0.2.0 | MIT OR Apache-2.0 | No | https://github.com/rustls/rustls-platform-verifier |
| rustls-webpki | 0.103.17 | ISC | Linux, macOS, Windows | https://github.com/rustls/webpki |
| rustversion | 1.0.23 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/rustversion |
| same-file | 1.0.6 | Unlicense/MIT | Linux, macOS, Windows | https://github.com/BurntSushi/same-file |
| schannel | 0.1.30 | MIT | No | https://github.com/steffengy/schannel-rs |
| schemars | 0.8.22 | MIT | No | https://github.com/GREsau/schemars |
| schemars | 0.9.0 | MIT | No | https://github.com/GREsau/schemars |
| schemars | 1.2.3 | MIT | No | https://github.com/GREsau/schemars |
| schemars_derive | 0.8.22 | MIT | No | https://github.com/GREsau/schemars |
| scoped-tls | 1.0.1 | MIT/Apache-2.0 | Linux | https://github.com/alexcrichton/scoped-tls |
| scopeguard | 1.2.0 | MIT OR Apache-2.0 | Linux, Windows | https://github.com/bluss/scopeguard |
| security-framework | 3.7.0 | MIT OR Apache-2.0 | macOS | https://github.com/kornelski/rust-security-framework |
| security-framework-sys | 2.17.0 | MIT OR Apache-2.0 | macOS | https://github.com/kornelski/rust-security-framework |
| selectors | 0.41.0 | MPL-2.0 | No | https://github.com/servo/stylo |
| semver | 1.0.28 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/semver |
| serde | 1.0.229 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/serde-rs/serde |
| serde-untagged | 0.1.9 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/serde-untagged |
| serde_core | 1.0.229 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/serde-rs/serde |
| serde_derive | 1.0.229 | MIT OR Apache-2.0 | No | https://github.com/serde-rs/serde |
| serde_derive_internals | 0.29.1 | MIT OR Apache-2.0 | No | https://github.com/serde-rs/serde |
| serde_json | 1.0.154 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/serde-rs/json |
| serde_repr | 0.1.21 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/serde-repr |
| serde_spanned | 1.1.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/toml-rs/toml |
| serde_with | 3.25.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/jonasbb/serde_with/ |
| serde_with_macros | 3.25.0 | MIT OR Apache-2.0 | No | https://github.com/jonasbb/serde_with/ |
| serialize-to-javascript | 0.1.2 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/chippers/serialize-to-javascript |
| serialize-to-javascript-impl | 0.1.2 | MIT OR Apache-2.0 | No | https://github.com/chippers/serialize-to-javascript |
| servo_arc | 0.5.0 | MIT OR Apache-2.0 | No | https://github.com/servo/stylo |
| sha2 | 0.11.2 | MIT OR Apache-2.0 | No | https://github.com/RustCrypto/hashes |
| shlex | 2.0.1 | MIT OR Apache-2.0 | No | https://github.com/comex/rust-shlex |
| signal-hook-registry | 1.4.8 | MIT OR Apache-2.0 | Linux | https://github.com/vorner/signal-hook |
| simd-adler32 | 0.3.10 | MIT | Linux, macOS, Windows | https://github.com/mcountryman/simd-adler32 |
| simd_cesu8 | 1.2.0 | Apache-2.0 OR MIT | No | https://github.com/seancroach/simd_cesu8 |
| simdutf8 | 0.1.5 | MIT OR Apache-2.0 | No | https://github.com/rusticstuff/simdutf8 |
| siphasher | 1.0.4 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/jedisct1/rust-siphash |
| slab | 0.4.12 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/slab |
| smallvec | 1.16.6 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/smallvec/smallvec |
| socket2 | 0.6.5 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rust-lang/socket2 |
| softbuffer | 0.4.8 | MIT OR Apache-2.0 | Windows | https://github.com/rust-windowing/softbuffer |
| soup3 | 0.9.0 | MIT | Linux | https://gitlab.gnome.org/World/Rust/soup3-rs |
| soup3-sys | 0.9.0 | MIT | Linux | https://gitlab.gnome.org/World/Rust/soup3-rs |
| sqlite-wasm-rs | 0.6.3 | MIT | No | https://github.com/Spxg/sqlite-wasm-rs |
| stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/storyyeller/stable_deref_trait |
| static_vcruntime | 3.0.0 | MIT OR Apache-2.0 OR Zlib | No | https://github.com/ChrisDenton/static_vcruntime |
| string_cache | 0.11.0 | MIT OR Apache-2.0 | No | https://github.com/servo/string-cache |
| string_cache_codegen | 0.11.2 | MIT OR Apache-2.0 | No | https://github.com/servo/string-cache |
| strsim | 0.11.1 | MIT | No | https://github.com/rapidfuzz/strsim-rs |
| subtle | 2.6.1 | BSD-3-Clause | Linux, macOS, Windows | https://github.com/dalek-cryptography/subtle |
| swift-rs | 1.0.9 | MIT OR Apache-2.0 | No | https://github.com/Brendonovich/swift-rs |
| syn | 2.0.119 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/syn |
| syn | 3.0.10 | MIT OR Apache-2.0 | Linux | https://github.com/dtolnay/syn |
| sync_wrapper | 1.0.2 | Apache-2.0 | Linux, macOS, Windows | https://github.com/Actyx/sync_wrapper |
| synstructure | 0.14.0 | MIT | No | https://github.com/mystor/synstructure |
| system-configuration | 0.7.0 | MIT OR Apache-2.0 | macOS | https://github.com/mullvad/system-configuration-rs |
| system-configuration-sys | 0.6.0 | MIT OR Apache-2.0 | macOS | https://github.com/mullvad/system-configuration-rs |
| system-deps | 7.0.8 | MIT OR Apache-2.0 | No | https://github.com/gdesmott/system-deps |
| system-deps | 9.0.1 | MIT OR Apache-2.0 | No | https://github.com/gdesmott/system-deps |
| tao | 0.38.0 | Apache-2.0 | Linux, macOS, Windows | https://github.com/tauri-apps/tao |
| tao-macros | 0.1.4 | MIT OR Apache-2.0 | No | https://github.com/tauri-apps/tao |
| tar | 0.4.46 | MIT OR Apache-2.0 | Linux, macOS | https://github.com/composefs/tar-rs |
| target-lexicon | 0.13.5 | Apache-2.0 WITH LLVM-exception | No | https://github.com/bytecodealliance/target-lexicon |
| tauri | 2.13.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/tauri |
| tauri-build | 2.8.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri |
| tauri-codegen | 2.8.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri |
| tauri-macros | 2.8.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri |
| tauri-plugin | 2.8.0 | Apache-2.0 OR MIT | No | https://github.com/tauri-apps/tauri |
| tauri-plugin-dialog | 2.8.4 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-fs | 2.7.1 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-log | 2.10.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-opener | 2.7.3 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-process | 2.4.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-updater | 2.14.1 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/plugins-workspace |
| tauri-runtime | 2.13.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/tauri |
| tauri-runtime-wry | 2.13.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/tauri |
| tauri-utils | 2.11.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/tauri |
| tauri-winres | 0.3.7 | MIT | No | https://github.com/tauri-apps/winres |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/Stebalien/tempfile |
| tendril | 0.5.1 | MIT OR Apache-2.0 | No | https://github.com/servo/html5ever |
| thiserror | 1.0.69 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/thiserror |
| thiserror | 2.0.21 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/thiserror |
| thiserror-impl | 1.0.69 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/thiserror |
| thiserror-impl | 2.0.21 | MIT OR Apache-2.0 | No | https://github.com/dtolnay/thiserror |
| time | 0.3.55 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/time-rs/time |
| time-core | 0.1.9 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/time-rs/time |
| time-macros | 0.2.32 | MIT OR Apache-2.0 | No | https://github.com/time-rs/time |
| tinystr | 0.8.5 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| tinyvec | 1.13.3 | Zlib OR Apache-2.0 OR MIT | No | https://github.com/Lokathor/tinyvec |
| tokio | 1.54.1 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/tokio |
| tokio-rustls | 0.26.6 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/rustls/tokio-rustls |
| tokio-util | 0.7.20 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/tokio |
| toml | 1.2.3+spec-1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/toml-rs/toml |
| toml_datetime | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/toml-rs/toml |
| toml_edit | 0.25.21+spec-1.1.0 | MIT OR Apache-2.0 | No | https://github.com/toml-rs/toml |
| toml_parser | 1.1.7+spec-1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/toml-rs/toml |
| toml_writer | 1.2.0+spec-1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/toml-rs/toml |
| tower | 0.5.3 | MIT | Linux, macOS, Windows | https://github.com/tower-rs/tower |
| tower-http | 0.6.11 | MIT | Linux, macOS, Windows | https://github.com/tower-rs/tower-http |
| tower-layer | 0.3.3 | MIT | Linux, macOS, Windows | https://github.com/tower-rs/tower |
| tower-service | 0.3.3 | MIT | Linux, macOS, Windows | https://github.com/tower-rs/tower |
| tracing | 0.1.44 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/tracing |
| tracing-attributes | 0.1.31 | MIT | No | https://github.com/tokio-rs/tracing |
| tracing-core | 0.1.36 | MIT | Linux, macOS, Windows | https://github.com/tokio-rs/tracing |
| tray-icon | 0.27.0 | MIT OR Apache-2.0 | No | https://github.com/tauri-apps/tray-icon |
| try-lock | 0.2.5 | MIT | Linux, macOS, Windows | https://github.com/seanmonstar/try-lock |
| typed-path | 0.13.0 | MIT OR Apache-2.0 | Windows | https://github.com/chipsenkbeil/typed-path |
| typeid | 1.0.3 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/dtolnay/typeid |
| typenum | 1.20.1 | MIT OR Apache-2.0 | No | https://github.com/paholg/typenum |
| uds_windows | 1.2.1 | MIT | No | https://github.com/haraldh/rust_uds_windows |
| unicase | 2.10.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/seanmonstar/unicase |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | Linux | https://github.com/dtolnay/unicode-ident |
| unicode-segmentation | 1.13.3 | MIT OR Apache-2.0 | Windows | https://github.com/unicode-rs/unicode-segmentation |
| untrusted | 0.9.0 | ISC | Linux, macOS, Windows | https://github.com/briansmith/untrusted |
| url | 2.5.9 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/servo/rust-url |
| urlpattern | 0.6.0 | MIT | Linux, macOS, Windows | https://github.com/denoland/rust-urlpattern |
| utf8_iter | 1.1.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/hsivonen/utf8_iter |
| utf_types | 1.0.0 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/hsivonen/utf_types |
| uuid | 1.29.3 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/uuid-rs/uuid |
| vcpkg | 0.2.15 | MIT/Apache-2.0 | No | https://github.com/mcgoo/vcpkg-rs |
| version-compare | 0.2.1 | MIT | No | https://gitlab.com/timvisee/version-compare |
| version_check | 0.9.5 | MIT/Apache-2.0 | No | https://github.com/SergioBenitez/version_check |
| vswhom | 0.1.0 | MIT | No | https://github.com/nabijaczleweli/vswhom.rs |
| vswhom-sys | 0.1.3 | MIT | No | https://github.com/nabijaczleweli/vswhom-sys.rs |
| walkdir | 2.5.1 | Unlicense/MIT | Linux, macOS, Windows | https://github.com/BurntSushi/walkdir |
| want | 0.3.2 | MIT | Linux, macOS, Windows | https://github.com/seanmonstar/want |
| wasi | 0.11.1+wasi-snapshot-preview1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | No | https://github.com/bytecodealliance/wasi |
| wasip2 | 1.0.4+wasi-0.2.12 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | No | https://github.com/bytecodealliance/wasi-rs |
| wasm-bindgen | 0.2.130 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen |
| wasm-bindgen-futures | 0.4.80 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/futures |
| wasm-bindgen-macro | 0.2.130 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/macro |
| wasm-bindgen-macro-support | 0.2.130 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/main/crates/macro-support |
| wasm-bindgen-shared | 0.2.130 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/shared |
| wasm-streams | 0.5.0 | MIT OR Apache-2.0 | No | https://github.com/MattiasBuelens/wasm-streams/ |
| wayland-backend | 0.3.17 | MIT | Linux | https://github.com/smithay/wayland-rs |
| wayland-client | 0.31.15 | MIT | Linux | https://github.com/smithay/wayland-rs |
| wayland-protocols | 0.32.13 | MIT | Linux | https://github.com/smithay/wayland-rs |
| wayland-scanner | 0.31.11 | MIT | No | https://github.com/smithay/wayland-rs |
| wayland-sys | 0.31.11 | MIT | Linux | https://github.com/smithay/wayland-rs |
| web-sys | 0.3.107 | MIT OR Apache-2.0 | No | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/web-sys |
| web-time | 1.1.0 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/daxpedda/web-time |
| web_atoms | 0.3.0 | MIT OR Apache-2.0 | No | https://github.com/servo/html5ever |
| webkit2gtk | 3.0.0 | MIT | Linux | https://github.com/tauri-apps/webkit2gtk-rs |
| webkit2gtk-sys | 3.0.0 | MIT | Linux | https://github.com/tauri-apps/webkit2gtk-rs |
| webpki-root-certs | 1.0.12 | CDLA-Permissive-2.0 | No | https://github.com/rustls/webpki-roots |
| webview2-com | 0.39.1 | MIT | Windows | https://github.com/wravery/webview2-rs |
| webview2-com-macros | 0.8.1 | MIT | No | https://github.com/wravery/webview2-rs |
| webview2-com-sys | 0.39.1 | MIT | Windows | https://github.com/wravery/webview2-rs |
| weezl | 0.1.12 | MIT OR Apache-2.0 | Linux, macOS, Windows | https://github.com/image-rs/weezl |
| winapi | 0.3.9 | MIT/Apache-2.0 | No | https://github.com/retep998/winapi-rs |
| winapi-i686-pc-windows-gnu | 0.4.0 | MIT/Apache-2.0 | No | https://github.com/retep998/winapi-rs |
| winapi-util | 0.1.11 | Unlicense OR MIT | Windows | https://github.com/BurntSushi/winapi-util |
| winapi-x86_64-pc-windows-gnu | 0.4.0 | MIT/Apache-2.0 | No | https://github.com/retep998/winapi-rs |
| window-vibrancy | 0.8.1 | Apache-2.0 OR MIT | macOS, Windows | https://github.com/tauri-apps/tauri-plugin-vibrancy |
| windows | 0.62.2 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-core | 0.62.2 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-future | 0.3.2 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-link | 0.2.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-numerics | 0.3.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-registry | 0.6.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-result | 0.4.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-strings | 0.5.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-sys | 0.45.0 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-sys | 0.52.0 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-targets | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-targets | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows-threading | 0.2.1 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows-version | 0.1.7 | MIT OR Apache-2.0 | Windows | https://github.com/microsoft/windows-rs |
| windows_aarch64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_aarch64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_aarch64_msvc | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_aarch64_msvc | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_i686_gnu | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_i686_gnu | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_i686_gnullvm | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_i686_msvc | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_i686_msvc | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnu | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnu | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_msvc | 0.42.2 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 | No | https://github.com/microsoft/windows-rs |
| winnow | 1.0.5 | MIT | Linux, macOS, Windows | https://github.com/winnow-rs/winnow |
| winreg | 0.56.0 | MIT | No | https://github.com/gentoo90/winreg-rs |
| wit-bindgen | 0.57.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | No | https://github.com/bytecodealliance/wit-bindgen |
| writeable | 0.6.4 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| wry | 0.58.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/tauri-apps/wry |
| x11 | 2.21.0 | MIT | Linux | https://github.com/AltF02/x11-rs.git |
| x11-dl | 2.21.0 | MIT | Linux | https://github.com/AltF02/x11-rs.git |
| xattr | 1.7.0 | MIT OR Apache-2.0 | Linux, macOS | https://github.com/Stebalien/xattr |
| yoke | 0.8.4 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| yoke-derive | 0.8.4 | Unicode-3.0 | No | https://github.com/unicode-org/icu4x |
| zbus | 5.19.0 | MIT | Linux | https://github.com/z-galaxy/zbus/ |
| zbus_macros | 5.19.0 | MIT | No | https://github.com/z-galaxy/zbus/ |
| zbus_names | 4.3.5 | MIT | Linux | https://github.com/z-galaxy/zbus/ |
| zcheapstr | 1.4.0 | MIT | Linux | https://github.com/z-galaxy/zcheapstr/ |
| zerofrom | 0.1.8 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| zerofrom-derive | 0.1.8 | Unicode-3.0 | No | https://github.com/unicode-org/icu4x |
| zeroize | 1.9.2 | Apache-2.0 OR MIT | Linux, macOS, Windows | https://github.com/RustCrypto/utils |
| zeroize_derive | 1.5.0 | Apache-2.0 OR MIT | No | https://github.com/RustCrypto/utils |
| zerotrie | 0.2.5 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| zerovec | 0.11.9 | Unicode-3.0 | Linux, macOS, Windows | https://github.com/unicode-org/icu4x |
| zerovec-derive | 0.11.7 | Unicode-3.0 | No | https://github.com/unicode-org/icu4x |
| zip | 9.9.0 | MIT | Windows | https://github.com/zip-rs/zip2 |
| zlib-rs | 0.6.9 | Zlib | No | https://github.com/trifectatechfoundation/zlib-rs |
| zmij | 1.0.23 | MIT | Linux, macOS, Windows | https://github.com/dtolnay/zmij |
| zune-core | 0.5.3 | MIT OR Apache-2.0 OR Zlib | Linux, macOS, Windows | https://github.com/etemesi254/zune-image |
| zune-jpeg | 0.5.15 | MIT OR Apache-2.0 OR Zlib | Linux, macOS, Windows | https://github.com/etemesi254/zune-image/tree/dev/crates/zune-jpeg |
| zvariant | 5.15.1 | MIT | Linux | https://github.com/z-galaxy/zbus/ |
| zvariant_derive | 5.15.1 | MIT | No | https://github.com/z-galaxy/zbus/ |
| zvariant_utils | 4.2.0 | MIT | Linux | https://github.com/z-galaxy/zbus/ |
