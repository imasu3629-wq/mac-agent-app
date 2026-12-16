// 3D モデルを表示する舞台（three.js）。読み込み・カメラ合わせ・光・影・回す操作をまとめて受け持つ。
// 画面の部品（ModelViewer.tsx）から使う。動いていないときは描かないので、電池をあまり使わない。
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader, DRACO_GLTF_CONFIG } from "three/addons/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { Z_UP, type ModelFile } from "./preview";

/** 面だけ / 面に線（メッシュ）を重ねる / 線だけ */
export type ViewMode = "solid" | "mesh" | "wire";
export type MeshInfo = { id: string; name: string; kind: "mesh" | "points"; triangles: number; vertices: number; material: string; visible: boolean };

export type ModelStats = {
  triangles: number;
  vertices: number;
  /** 点の集まり（点群）のときの点の数 */
  points: number;
  meshes: number;
  /** 幅・高さ・奥行き（ファイルの単位のまま） */
  size: [number, number, number];
  animations: string[];
};

const FOV = 38;
/** 線を重ねるのは、三角形がこれより少ないときだけ（多すぎると重くなる） */
const MESH_LIMIT = 1_500_000;
const BASE_COLOR = 0xb9bfca;

/** 影の代わりに置く、ふちのぼけた丸い影 */
function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.32)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.12)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const baseMaterial = (vertexColors: boolean) =>
  new THREE.MeshStandardMaterial({ color: vertexColors ? 0xffffff : BASE_COLOR, roughness: 0.55, metalness: 0.05, vertexColors, side: THREE.DoubleSide });

/**
 * 向き（法線）がないか、長さ 0 の面があれば計算し直す。
 * AI や小さなスクリプトが書いた STL は「facet normal 0 0 0」のことが多く、そのままだと真っ黒に見える
 */
function fixNormals(o: THREE.Object3D) {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const n = mesh.geometry.getAttribute("normal");
    let bad = !n;
    for (let i = 0; !bad && i < n.count; i++) bad = n.getX(i) === 0 && n.getY(i) === 0 && n.getZ(i) === 0;
    if (bad) mesh.geometry.computeVertexNormals();
  });
}

function materialsOf(o: THREE.Object3D): THREE.Material[] {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  return m ? (Array.isArray(m) ? m : [m]) : [];
}

