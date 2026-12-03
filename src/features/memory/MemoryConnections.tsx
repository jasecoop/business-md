import { Loader } from "@/components/ui/loader";
import { useState } from "react";
import { Info, ShieldCheck, LockKeyhole } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { companyId, companyName } from "@/lib/brain";
import { useMemory, commitMemory, refreshMemory } from "./memory-store";
import "./memory.css";
export default function MemoryConnections() {
  const state = useMemory(companyId),
    [selected, setSelected] = useState<string | null>(null),
    [permission, setPermission] = useState<"read" | "propose">("read"),
    [message, setMessage] = useState(""),
    [config, setConfig] = useState(""),
    [busy, setBusy] = useState(false);
  async function manage(operation: string) {
    if (!selected) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await commitMemory(companyId, "company", operation, {
        name: selected,
        permission,
      });
      setConfig(result.config ? JSON.stringify(result.config, null, 2) : "");
      setMessage(
        operation === "connect"
          ? "Credential created. Copy this configuration now; the secret is shown only once. Creating a new credential revokes the previous one."
          : "Access revoked. Existing assistant processes can no longer read or propose.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="memory-connections">
      <span className="memory-eyebrow">Settings</span>
      <h1>Connections</h1>
      <p className="memory-subtitle">
        Connect your assistants to saved company memory through a local MCP
        server.
      </p>
      <div className="memory-callout">
        <ShieldCheck size={18} />
        <span>
          Assistants can read or propose changes. Only you can accept them.
          Personal memory and private drafts are excluded.
        </span>
      </div>
      {state.error && <p role="alert">{state.error}</p>}
      {state.loading && <Loader label="Loading connections" />}
      <h2>Assistant connections</h2>
      {Object.entries(state.connections).map(([name, c]) => (
        <div className="memory-connection" key={name}>
          <span className="memory-app-icon">
            {name === "Codex" ? "C" : "✳"}
          </span>
          <div>
            <h3>{name}</h3>
            <p>
              {c.enabled
                ? "Credential active · install the configuration in your assistant"
                : "Not configured"}
            </p>
            <div className="memory-chips">
              <span className="memory-chip">{companyName}</span>
              <span className="memory-chip">
                {c.permission === "propose" ? "Read + propose" : "Read only"}
              </span>
            </div>
          </div>
          <button
            className="memory-button"
            onClick={() => {
              setSelected(name);
              setPermission(c.permission);
              setConfig("");
              setMessage("");
            }}
          >
            Manage
          </button>
        </div>
      ))}
      <div className="memory-callout">
        <Info size={17} />
        <span>
          The MCP process runs on this computer and reads the same Markdown
          files. A credential being active does not mean an assistant is
          currently connected.
        </span>
      </div>
      <Sheet
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            setConfig("");
          }
        }}
      >
        <SheetContent className="memory-sheet">
          <SheetHeader>
            <SheetTitle>{selected} connection</SheetTitle>
            <SheetDescription>{companyName} · local MCP</SheetDescription>
          </SheetHeader>
          <div className="memory-sheet-body">
            <label className="memory-field">
              Allowed actions
              <select
                value={permission}
                onChange={(e) =>
                  setPermission(e.target.value as "read" | "propose")
                }
              >
                <option value="read">Read only</option>
                <option value="propose">Read + propose changes</option>
              </select>
            </label>
            <p>
              <LockKeyhole size={14} /> Personal memory is excluded.
            </p>
            {message && (
              <p className="memory-feedback" role="status">
                {message}
              </p>
            )}
            {config && (
              <>
                <label className="memory-field">
                  MCP configuration · contains a private credential
                  <textarea readOnly rows={12} value={config} />
                </label>
                <button
                  className="memory-button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(config);
                      setMessage(
                        "Configuration copied. Keep its credential private.",
                      );
                    } catch {
                      setMessage("Select and copy the configuration above.");
                    }
                  }}
                >
                  Copy configuration
                </button>
              </>
            )}
          </div>
          <div className="memory-sheet-footer">
            <button
              className="memory-button"
              disabled={busy}
              onClick={async () => {
                try {
                  await refreshMemory(companyId);
                  setMessage(
                    "Local memory service is available. Configure the assistant to test its MCP connection.",
                  );
                } catch {
                  setMessage("The local memory service is unavailable.");
                }
              }}
            >
              Check service
            </button>
            <button
              className="memory-button"
              disabled={busy}
              onClick={() => void manage("revoke")}
            >
              Revoke
            </button>
            <button
              className="memory-button primary"
              disabled={busy}
              onClick={() => void manage("connect")}
            >
              {selected && state.connections[selected]?.enabled
                ? "Rotate credential"
                : "Create connection"}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
