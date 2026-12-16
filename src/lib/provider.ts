import { BASE_MODELS, runModel } from "./models";
import { TEAM_MODEL, runTeam } from "./team";
import type { AgentProvider, Model } from "./types";

// 選べる AI。ひとりで動く AI（src/lib/models.ts）と、何人かで分担する「チーム」（src/lib/team.ts）
const MODELS: Model[] = [...BASE_MODELS, TEAM_MODEL];

export const provider: AgentProvider = {
  models: MODELS,
  run(prompt, history, model, ctx) {
    const m = MODELS.find((x) => x.id === model);
    if (m?.team) return runTeam(prompt, history, ctx);
    if (m) return runModel(m, prompt, history, ctx);
    return Promise.reject(new Error("この AI は使えません。入力欄の「＋」の横のメニューで選び直してください。"));
  },
};
