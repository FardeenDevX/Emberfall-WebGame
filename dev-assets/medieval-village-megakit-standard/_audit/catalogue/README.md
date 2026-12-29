# Local GLTF catalogue

Serve the **project root** (not this directory) so the catalogue can access the project `node_modules` and the asset pack.

From the Emberfall project root run:

```powershell
python -m http.server 8000
```

Then open the `index.html` URL under `/dev-assets/medieval-village-megakit-standard/_audit/catalogue/`.

Use mouse drag to orbit, wheel to zoom, and right-drag to pan. The catalogue keeps one active preview: previous models are removed and disposed, and stale asynchronous loads are discarded when you navigate quickly. If local Three.js is not installed, the page uses a pinned CDN fallback and requires internet access.
