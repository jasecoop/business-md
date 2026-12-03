import { useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import providers from "../../../shared/official-providers.json";
import catalog from "../../../shared/tool-catalog.json";
import { Input } from "@/components/ui/input";
export type Choice = {
  label: string;
  endpoint: string;
  upstream: string;
  scope: string;
  auth: string;
  id?: string;
  provider?: string;
  source?: string;
};
export function ToolPicker({
  onPick,
  disabled,
}: {
  onPick: (tool: Choice) => void;
  disabled: boolean;
}) {
  const [input, setInput] = useState("");
  const query = input.trim().toLowerCase();
  const matches = providers.flatMap((provider) => {
    const server: Choice = { ...provider, scope: "", upstream: "", auth: "" };
    const tools = catalog
      .filter((tool) => tool.endpoint === provider.endpoint)
      .map((tool) => ({ ...server, ...tool }));
    return [...tools, server].filter((item) =>
      item.label.toLowerCase().includes(query),
    );
  });
  return (
    <Combobox.Root<Choice>
      items={matches}
      filter={null}
      onInputValueChange={setInput}
      value={null}
      autoHighlight
      disabled={disabled}
      itemToStringLabel={(item) => item.label}
      onValueChange={(item) => {
        if (item) onPick(item);
      }}
    >
      <Combobox.Input
        render={<Input />}
        aria-label="Find an MCP tool"
        placeholder="Search official MCP connections"
      />
      <Combobox.Portal>
        <Combobox.Positioner className="z-[70]" sideOffset={4}>
          <Combobox.Popup className="tool-picker-popup">
            <Combobox.Empty>
              No confirmed provider connection found.
            </Combobox.Empty>
            <Combobox.List>
              {(item: Choice) => (
                <Combobox.Item key={item.endpoint + item.upstream} value={item}>
                  {item.label}
                  {item.provider && (
                    <small
                      style={{ display: "block", overflowWrap: "anywhere" }}
                    >
                      Provided by {item.provider} ·{" "}
                      {new URL(item.endpoint).hostname}
                    </small>
                  )}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
