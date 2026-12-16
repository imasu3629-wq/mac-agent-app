import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// 色と画面の大きさを、最初の描画の前にあてる（ちらつき防止）
import "./lib/settings";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
