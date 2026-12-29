#!/usr/bin/env python3
"""Audit Quaternius Medieval Village MegaKit GLTF assets for Emberfall.

Read-only with respect to game source/runtime assets. Writes reports under the
asset pack's _audit directory and a standalone Three.js catalogue.
Requires Python 3.9+. Uses only the Python standard library.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import re
import sys
import urllib.parse
from collections import Counter
from pathlib import Path, PurePosixPath
from typing import Any

IMAGE_EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.tga', '.bmp'}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def fmt_num(v: Any) -> str:
    if v is None:
        return 'unknown'
    try:
        return f'{float(v):.3f}'.rstrip('0').rstrip('.')
    except (TypeError, ValueError):
        return str(v)


def classify(name: str) -> str:
    n = name.lower()
    rules = [
        ('Doors and doorframes', ('doorframe', 'door_')),
        ('Windows and shutters', ('window', 'shutter')),
        ('Roofs', ('roof',)),
        ('Walls', ('wall_', 'wall')),
        ('Corners', ('corner_', 'corner')),
        ('Floors', ('floor_', 'floor')),
        ('Balconies', ('balcony',)),
        ('Stairs', ('stair',)),
        ('Chimneys', ('chimney',)),
        ('Fences', ('fence', 'metal_fence')),
        ('Structural supports', ('support', 'overhang', 'holecover')),
        ('Decorative architectural props', ('prop_', 'vine')),
    ]
    for label, needles in rules:
        if any(x in n for x in needles):
            return label
    return 'Other components'


def ident(s: str) -> str:
    return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()


def mat_mul(a, b):
    # 4x4 matrices represented row-major internally; glTF matrix input is column-major.
    out = [[0.0] * 4 for _ in range(4)]
    for r in range(4):
        for c in range(4):
            out[r][c] = sum(a[r][k] * b[k][c] for k in range(4))
    return out


def local_matrix(node):
    if 'matrix' in node:
        flat = node['matrix']
        return [[float(flat[c * 4 + r]) for c in range(4)] for r in range(4)]
    t = node.get('translation', [0, 0, 0])
    s = node.get('scale', [1, 1, 1])
    q = node.get('rotation', [0, 0, 0, 1])
    x, y, z, w = [float(v) for v in q]
    # Quaternion to 3x3 rotation.
    rot = [
        [1 - 2*y*y - 2*z*z, 2*x*y - 2*z*w, 2*x*z + 2*y*w],
        [2*x*y + 2*z*w, 1 - 2*x*x - 2*z*z, 2*y*z - 2*x*w],
        [2*x*z - 2*y*w, 2*y*z + 2*x*w, 1 - 2*x*x - 2*y*y],
    ]
    m = [[0.0] * 4 for _ in range(4)]
    for r in range(3):
        for c in range(3):
            m[r][c] = rot[r][c] * float(s[c])
    m[0][3], m[1][3], m[2][3] = map(float, t)
    m[3][3] = 1.0
    return m


def transform_point(m, p):
    x, y, z = p
    v = [x, y, z, 1.0]
    out = [sum(m[r][c] * v[c] for c in range(4)) for r in range(4)]
    w = out[3] if abs(out[3]) > 1e-12 else 1.0
    return (out[0] / w, out[1] / w, out[2] / w)


def accessor_bounds(gltf, accessor_index):
    accessors = gltf.get('accessors', [])
    if accessor_index is None or accessor_index >= len(accessors):
        return None
    acc = accessors[accessor_index]
    mn, mx = acc.get('min'), acc.get('max')
    if mn is not None and mx is not None and len(mn) >= 3 and len(mx) >= 3:
        return ([float(x) for x in mn[:3]], [float(x) for x in mx[:3]])
    return None


def scene_bounds(gltf):
    meshes = gltf.get('meshes', [])
    nodes = gltf.get('nodes', [])
    scenes = gltf.get('scenes', [])
    if not nodes or not meshes:
        return None
    scene_index = gltf.get('scene', 0)
    if scenes and scene_index < len(scenes):
        roots = scenes[scene_index].get('nodes', [])
    else:
        children = {c for n in nodes for c in n.get('children', [])}
        roots = [i for i in range(len(nodes)) if i not in children]
    points = []
    visited_stack = set()

    def walk(ni, parent):
        if ni >= len(nodes) or ni in visited_stack:
            return
        node = nodes[ni]
        world = mat_mul(parent, local_matrix(node))
        mi = node.get('mesh')
        if mi is not None and mi < len(meshes):
            for prim in meshes[mi].get('primitives', []):
                pos = prim.get('attributes', {}).get('POSITION')
                b = accessor_bounds(gltf, pos)
                if b:
                    mn, mx = b
                    for x in (mn[0], mx[0]):
                        for y in (mn[1], mx[1]):
                            for z in (mn[2], mx[2]):
                                points.append(transform_point(world, (x, y, z)))
        visited_stack.add(ni)
        for child in node.get('children', []):
            walk(child, world)
        visited_stack.remove(ni)

    identity = [[1.0 if r == c else 0.0 for c in range(4)] for r in range(4)]
    for root in roots:
        walk(root, identity)
    if not points:
        return None
    return ([min(p[i] for p in points) for i in range(3)],
            [max(p[i] for p in points) for i in range(3)])


def uri_target(base_dir: Path, uri: str):
    if uri.startswith('data:'):
        return None, 'embedded data URI'
    parsed = urllib.parse.urlparse(uri)
    if parsed.scheme in ('http', 'https', 'blob'):
        return None, 'external URL (not checked locally)'
    decoded = urllib.parse.unquote(parsed.path)
    target = (base_dir / Path(decoded)).resolve()
    return target, None


def inspect_model(path: Path, pack_root: Path):
    rec = {
        'filename': path.name,
        'relative_path': path.relative_to(pack_root).as_posix(),
        'category': classify(path.stem),
        'status': 'OK', 'errors': [], 'warnings': [],
        'nodes': 0, 'meshes': 0, 'primitives': 0, 'materials': 0,
        'textures': 0, 'images': 0, 'animations': 0, 'skins': 0,
        'buffers': 0, 'external_dependencies': [], 'missing_dependencies': [],
        'alpha_modes': [], 'material_names': [], 'texture_names': [],
        'dimensions': None, 'bounds_min': None, 'bounds_max': None,
        'ground_min_y': None, 'instancing_candidate': 'Review geometry/material reuse before deciding',
    }
    try:
        data = json.loads(path.read_text(encoding='utf-8-sig'))
    except Exception as e:
        rec['status'] = 'INVALID JSON'
        rec['errors'].append(f'JSON parse failed: {e}')
        return rec
    rec['nodes'] = len(data.get('nodes', []))
    rec['meshes'] = len(data.get('meshes', []))
    rec['primitives'] = sum(len(m.get('primitives', [])) for m in data.get('meshes', []))
    rec['materials'] = len(data.get('materials', []))
    rec['images'] = len(data.get('images', []))
    rec['textures'] = len(data.get('textures', []))
    rec['animations'] = len(data.get('animations', []))
    rec['skins'] = len(data.get('skins', []))
    rec['buffers'] = len(data.get('buffers', []))
    rec['alpha_modes'] = sorted(set(m.get('alphaMode', 'OPAQUE') for m in data.get('materials', [])))
    rec['material_names'] = [m.get('name') or f'Material_{i}' for i, m in enumerate(data.get('materials', []))]
    rec['texture_names'] = [im.get('name') or im.get('uri') or f'Image_{i}' for i, im in enumerate(data.get('images', []))]

    # Validate external buffers and images relative to the GLTF file.
    dependencies = []
    for kind in ('buffers', 'images'):
        for item in data.get(kind, []):
            uri = item.get('uri')
            if not uri:
                if kind == 'images' and 'bufferView' in item:
                    continue
                if kind == 'buffers' and item.get('byteLength', 0) == 0:
                    continue
                rec['warnings'].append(f'{kind[:-1]} entry has no URI; may be embedded or use bufferView')
                continue
            target, note = uri_target(path.parent, uri)
            if note:
                dependencies.append(f'{kind[:-1]}: {uri} ({note})')
            elif target and target.is_file():
                dependencies.append(f'{kind[:-1]}: {target.relative_to(pack_root).as_posix() if target.is_relative_to(pack_root) else target}')
            elif target:
                rec['missing_dependencies'].append(f'{kind[:-1]} URI missing: {uri}')
    rec['external_dependencies'] = dependencies

    # Validate declared buffer lengths when the buffer is an external file.
    for buf in data.get('buffers', []):
        uri = buf.get('uri')
        if uri and not uri.startswith('data:'):
            target, note = uri_target(path.parent, uri)
            if target and target.is_file():
                actual = target.stat().st_size
                declared = int(buf.get('byteLength', 0))
                if actual < declared:
                    rec['errors'].append(f'Buffer too short: {uri} is {actual} bytes, declared {declared}')
                elif actual > declared:
                    rec['warnings'].append(f'Buffer has {actual-declared} trailing byte(s) beyond declared byteLength')

    b = scene_bounds(data)
    if b:
        mn, mx = b
        dims = [mx[i] - mn[i] for i in range(3)]
        rec['bounds_min'] = [round(v, 5) for v in mn]
        rec['bounds_max'] = [round(v, 5) for v in mx]
        rec['dimensions'] = [round(v, 5) for v in dims]
        rec['ground_min_y'] = round(mn[1], 5)
        if any(not math.isfinite(v) for v in dims):
            rec['warnings'].append('Non-finite dimension detected')
        if any(v <= 1e-6 for v in dims):
            rec['warnings'].append('One or more dimensions are near zero; inspect pivot/geometry')
    else:
        rec['warnings'].append('Scene bounds unavailable from POSITION accessor min/max; inspect model manually')

    if rec['missing_dependencies'] or rec['errors']:
        rec['status'] = 'MISSING DEPENDENCY' if rec['missing_dependencies'] else 'WARNINGS/ERRORS'
    elif rec['warnings']:
        rec['status'] = 'WARNINGS'
    # Safe heuristic only; repeated use does not automatically mean GPU instancing is beneficial.
    if rec['meshes'] == 1 and rec['primitives'] == 1 and rec['materials'] <= 1 and rec['animations'] == 0 and rec['skins'] == 0:
        rec['instancing_candidate'] = 'Good candidate for repeated placement; verify shared material/geometry and scale'
    elif rec['animations'] or rec['skins']:
        rec['instancing_candidate'] = 'Not a simple static-instancing candidate (animation/skin present)'
    return rec


def markdown_table(rows, headers):
    out = ['| ' + ' | '.join(headers) + ' |', '| ' + ' | '.join(['---'] * len(headers)) + ' |']
    for row in rows:
        out.append('| ' + ' | '.join(str(x).replace('|', '\\|').replace('\n', ' ') for x in row) + ' |')
    return '\n'.join(out)


def choose(records, pattern, exclude=()):
    candidates = [r for r in records if re.search(pattern, r['filename'], re.I) and not any(x.lower() in r['filename'].lower() for x in exclude)]
    candidates.sort(key=lambda r: (len(r['filename']), r['filename'].lower()))
    return candidates[0] if candidates else None


def build_blueprint(records, name, purpose, floor_pat, wall_pat, corner_pat, roof_pat, door_pat, frame_pat, window_pat):
    specs = [
        ('Floor', choose(records, floor_pat)), ('Straight wall', choose(records, wall_pat)),
        ('Exterior corner', choose(records, corner_pat)), ('Roof', choose(records, roof_pat)),
        ('Door', choose(records, door_pat)), ('Doorframe', choose(records, frame_pat)),
        ('Window', choose(records, window_pat)),
    ]
    lines = [f'### {name}', f'**Purpose:** {purpose}', '',
             'Candidate components selected by filename/category matching (not yet confirmed as physically compatible):',
             '', markdown_table([(role, r['filename'] if r else 'No matching file found', ('`' + ' × '.join(fmt_num(v) for v in r['dimensions']) + '`') if r and r.get('dimensions') else 'Not measured') for role, r in specs], ['Role', 'Candidate filename', 'Measured X × Y × Z']), '',
             '**Assembly guidance:** establish a consistent module grid from measured dimensions; place straight walls between corner modules; align door/window openings to wall variants; select roof pieces only after checking eaves, ridge, and pitch in the visual catalogue. Do not assume modules snap together at their origins.',
             '', '**Collision guidance:** use simple static box or capsule proxies for intact buildings; avoid one collider per decorative piece. For any building that becomes destructible, preserve per-part identity, mass, material, detach points, and debris lifecycle in a separate validated migration design.',
             '', '**Validation status:** preliminary filename-based candidate set; dimensions are measured from GLTF accessor bounds when available. Confirm orientation, seams, scale, and material appearance in the catalogue before implementation.', '']
    return '\n'.join(lines)


def generate_catalogue(pack_root: Path, project_root: Path, records):
    cat_dir = pack_root / '_audit' / 'catalogue'
    cat_dir.mkdir(parents=True, exist_ok=True)
    three_local = (project_root / 'node_modules' / 'three' / 'build' / 'three.module.js').exists()
    importmap = ('{"imports":{"three":"/node_modules/three/build/three.module.js",'
                 '"three/addons/":"/node_modules/three/examples/jsm/"}}') if three_local else (
                 '{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",'
                 '"three/addons/":"https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/"}}')
    models = []
    for r in records:
        file_abs = (pack_root / r['relative_path']).resolve()
        url = '/' + file_abs.relative_to(project_root).as_posix()
        models.append({'name': r['filename'], 'category': r['category'], 'url': url,
                       'status': r['status'], 'dimensions': r['dimensions']})
    models_json = json.dumps(models, ensure_ascii=False).replace('</', '<\\/')
    html = r'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Emberfall — Medieval MegaKit Catalogue</title>
<style>
:root{color-scheme:dark;font-family:Inter,Segoe UI,Arial,sans-serif;background:#11151b;color:#e8edf2}*{box-sizing:border-box}body{margin:0;min-height:100vh}header{padding:18px 22px;border-bottom:1px solid #303943;background:#171e27}h1{font-size:20px;margin:0 0 6px}p{margin:0;color:#aeb9c5;font-size:13px}.layout{display:grid;grid-template-columns:minmax(260px,340px) 1fr;min-height:calc(100vh - 68px)}aside{padding:16px;border-right:1px solid #303943;overflow:auto;max-height:calc(100vh - 68px)}input,select,button{background:#202a35;color:#eef3f7;border:1px solid #3c4a59;border-radius:7px;padding:9px;font:inherit}input,select{width:100%;margin-bottom:9px}button{cursor:pointer}button:hover{background:#304153}.list{display:flex;flex-direction:column;gap:5px}.item{text-align:left;font-size:12px;white-space:normal;overflow-wrap:anywhere}.item.active{border-color:#8daecb;background:#304153}.viewer{display:flex;flex-direction:column;min-width:0}.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid #303943}.toolbar span{color:#aeb9c5;font-size:12px}.canvas-wrap{position:relative;flex:1;min-height:420px;background:radial-gradient(ellipse at center,#283544,#11151b 75%)}canvas{display:block;width:100%;height:100%;min-height:420px}.info{padding:14px 18px;border-top:1px solid #303943;min-height:108px}.info h2{font-size:16px;margin:0 0 6px;overflow-wrap:anywhere}.meta{font-size:12px;color:#b9c5d0;line-height:1.6}.status{color:#d9bd83}.hint{position:absolute;left:14px;top:12px;color:#bac6d1;font-size:12px;pointer-events:none}.error{color:#ff9d9d}@media(max-width:760px){.layout{grid-template-columns:1fr}.layout aside{max-height:260px;border-right:0;border-bottom:1px solid #303943}.canvas-wrap,canvas{min-height:360px}}
</style></head><body>
<header><h1>Medieval Village MegaKit — Model Catalogue</h1><p>Local asset inspection • one active WebGL preview • filenames and measured metadata</p></header>
<div class="layout"><aside><input id="search" placeholder="Search filenames…"><select id="category"><option value="">All categories</option></select><div id="list" class="list"></div></aside>
<main class="viewer"><div class="toolbar"><button id="prev">← Previous</button><button id="next">Next →</button><button id="reset">Reset view</button><span id="counter"></span><span>Drag to orbit · wheel to zoom · right-drag to pan</span></div><div class="canvas-wrap"><div class="hint">Model preview</div><canvas id="view"></canvas></div><section class="info"><h2 id="modelName">Select a model</h2><div id="meta" class="meta">Choose a model from the left-hand catalogue.</div><div id="message" class="meta status"></div></section></main></div>
<script type="importmap">IMPORTMAP_HERE</script>
<script type="module">
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const models = MODELS_HERE;
const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({canvas:$('view'),antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75)); renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.0;
const scene=new THREE.Scene(); scene.background=new THREE.Color(0x151d27);
const camera=new THREE.PerspectiveCamera(45,1,0.01,500);
const controls=new OrbitControls(camera,renderer.domElement); controls.enableDamping=true; controls.dampingFactor=.07;
scene.add(new THREE.HemisphereLight(0xdceaff,0x524536,2.0));
const key=new THREE.DirectionalLight(0xffe0b4,3.0); key.position.set(5,9,6); scene.add(key);
const fill=new THREE.DirectionalLight(0x91b8ee,1.2); fill.position.set(-6,4,-5); scene.add(fill);
const grid=new THREE.GridHelper(20,40,0x657789,0x354352); scene.add(grid);
let current=null, selected=0, activeModels=models.slice();
let loadSequence=0;
const loader=new GLTFLoader();
function resize(){const w=$('view').clientWidth,h=$('view').clientHeight; if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe($('view')); resize();
function disposeObject(root){
  const geometries=new Set(), materials=new Set(), textures=new Set();
  root.traverse(o=>{
    if(o.geometry)geometries.add(o.geometry);
    if(o.material){
      const mats=Array.isArray(o.material)?o.material:[o.material];
      for(const m of mats){
        if(!m)continue;
        materials.add(m);
        for(const key of Object.keys(m)){
          const value=m[key];
          if(value && value.isTexture)textures.add(value);
        }
      }
    }
  });
  for(const texture of textures)texture.dispose();
  for(const material of materials)material.dispose();
  for(const geometry of geometries)geometry.dispose();
}
function clearCurrent(){
  if(!current)return;
  scene.remove(current);
  disposeObject(current);
  current=null;
}
function updateListSelection(){
  const buttons=$('list').children;
  for(let i=0;i<buttons.length;i++){
    buttons[i].classList.toggle('active',i===selected);
    if(i===selected)buttons[i].setAttribute('aria-current','true');
    else buttons[i].removeAttribute('aria-current');
  }
}
function frameObject(root){
  const box=new THREE.Box3().setFromObject(root);
  if(box.isEmpty())throw new Error('No visible geometry in loaded model');
  const size=box.getSize(new THREE.Vector3());
  const center=box.getCenter(new THREE.Vector3());
  root.position.x-=center.x;
  root.position.z-=center.z;
  root.position.y-=box.min.y;
  const maxDim=Math.max(size.x,size.y,size.z,0.1);
  const radius=maxDim*1.8;
  // Clear OrbitControls damping/pan state so one model's orbit does not leak into the next.
  controls.reset();
  camera.position.set(radius*1.15,Math.max(size.y*1.25,maxDim*.65),radius*1.15);
  camera.near=Math.max(maxDim/1000,.001);
  camera.far=Math.max(maxDim*100,100);
  camera.updateProjectionMatrix();
  controls.target.set(0,Math.max(size.y*.45,.05),0);
  controls.update();
  grid.position.y=0;
  grid.scale.setScalar(Math.max(1,maxDim/10));
}
function render(){requestAnimationFrame(render);controls.update();renderer.render(scene,camera);}render();
function setMessage(t,isError=false){$('message').textContent=t;$('message').className=isError?'meta error':'meta status';}
async function show(index){
  if(!activeModels.length)return;
  selected=(index+activeModels.length)%activeModels.length;
  const requestId=++loadSequence;
  const m=activeModels[selected];
  $('counter').textContent=`${selected+1} / ${activeModels.length}`;
  $('modelName').textContent=m.name;
  $('meta').textContent=`Category: ${m.category} · Dimensions (X × Y × Z): ${m.dimensions?m.dimensions.map(v=>Number(v).toFixed(3)).join(' × ')+' m (GLTF units)':'not available'} · Audit status: ${m.status}`;
  setMessage('Loading model…');
  updateListSelection();
  clearCurrent();
  try{
    const gltf=await loader.loadAsync(m.url);
    const root=gltf.scene;
    // A later selection may finish loading first. Never attach stale results to the scene.
    if(requestId!==loadSequence){disposeObject(root);return;}
    try{
      frameObject(root);
      scene.add(root);
      current=root;
      setMessage('Loaded. Check seams, orientation, scale, pivot and materials visually.');
    }catch(error){
      disposeObject(root);
      throw error;
    }
  }catch(error){
    if(requestId===loadSequence)setMessage(`Could not load this model: ${error.message||error}`,true);
  }
}
function rebuildList(){
  const q=$('search').value.toLowerCase();
  const cat=$('category').value;
  activeModels=models.filter(m=>(!cat||m.category===cat)&&(!q||m.name.toLowerCase().includes(q)));
  const list=$('list');
  list.replaceChildren();
  activeModels.forEach((m,i)=>{
    const button=document.createElement('button');
    button.className='item';
    button.textContent=`${m.name}  ·  ${m.category}`;
    button.onclick=()=>show(i);
    list.appendChild(button);
  });
  if(activeModels.length){
    selected=Math.min(selected,activeModels.length-1);
    show(selected);
  }else{
    // Invalidate any in-flight load and remove the previous preview when filters return no matches.
    loadSequence++;
    clearCurrent();
    $('counter').textContent='0 models';
    $('modelName').textContent='No matches';
    $('meta').textContent='Try another search or category.';
    setMessage('');
  }
  $('prev').disabled=activeModels.length<2;
  $('next').disabled=activeModels.length<2;
}
const cats=[...new Set(models.map(m=>m.category))].sort();
for(const c of cats){const option=document.createElement('option');option.value=c;option.textContent=c;$('category').appendChild(option);}
$('search').addEventListener('input',()=>{selected=0;rebuildList();});
$('category').addEventListener('change',()=>{selected=0;rebuildList();});
$('prev').onclick=()=>{if(activeModels.length>1)show(selected-1);};
$('next').onclick=()=>{if(activeModels.length>1)show(selected+1);};
$('reset').onclick=()=>{if(current)frameObject(current);};
rebuildList();
</script></body></html>'''
    html = html.replace('IMPORTMAP_HERE', importmap).replace('MODELS_HERE', models_json)
    (cat_dir / 'index.html').write_text(html, encoding='utf-8')
    (cat_dir / 'README.md').write_text(
        '# Local GLTF catalogue\n\n'
        'Serve the **project root** (not this directory) so the catalogue can access the project `node_modules` and the asset pack.\n\n'
        'From the Emberfall project root run:\n\n'
        '```powershell\npython -m http.server 8000\n```\n\n'
        'Then open the `index.html` URL under `/dev-assets/medieval-village-megakit-standard/_audit/catalogue/`.\n\n'
        'Use mouse drag to orbit, wheel to zoom, and right-drag to pan. The catalogue keeps one active preview: previous models are removed and disposed, and stale asynchronous loads are discarded when you navigate quickly. If local Three.js is not installed, the page uses a pinned CDN fallback and requires internet access.\n', encoding='utf-8')
    return cat_dir / 'index.html', three_local


def main():
    ap = argparse.ArgumentParser(description='Audit the Medieval Village MegaKit for Emberfall')
    ap.add_argument('--project-root', default='.', help='Emberfall project root (default: current directory)')
    ap.add_argument('--pack', default='dev-assets/medieval-village-megakit-standard', help='Pack path relative to project root')
    args = ap.parse_args()
    project = Path(args.project_root).resolve()
    pack = (project / args.pack).resolve()
    gltf_dir = pack / 'glTF'
    if not project.is_dir():
        print(f'ERROR: project root not found: {project}', file=sys.stderr); return 2
    if not gltf_dir.is_dir():
        print(f'ERROR: GLTF directory not found: {gltf_dir}', file=sys.stderr); return 2
    gltf_files = sorted(gltf_dir.rglob('*.gltf'))
    if not gltf_files:
        print(f'ERROR: no .gltf files found under {gltf_dir}', file=sys.stderr); return 2

    audit_dir = pack / '_audit'
    audit_dir.mkdir(parents=True, exist_ok=True)
    print(f'Inspecting {len(gltf_files)} GLTF files under {gltf_dir} ...')
    records = []
    for i, path in enumerate(gltf_files, 1):
        records.append(inspect_model(path, pack))
        if i % 20 == 0 or i == len(gltf_files):
            print(f'  {i}/{len(gltf_files)} inspected')

    # Complete checksums for source model/mesh/texture files, excluding audit output.
    checksum_files = []
    for p in pack.rglob('*'):
        if not p.is_file() or '_audit' in p.relative_to(pack).parts:
            continue
        if p.suffix.lower() in {'.gltf', '.bin'} | IMAGE_EXTS:
            checksum_files.append(p)
    checksum_files.sort(key=lambda p: p.relative_to(pack).as_posix().lower())
    with (audit_dir / 'SHA256SUMS.txt').open('w', encoding='utf-8') as f:
        for p in checksum_files:
            f.write(f'{sha256(p)}  {p.relative_to(pack).as_posix()}\n')

    (audit_dir / 'gltf_audit.json').write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding='utf-8')
    status_counts = Counter(r['status'] for r in records)
    category_counts = Counter(r['category'] for r in records)
    inventory_rows = []
    for r in records:
        dims = ' × '.join(fmt_num(v) for v in r['dimensions']) if r['dimensions'] else 'Unavailable'
        inventory_rows.append((r['filename'], r['category'], r['status'], dims, r['nodes'], r['meshes'], r['primitives'], r['materials'], r['textures'], ', '.join(r['alpha_modes']) or '—', r['instancing_candidate']))
    inv = [
        '# Medieval MegaKit — Complete GLTF Inventory', '',
        f'Generated from `{pack.name}`. Models discovered: **{len(records)}**.', '',
        '## Validation summary', '',
        f'- Status counts: {", ".join(f"{k}: {v}" for k,v in sorted(status_counts.items()))}',
        f'- Models with missing external dependencies: **{sum(bool(r["missing_dependencies"]) for r in records)}**',
        f'- Models with parse/validation errors: **{sum(bool(r["errors"]) for r in records)}**',
        '- Dimensions are computed from POSITION accessor min/max values transformed through the active scene node hierarchy where those bounds are present. Models without accessor bounds are marked unavailable rather than guessed.',
        '- GLTF units are reported as authored; the common convention is metres, but the pack does not carry a universal unit declaration.', '',
        '## Category counts', '', markdown_table([(k,v) for k,v in sorted(category_counts.items())], ['Category','Models']), '',
        '## Per-model inventory', '', markdown_table(inventory_rows, ['Filename','Category','Status','X × Y × Z','Nodes','Meshes','Primitives','Materials','Textures','Alpha modes','Instancing assessment']), '',
        '## Dependency issues and warnings', ''
    ]
    issue_n = 0
    for r in records:
        if r['errors'] or r['warnings'] or r['missing_dependencies']:
            issue_n += 1
            inv.append(f'### `{r["filename"]}`')
            for x in r['errors']: inv.append(f'- **Error:** {x}')
            for x in r['missing_dependencies']: inv.append(f'- **Missing:** {x}')
            for x in r['warnings']: inv.append(f'- Warning: {x}')
            inv.append('')
    if issue_n == 0:
        inv.append('No parse errors, missing external dependencies, or warnings were detected by this static audit. Visual validation is still required.')
    inv.append('')
    (audit_dir / 'MEDIEVAL_MEGAKIT_INVENTORY.md').write_text('\n'.join(inv), encoding='utf-8')

    # Inspect the expected Emberfall integration points without editing them.
    source_paths = ['src/game/VillageWorld.ts','src/game/VillageLayout.ts','src/game/VillageAssets.ts','src/game/VillageBuildings.ts','src/game/AssetPaths.ts']
    source_report = []
    for rel in source_paths:
        p = project / rel
        if p.is_file():
            content = p.read_text(encoding='utf-8', errors='replace')
            terms = ['loadMedievalAssetBatch','createInstancedPropMeshes','trackObjectResources','disposeObjectResources','assetUrl','House_1','Blacksmith','House_2','House_3','Inn','House_4']
            found = [t for t in terms if t in content]
            source_report.append((rel, 'Present', ', '.join(found) if found else 'No known audit keywords found'))
        else:
            source_report.append((rel, 'Not found', 'Not inspected'))
    mapping = [
        '# Emberfall Asset Mapping — MegaKit Integration Audit', '',
        'This report is generated from local filenames and a read-only presence/keyword check of the current Emberfall source files. It does not edit runtime code.', '',
        '## Existing integration files', '', markdown_table(source_report, ['Source file','Status','Detected integration symbols']), '',
        '## Existing MegaKit inventory by category', '', markdown_table([(k,v) for k,v in sorted(category_counts.items())], ['New pack category','Model count']), '',
        '## Suggested opportunities', '',
        '- Use modular wall/corner/door/window/roof pieces to prototype new static buildings or architectural extensions first.',
        '- Reuse shared materials and geometry where the measured models permit it; the filename inventory alone cannot prove material compatibility.',
        '- Prefer a small number of reusable structural modules plus instanced decorative props over thousands of independent meshes.',
        '- Validate texture URI paths, alpha materials, world bounds, and pivots in the catalogue before converting assets into the runtime asset pipeline.',
        '- The six existing destructible buildings (House_1, Blacksmith, House_2, House_3, Inn, House_4) must remain on their current registries, health, staged destruction, detachment, collider, and Rapier debris paths until a separate migration is designed and tested.',
        '', '## Current runtime protection checklist', '',
        '- No runtime assets copied or overwritten by this audit.',
        '- No source files edited by this audit.',
        '- No building placements, health values, colliders, destruction stages, physics, wizard, spells, camera, or controls changed.',
        '- Static code keyword detection is not a substitute for reading and reviewing the full relevant implementation before integration.', ''
    ]
    (audit_dir / 'EMBERFALL_ASSET_MAPPING.md').write_text('\n'.join(mapping), encoding='utf-8')

    blueprints = [
        '# Modular Architecture Blueprint — Preliminary Candidates', '',
        'The following are **candidate kits**, selected by actual filenames discovered in the pack. Filename matching does not prove that dimensions, connectors, materials, or roof pitch align. Use the local catalogue to validate each piece before implementation.', '',
        build_blueprint(records, '1. Small timber-and-plaster cottage', 'A compact residential house using a wood floor, plaster wall modules and a tiled roof.', r'Floor_(WoodDark|WoodLight)', r'Wall_Plaster_Straight', r'Corner_Exterior.*Wood', r'Roof_(RoundTiles|2x4_RoundTile)', r'Door_[1248]_(Flat|Round)', r'DoorFrame_(Flat|Round)_WoodDark', r'Window_(Thin|Wide)_(Flat|Round)'),
        build_blueprint(records, '2. Brick workshop / blacksmith annex', 'A sturdy work building with brick walls, broad entrance and a durable roof.', r'Floor_(Brick|RedBrick|UnevenBrick)', r'Wall_UnevenBrick_Straight', r'Corner_Exterior.*Brick', r'Roof_(RoundTiles|2x4_RoundTile)', r'Door_[1248]_(Flat|Round)', r'DoorFrame_(Flat|Round)_Brick', r'Window_(Thin|Wide)_(Flat|Round)'),
        build_blueprint(records, '3. Two-storey merchant house with balcony', 'A taller commercial building that can use an upper floor, balcony modules and roof-front pieces.', r'Floor_(WoodDark|WoodLight|Brick)', r'Wall_Plaster_Straight', r'Corner_Exterior', r'Roof_(Wooden_2x1|RoundTiles|2x4_RoundTile)', r'Door_[1248]_(Flat|Round)', r'DoorFrame_(Flat|Round)', r'Window_(Thin|Wide)_(Flat|Round)'),
        '## Required validation before implementation', '',
        '1. Open every selected part in the catalogue and verify Y-up orientation, pivot location, visible front/back, and real scale.',
        '2. Compare edge lengths and vertical levels numerically; do not scale individual modules independently just to hide mismatched seams.',
        '3. Assemble a test building in an isolated scene before placing it in VillageWorld.',
        '4. Confirm materials/textures and draw calls in the browser on the local RTX 2050.',
        '5. Only then design static colliders and a separate destructible-building conversion plan.', ''
    ]
    (audit_dir / 'MODULAR_ARCHITECTURE_BLUEPRINT.md').write_text('\n'.join(blueprints), encoding='utf-8')

    conversion = [
        '# Runtime Conversion Plan — No Runtime Changes Made', '',
        '## Phase 0 — Verify audit output',
        '- Resolve every missing dependency and review all warning entries in `MEDIEVAL_MEGAKIT_INVENTORY.md`.',
        '- Confirm the visual catalogue loads representative models from each category.',
        '- Check all 176 models for orientation, scale, pivots, texture quality, transparency and seams.', '',
        '## Phase 1 — Choose a non-destructible prototype',
        '- Select one small static building or exterior annex that does not replace a destructible building.',
        '- Build it in an isolated test scene using exact module dimensions and shared materials.',
        '- Verify lighting, shadows, draw calls, texture memory and frame time on the local RTX 2050.', '',
        '## Phase 2 — Integrate through existing asset helpers',
        '- Follow the existing `assetUrl()` / Vite BASE_URL conventions.',
        '- Reuse the existing GLTF loading, caching, resource tracking and disposal helpers in VillageAssets.ts.',
        '- Avoid introducing a second asset cache or competing loader lifecycle.',
        '- Group compatible repeated structural pieces for instancing only when transforms, geometry and material are compatible.', '',
        '## Phase 3 — Add static collision',
        '- Use simple box/capsule colliders for building shells and solid entrances.',
        '- Avoid colliders on decorative trim, vines, shutters, roof ornament and small clutter unless gameplay requires them.',
        '- Keep collision proxies separate from render meshes.', '',
        '## Phase 4 — Destructible migration (separate project)',
        '- Do not replace any of the six current destructible structures during the static prototype.',
        '- Before any migration, document the current building registry, health, destruction stages, structural detach points, material handling, colliders, Rapier debris and cleanup lifecycle.',
        '- Create an isolated proof of concept and add tests for each destruction stage before considering a live building migration.', '',
        '## Phase 5 — Acceptance checks',
        '- Lint, tests and production build pass.',
        '- Existing six-building destruction tests remain unchanged and pass.',
        '- No memory leak after loading/unloading the catalogue or prototype.',
        '- Verify browser rendering and performance on the user local RTX 2050; cloud/headless results are not a substitute.', ''
    ]
    (audit_dir / 'RUNTIME_CONVERSION_PLAN.md').write_text('\n'.join(conversion), encoding='utf-8')

    cat_path, local_three = generate_catalogue(pack, project, records)
    print('\nAUDIT COMPLETE')
    print(f'  Models discovered: {len(records)}')
    print(f'  Status counts: {dict(status_counts)}')
    print(f'  Source checksum files: {len(checksum_files)}')
    print(f'  Catalogue: {cat_path}')
    print(f'  Three.js source: {"local node_modules" if local_three else "CDN fallback (internet required)"}')
    print(f'  Reports: {audit_dir}')
    print('\nNote: blueprint choices are preliminary until visually checked. No runtime code was edited.')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
