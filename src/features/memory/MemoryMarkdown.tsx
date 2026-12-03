import { useMemo } from "react";
import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  linkPlugin,
  linkDialogPlugin,
  tablePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  toolbarPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  BlockTypeSelect,
  ListsToggle,
  CreateLink,
  InsertTable,
  Separator,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";

export function MemoryMarkdown({
  body,
  editable = false,
  onChange,
  onError,
}: {
  body: string;
  editable?: boolean;
  onChange?: (value: string) => void;
  onError: (message: string) => void;
}) {
  const plugins = useMemo(
    () => [
      headingsPlugin(),
      listsPlugin(),
      quotePlugin(),
      linkPlugin({
        validateUrl: (url) => /^(https?:|mailto:|#|\/|\.\.?\/)/i.test(url),
      }),
      linkDialogPlugin(),
      tablePlugin(),
      thematicBreakPlugin(),
      ...(editable
        ? [
            markdownShortcutPlugin(),
            toolbarPlugin({
              toolbarContents: () => (
                <>
                  <UndoRedo />
                  <Separator />
                  <BlockTypeSelect />
                  <BoldItalicUnderlineToggles />
                  <Separator />
                  <ListsToggle />
                  <CreateLink />
                  <InsertTable />
                </>
              ),
            }),
          ]
        : []),
    ],
    [editable],
  );
  return (
    <MDXEditor
      placeholder="Start writing…"
      markdown={body}
      readOnly={!editable}
      contentEditableClassName="memory-prose"
      plugins={plugins}
      onChange={(value, initial) => {
        if (!initial) onChange?.(value);
      }}
      onError={({ error }) => onError(error)}
    />
  );
}
