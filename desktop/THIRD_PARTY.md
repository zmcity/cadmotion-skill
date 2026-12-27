# Third-party notices

CadMotion source is distributed under the accompanying MITNC-1.1 license. Third-party components retain their respective licenses.

- Electron and Chromium notices are in `LICENSE` and `LICENSES.chromium.html` in the executable directory. Source and matching releases are available at [electron/electron](https://github.com/electron/electron/releases/tag/v45.8.2).
- The portable CPython distribution comes from [python-build-standalone](https://github.com/astral-sh/python-build-standalone). See `resources/python/LICENSE.txt` and the bundled Tcl/Tk licenses.
- CAD and numerical libraries are installed unmodified as Python wheels. Exact versions appear in `desktop/runtime-windows.txt` in the source repository. Each package retains its metadata and licenses under `resources/python/Lib/site-packages`. Their upstream distributions are available through the corresponding [PyPI projects](https://pypi.org/). The CAD kernel ships as a separate dynamically loaded library through [nanocct](https://pypi.org/project/nanocct/). The application does not restrict replacement of those libraries under their own licenses.
- The web viewer includes Three.js and three-mesh-bvh under MIT terms in `resources/app/scripts/ui/THREE-LICENSE.txt` and `BVH-LICENSE.txt`.
