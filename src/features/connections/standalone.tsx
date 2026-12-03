import { Loader } from "@/components/ui/loader";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Connections } from "./Connections";
import "../../index.css";

function Standalone() {
  const personal = location.pathname === "/connectors.html";
  const [stations, setStations] = useState<{ id: string; name: string }[]>([]);
  const requested = new URLSearchParams(location.search).get("station");
  const [station, setStation] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    if (personal) return;
    let active = true;
    fetch("/api/team-tools")
      .then(async (r) => {
        if (!r.ok) throw Error("Sign in again to load company tools.");
        return r.json();
      })
      .then((rows: { id: string; name: string }[]) => {
        if (active) {
          setStations(rows);
          setStation(requested || rows[0]?.id || "");
          if (!rows.length)
            setError(
              "Ask your company owner to add you to its tool catalogue.",
            );
        }
      })
      .catch(() => {
        if (active)
          setError("Could not load company tools. Sign in and reload.");
      });
    return () => {
      active = false;
    };
  }, [personal, requested]);
  return (
    <main>
      <header className="flex min-h-16 items-center gap-4 border-b px-6 text-sm">
        <a className="underline" href="/stations.html">
          Company stations
        </a>
        {stations.length > 0 && (
          <select
            aria-label="Company"
            value={station}
            onChange={(e) =>
              location.assign(
                "/team-tools.html?station=" +
                  encodeURIComponent(e.target.value),
              )
            }
          >
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </header>
      {error ? (
        <p role="alert" className="p-6">
          {error}
        </p>
      ) : personal || station ? (
        <Connections
          key={station}
          inside={false}
          station={station}
          tab={personal ? "personal" : "company"}
        />
      ) : (
        <Loader label="Loading company tools" screen />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Standalone />);
