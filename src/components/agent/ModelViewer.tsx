import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { ModelStage, type MeshInfo, type ModelStats, type ViewMode } from "../../lib/modelStage";
import type { ModelFile } from "../../lib/preview";

export type ViewerOptions = { autoRotate: boolean; view: ViewMode; zUp: boolean; playing: boolean };
export type ViewerHandle = {
  resetView: () => void;
  meshes: () => MeshInfo[];
  setMeshVisible: (id: string, visible: boolean) => void;
  highlight: (id: string | null) => void;
  focus: (id: string) => void;
};

// 3D モデルを描く部品。three.js はこのファイルからだけ読み込む（使うときに初めて読み込まれる）
const ModelViewer = forwardRef<ViewerHandle, {
  file: ModelFile;
  options: ViewerOptions;
  onLoaded: (stats: ModelStats, zUp: boolean) => void;
  onProgress: (ratio: number) => void;
  onError: (message: string) => void;
  onInteract: () => void;
}>(function ModelViewer({ file, options, onLoaded, onProgress, onError, onInteract }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<ModelStage | null>(null);
  // 親が描き直しても、読み込み直さないように最新の関数を ref で持つ
  const cb = useRef({ onLoaded, onProgress, onError, onInteract });
  cb.current = { onLoaded, onProgress, onError, onInteract };
  const opts = useRef(options);
  opts.current = options;

  useImperativeHandle(ref, () => ({
    resetView: () => stage.current?.resetView(),
    meshes: () => stage.current?.meshes() ?? [],
    setMeshVisible: (id, v) => stage.current?.setMeshVisible(id, v),
    highlight: (id) => stage.current?.highlight(id),
    focus: (id) => stage.current?.focus(id),
  }), []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!ModelStage.supported()) {
      cb.current.onError("この Mac では 3D の表示（WebGL）が使えません");
      return;
    }
    const s = new ModelStage(el);
    stage.current = s;
    s.onInteract = () => cb.current.onInteract();
    s.load(file, (r) => cb.current.onProgress(r))
      .then((stats) => {
        if (stage.current !== s) return;
        // 読み込む前に押されていた切り替えを、ここで反映する
        s.setAutoRotate(opts.current.autoRotate);
        s.setView(opts.current.view);
        s.setPlaying(opts.current.playing);
        cb.current.onLoaded(stats, s.isZUp);
      })
      .catch((e: unknown) => {
        if (stage.current !== s || (e instanceof DOMException && e.name === "AbortError")) return;
        cb.current.onError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      stage.current = null;
      s.dispose();
    };
  }, [file.url]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { stage.current?.setAutoRotate(options.autoRotate); }, [options.autoRotate]);
  useEffect(() => { stage.current?.setView(options.view); }, [options.view]);
  useEffect(() => { stage.current?.setPlaying(options.playing); }, [options.playing]);
  useEffect(() => {
    const s = stage.current;
    if (!s?.ready || s.isZUp === options.zUp) return;
    s.setZUp(options.zUp);
    cb.current.onLoaded(s.stats(), s.isZUp);
  }, [options.zUp]);

  return <div ref={host} className="absolute inset-0" />;
});

export default ModelViewer;
