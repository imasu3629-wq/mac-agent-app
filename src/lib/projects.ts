// プロジェクト：フォルダごとに会話をまとめる。プロジェクトの会話では、AI はそのフォルダで作業する。
import { useSyncExternalStore } from "react";
import type { Project } from "./types";
import { uid } from "./utils";

const KEY = "mac-agent-app:projects";

function load(): Project[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((p) => p && typeof p.id === "string" && typeof p.path === "string") : [];
  } catch {
    return [];
  }
}

let projects: Project[] = load();
const listeners = new Set<() => void>();
function set(next: Project[]) {
  projects = next;
  try { localStorage.setItem(KEY, JSON.stringify(projects)); } catch { /* 保存できなくても、その回は使える */ }
  listeners.forEach((l) => l());
}

export const getProjects = () => projects;
export const useProjects = () => useSyncExternalStore(
  (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  getProjects,
  getProjects,
);
export const projectOf = (id?: string) => (id ? projects.find((p) => p.id === id) : undefined);
export const folderName = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

/** フォルダからプロジェクトを作る。同じフォルダのプロジェクトがあれば、それを返す */
export function addProject(path: string): { project: Project; existed: boolean } {
  const clean = path.replace(/\/+$/, "") || "/";
  const found = projects.find((p) => p.path === clean);
  if (found) {
    if (found.collapsed) set(projects.map((p) => (p.id === found.id ? { ...p, collapsed: false } : p)));
    return { project: found, existed: true };
  }
  const project: Project = { id: uid(), name: folderName(clean), path: clean, createdAt: Date.now() };
  set([...projects, project]);
  return { project, existed: false };
}

export function renameProject(id: string, name: string) {
  const n = name.trim().slice(0, 60);
  if (n) set(projects.map((p) => (p.id === id ? { ...p, name: n } : p)));
}

export function toggleProject(id: string, collapsed?: boolean) {
  set(projects.map((p) => (p.id === id ? { ...p, collapsed: collapsed ?? !p.collapsed } : p)));
}

/** プロジェクトを一覧から外す（フォルダや中のファイルは消さない） */
export function removeProject(id: string) {
  set(projects.filter((p) => p.id !== id));
}
