import React from "react";
import ReactDOM from "react-dom/client";
import { loadCompany } from "./lib/brain";
import { Loader } from "./components/ui/loader";
import "./index.css";
async function start() {
  const root = ReactDOM.createRoot(document.getElementById("root")!);
  root.render(
    <Loader
      screen
      label="Opening Control Station"
      detail="Reading your company’s files."
    />,
  );
  try {
    await loadCompany();
    const { App } = await import("./App");
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  } catch (error) {
    root.render(
      <main style={{ padding: 40, fontFamily: "sans-serif", maxWidth: 700 }}>
        <h1>Could not load this company</h1>
        <p role="alert">
          {error instanceof Error ? error.message : String(error)}
        </p>
        <p>Your files have not been changed.</p>
        <a href="?company=footwear-example#/business-map/map">
          Open the footwear example
        </a>
      </main>,
    );
  }
}
void start();
