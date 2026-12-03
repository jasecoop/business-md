import { useState } from "react";
import { validMemoryFolder } from "./memory-folders.mjs";

export function MemoryFolderPicker({
  value,
  options,
  onChange,
  personal,
}: {
  value: string;
  options: string[];
  onChange: (folder: string) => void;
  personal: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="memory-folder-picker">
      <label className="memory-field">
        Folder
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {[...new Set([...options, value])].map((path) => (
            <option key={path} value={path}>
              {path.replaceAll("/", " › ")}
            </option>
          ))}
        </select>
      </label>
      {!personal &&
        value !== "Unfiled" &&
        value.split("/").length < 5 &&
        !adding && (
          <button
            type="button"
            className="memory-subfolder-add"
            onClick={() => {
              setAdding(true);
              setError("");
            }}
          >
            New subfolder
          </button>
        )}
      {adding && (
        <div>
          <label className="memory-field">
            Subfolder name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="For example, Decisions"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button
            type="button"
            className="memory-subfolder-add"
            onClick={() => {
              const next = value + "/" + name.trim();
              if (name.includes("/") || !validMemoryFolder(next)) {
                setError(
                  "Enter a folder name without slashes. Folders can be nested up to five levels.",
                );
                return;
              }
              onChange(next);
              setAdding(false);
              setName("");
              setError("");
            }}
          >
            Use folder
          </button>
          <button
            type="button"
            className="memory-subfolder-add"
            onClick={() => setAdding(false)}
          >
            Cancel
          </button>
          <small>The folder is saved with this document.</small>
        </div>
      )}
    </div>
  );
}
