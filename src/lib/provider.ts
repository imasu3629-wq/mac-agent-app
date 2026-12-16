import { connectedModels, runModel } from "./models";
import { TEAM_MODEL, runTeam } from "./team";
import type { AgentProvider, Model } from "./types";

// 選べる AI。接続済みのプロバイダ（src/lib/models.ts）と、何人かで分担する「チーム」（src/lib/team.ts）
export const allModels = (): Model[] => [...connectedModels(), TEAM_MODEL];

export const provider: AgentProvider = {
  get models() { return allModels(); },
  run(prompt, history, model, ctx) {
    const m = allModels().find((x) => x.id === model);
    if (m?.team) return runTeam(prompt, history, ctx);
    if (m) return runModel(m, prompt, history, ctx);
    return Promise.reject(new Error("この AI はつながっていません。設定の「接続済みプロバイダ」で「プロバイダーを追加」からつないでください。"));
  },
};
