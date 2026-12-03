// Relative Markdown links can cross physical topic folders. The caller must
// still require the ID to exist in the selected company/audience.
export function memoryDocumentIdFromHref(href) {
  return href.match(/^(?:(?:\.{1,2}\/|[a-z0-9%_-]+\/)*|https:\/\/)([a-f0-9]{8}-[a-f0-9-]{27})\.md\/?(?:#.*)?$/i)?.[1] ?? null;
}