export class ModelStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1000);
  private controls: OrbitControls;
  /** 位置合わせ用（底を床に、真ん中を原点に） */
  private root = new THREE.Group();
  /** 向きを変える用（Z が上のファイルを立たせる） */
  private pivot = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private shadow: THREE.Mesh;
  private pmrem: THREE.PMREMGenerator;
  private envMap: THREE.Texture;
  private draco: DRACOLoader | null = null;
  private ktx2: KTX2Loader | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private timer = new THREE.Timer();
  private raf = 0;
  private idle = 0;
  private ro: ResizeObserver;
  /** 最初の見え方：見る点・向き・モデルの大きさ（距離は、そのときの縦横の比から決める） */
  private home = { target: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), radius: 1 };
  /** 最初の見え方から、自分で動かしたか（動かしていなければ、大きさが変わったときに合わせ直す） */
  private touched = false;
  private zUp = false;
  private disposed = false;
  private view: ViewMode = "solid";
  private overlays: THREE.Mesh[] = [];
  private wireMat = new THREE.MeshBasicMaterial({ color: 0x15171c, wireframe: true, transparent: true, opacity: 0.32, depthWrite: false });
  private helper: THREE.BoxHelper | null = null;
  playing = true;
  /** 初めて触ったとき（操作のヒントを消す用） */
  onInteract?: () => void;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    canvas.setAttribute("aria-label", "3D モデル。ドラッグで回す、スクロールで拡大");
    host.appendChild(canvas);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.85;
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(3, 5, 4);
    this.scene.add(key, new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.55));

    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = -1;
    this.scene.add(this.shadow);
    this.root.add(this.pivot);
    this.scene.add(this.root);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.autoRotateSpeed = 1.6;
    this.controls.addEventListener("start", () => { this.touched = true; this.onInteract?.(); this.wake(); });
    this.controls.addEventListener("change", () => this.wake());

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  /** WebGL が使えるか（使えないときは、作る前にわかるようにする） */
  static supported(): boolean {
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  }

  async load(file: ModelFile, onProgress?: (ratio: number) => void): Promise<ModelStats> {
    const progress = (e: ProgressEvent) => { if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total); };
    const object = await this.read(file, progress);
    if (this.disposed) {
      this.disposeObject(object);
      throw new DOMException("aborted", "AbortError");
    }
    fixNormals(object);
    this.model = object;
    this.pivot.add(object);
    this.zUp = Z_UP.has(file.ext);
    this.layout(true);
    if (this.clips.length) {
      this.mixer = new THREE.AnimationMixer(object);
      this.mixer.clipAction(this.clips[0]).play();
    }
    this.wake();
    return this.stats();
  }

  private async read(file: ModelFile, progress: (e: ProgressEvent) => void): Promise<THREE.Object3D> {
    const url = file.url;
    switch (file.ext) {
      case "glb":
      case "gltf": {
        const loader = new GLTFLoader();
        this.draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
        this.ktx2 = new KTX2Loader().detectSupport(this.renderer);
        loader.setDRACOLoader(this.draco).setKTX2Loader(this.ktx2).setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.loadAsync(url, progress);
        this.clips = gltf.animations ?? [];
        return gltf.scene;
      }
      case "stl": {
        const geometry = await new STLLoader().loadAsync(url, progress);
        const colored = !!geometry.getAttribute("color");
        return new THREE.Mesh(geometry, baseMaterial(colored));
      }
      case "ply": {
        const geometry = await new PLYLoader().loadAsync(url, progress);
        const colored = !!geometry.getAttribute("color");
        // 面がないファイルは点の集まり（3D スキャンなど）として見せる
        if (!geometry.index) {
          geometry.computeBoundingSphere();
          const r = geometry.boundingSphere?.radius ?? 1;
          return new THREE.Points(geometry, new THREE.PointsMaterial({ size: r / 250, vertexColors: colored, color: colored ? 0xffffff : 0x6e7480 }));
        }
        if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
        return new THREE.Mesh(geometry, baseMaterial(colored));
      }
      case "obj": {
        const text = await new THREE.FileLoader().loadAsync(url, progress) as string;
        const loader = new OBJLoader();
        // 色や画像を書いた .mtl があれば一緒に読む。読めなくてもモデルは出す
        const lib = text.match(/^\s*mtllib\s+(.+?)\s*$/m)?.[1];
        let withMaterials = false;
        if (lib) {
          try {
            const base = url.slice(0, url.lastIndexOf("/") + 1);
            const mtl = new MTLLoader().setPath(base);
            const materials = await mtl.loadAsync(lib.split("/").map(encodeURIComponent).join("/"));
            materials.preload();
            loader.setMaterials(materials);
            withMaterials = true;
          } catch { /* 色なしで出す */ }
        }
        const group = loader.parse(text);
        if (!withMaterials) {
          group.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            materialsOf(mesh).forEach((m) => m.dispose());
            mesh.material = baseMaterial(!!mesh.geometry.getAttribute("color"));
          });
        }
        return group;
      }
      case "3mf":
        return new ThreeMFLoader().loadAsync(url, progress);
      default:
        throw new Error(`${file.name} は 3D モデルではありません`);
    }
  }

  /** 底を床に置き、真ん中を回る中心にする。fit のときはカメラも合わせる */
  private layout(fit: boolean) {
    this.pivot.rotation.set(this.zUp ? -Math.PI / 2 : 0, 0, 0);
    this.root.position.set(0, 0, 0);
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.pivot);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    this.root.position.set(-center.x, -box.min.y, -center.z);
    const footprint = Math.max(size.x, size.z, size.y * 0.35, 1e-6);
    this.shadow.scale.setScalar(footprint * 1.7);
    this.shadow.position.y = size.y * 0.0015;
    if (fit) this.fit(size);
  }

  private fit(size: THREE.Vector3) {
    const radius = Math.max(size.length() / 2, 1e-6);
    this.home.radius = radius;
    this.home.target.set(0, size.y / 2, 0);
    this.home.dir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(68), THREE.MathUtils.degToRad(35));
    this.camera.near = radius / 100;
    this.camera.far = radius * 400;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = radius * 0.05;
    this.controls.maxDistance = radius * 60;
    this.resetView();
  }

  /** モデル全体（を包む球）が、縦にも横にも収まる距離 */
  private distance(): number {
    const v = THREE.MathUtils.degToRad(FOV);
    const h = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
    return (this.home.radius / Math.sin(Math.min(v, h) / 2)) * 1.08;
  }

  resetView() {
    this.touched = false;
    this.camera.position.copy(this.home.target).addScaledVector(this.home.dir, this.distance());
    this.controls.target.copy(this.home.target);
    this.controls.update();
    this.wake();
  }

  setAutoRotate(on: boolean) {
    this.controls.autoRotate = on;
    this.wake();
  }

  /** 面だけ・面＋メッシュの線・線だけ を切り替える */
  setView(mode: ViewMode) {
    this.view = mode;
    if (!this.model) return;
    const wire = mode === "wire";
    const overlay = mode === "mesh" && this.stats().triangles <= MESH_LIMIT;
    this.meshList().forEach(({ mesh }) => materialsOf(mesh).forEach((m) => {
      const mm = m as THREE.MeshStandardMaterial;
      if ("wireframe" in mm) mm.wireframe = wire;
      // 線と面が同じ深さで重なってちらつかないよう、面を少し奥へ下げる
      mm.polygonOffset = overlay;
      mm.polygonOffsetFactor = overlay ? 1 : 0;
      mm.polygonOffsetUnits = overlay ? 1 : 0;
      mm.needsUpdate = true;
    }));
    if (overlay && !this.overlays.length) this.addOverlays();
    this.overlays.forEach((o) => { o.visible = overlay && o.parent?.visible !== false; });
    this.wake();
  }
  get viewMode() { return this.view; }

  /** 形はそのままで、線だけの写しを重ねる（アニメーションや変形にもついていく） */
  private addOverlays() {
    for (const { mesh } of this.meshList()) {
      let o: THREE.Mesh;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const sk = mesh as THREE.SkinnedMesh;
        const s = new THREE.SkinnedMesh(sk.geometry, this.wireMat);
        s.bind(sk.skeleton, sk.bindMatrix);
        o = s;
      } else if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        const im = mesh as THREE.InstancedMesh;
        const i = new THREE.InstancedMesh(im.geometry, this.wireMat, im.count);
        i.instanceMatrix = im.instanceMatrix;
        o = i;
      } else o = new THREE.Mesh(mesh.geometry, this.wireMat);
      o.morphTargetInfluences = mesh.morphTargetInfluences;
      o.morphTargetDictionary = mesh.morphTargetDictionary;
      o.userData.overlay = true;
      o.renderOrder = 1;
      o.raycast = () => {};
      o.frustumCulled = mesh.frustumCulled;
      mesh.add(o);
      this.overlays.push(o);
    }
  }

  /** モデルの中のメッシュ（重ねた線は除く） */
  private meshList(): { mesh: THREE.Mesh; points: boolean }[] {
    const out: { mesh: THREE.Mesh; points: boolean }[] = [];
    this.model?.traverse((o) => {
      if (o.userData.overlay) return;
      if ((o as THREE.Mesh).isMesh) out.push({ mesh: o as THREE.Mesh, points: false });
      else if ((o as THREE.Points).isPoints) out.push({ mesh: o as unknown as THREE.Mesh, points: true });
    });
    return out;
  }

  /** メッシュの一覧（名前・三角形の数・材質） */
  meshes(): MeshInfo[] {
    return this.meshList().map(({ mesh, points }, i) => {
      const g = mesh.geometry as THREE.BufferGeometry;
      const vertices = g.getAttribute("position")?.count ?? 0;
      const count = g.index ? g.index.count : vertices;
      const instances = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
      const mats = materialsOf(mesh).map((m) => m.name).filter(Boolean);
      return {
        id: mesh.uuid,
        name: mesh.name || (mesh.parent && mesh.parent !== this.pivot && mesh.parent.name) || `${points ? "点群" : "メッシュ"} ${i + 1}`,
        kind: points ? "points" : "mesh",
        triangles: points ? 0 : Math.floor(count / 3) * instances,
        vertices,
        material: [...new Set(mats)].join("、"),
        visible: mesh.visible,
      };
    });
  }

  private byId(id: string) { return this.meshList().find((x) => x.mesh.uuid === id)?.mesh; }

  setMeshVisible(id: string, visible: boolean) {
    const m = this.byId(id);
    if (!m) return;
    m.visible = visible;
    this.wake();
  }

  /** 一覧で選んだメッシュを枠で示す（null で消す） */
  highlight(id: string | null) {
    if (this.helper) {
      this.scene.remove(this.helper);
      this.helper.geometry.dispose();
      (this.helper.material as THREE.Material).dispose();
      this.helper = null;
    }
    const m = id ? this.byId(id) : undefined;
    if (m) {
      this.helper = new THREE.BoxHelper(m, 0x0a84ff);
      (this.helper.material as THREE.LineBasicMaterial).depthTest = false;
      this.helper.renderOrder = 2;
      this.scene.add(this.helper);
    }
    this.wake();
  }

  /** 一覧で選んだメッシュに寄る */
  focus(id: string) {
    const m = this.byId(id);
    if (!m) return;
    const box = new THREE.Box3().setFromObject(m);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-6);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const v = THREE.MathUtils.degToRad(FOV), h = 2 * Math.atan(Math.tan(v / 2) * this.camera.aspect);
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, (radius / Math.sin(Math.min(v, h) / 2)) * 1.1);
    this.touched = true;
    this.controls.update();
    this.wake();
  }

  /** 上下の向きを入れ替える（Y が上 ⇄ Z が上） */
  setZUp(on: boolean) {
    if (on === this.zUp) return;
    this.zUp = on;
    this.layout(true);
  }
  get isZUp() { return this.zUp; }
  /** モデルを読み込み終えたか */
  get ready() { return !!this.model; }

  setPlaying(on: boolean) {
    this.playing = on;
    this.wake();
  }

  stats(): ModelStats {
    let triangles = 0, points = 0, meshes = 0, vertices = 0;
    for (const m of this.meshes()) {
      vertices += m.vertices;
      if (m.kind === "points") points += m.vertices;
      else { triangles += m.triangles; meshes++; }
    }
    // 重ねた線は大きさに入れない
    const box = new THREE.Box3();
    this.meshList().forEach(({ mesh }) => { if (mesh.visible) box.expandByObject(mesh); });
    const size = (box.isEmpty() ? new THREE.Box3().setFromObject(this.pivot) : box).getSize(new THREE.Vector3());
    return { triangles, vertices, points, meshes, size: [size.x, size.y, size.z], animations: this.clips.map((c) => c.name || "アニメーション") };
  }

  /** 描くのを再開する。しばらく何も動かなければ止まる */
  private wake = () => {
    this.idle = 0;
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (time: number) => {
    this.raf = 0;
    if (this.disposed) return;
    this.timer.update(time);
    const delta = Math.min(this.timer.getDelta(), 0.1);
    const moved = this.controls.update(delta);
    const animating = !!this.mixer && this.playing;
    if (animating) this.mixer!.update(delta);
    this.renderer.render(this.scene, this.camera);
    if (moved || animating || this.controls.autoRotate) this.idle = 0;
    else this.idle++;
    if (this.idle < 20) this.raf = requestAnimationFrame(this.frame);
  };

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // まだ自分で動かしていなければ、新しい大きさに合わせて全体が見えるようにする
    if (this.model && !this.touched) this.resetView();
    else this.wake();
  }

  private disposeObject(o: THREE.Object3D) {
    o.traverse((c) => {
      if (c.userData.overlay) return;
      (c as THREE.Mesh).geometry?.dispose();
      materialsOf(c).forEach((m) => {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      });
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.mixer?.stopAllAction();
    this.highlight(null);
    this.overlays.forEach((o) => o.removeFromParent());
    this.wireMat.dispose();
    if (this.model) this.disposeObject(this.model);
    this.shadow.geometry.dispose();
    const sm = this.shadow.material as THREE.MeshBasicMaterial;
    sm.map?.dispose();
    sm.dispose();
    this.envMap.dispose();
    this.pmrem.dispose();
    this.draco?.dispose();
    this.ktx2?.dispose();
    this.renderer.dispose();
    // WebKit は同時に使える WebGL の数が限られているので、すぐに手放す
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
