// Ordinary Markdown links with a machine-readable title retain object/property identity.
const pattern = /\[((?:\\.|[^\]\\\n])*)\]\(([^\s)]+) "object:([a-z][a-z0-9.-]*)(?:;property:([a-z][a-z0-9_.-]*))?"\)/g;
export const capitalise = (value) => value ? value[0].toLocaleUpperCase() + value.slice(1) : value;
export function referenceParts(value) {
  const text = String(value ?? ""), parts = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > offset) parts.push({ text: text.slice(offset, match.index) });
    parts.push({ text: match[1].replace(/\\([\\[\]])/g, "$1"), raw: match[0], href: match[2], object: match[3], ...(match[4] ? { property: match[4] } : {}) });
    offset = match.index + match[0].length;
  }
  if (offset < text.length) parts.push({ text: text.slice(offset) });
  return parts;
}
export const referenceText = (value) => referenceParts(value).map((p) => p.text).join("");
export function relativeReference(source, target) {
  const from = source.split("/").slice(0, -1), to = target.split("/");
  while (from.length && to.length && from[0] === to[0]) { from.shift(); to.shift(); }
  return [...from.map(() => ".."), ...to].map((part) => encodeURIComponent(part).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)).join("/");
}
export function referenceLink(item, source) {
  const label = capitalise(item.label).replace(/([\\[\]])/g, "\\$1");
  return `[${label}](${relativeReference(source, item.source)} "object:${item.object}${item.property ? `;property:${item.property}` : ""}")`;
}
export function resolveReference(source, href) {
  if (/^[a-z]+:|^\/|[?#\\]/i.test(href)) return null;
  let decoded;
  try { decoded = decodeURIComponent(href); } catch { return null; }
  if (/[\\?#\0]/.test(decoded)) return null;
  const parts = source.split("/").slice(0, -1);
  for (const part of decoded.split("/")) {
    if (part === "..") { if (!parts.length) return null; parts.pop(); }
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}
export function referenceStrings(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(referenceStrings);
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).filter(([key]) => !["raw", "source"].includes(key)).flatMap(([, item]) => referenceStrings(item));
}
export function documentReferences(doc) {
  return referenceStrings(doc).flatMap(referenceParts).filter((part) => part.object);
}
export function validateReferences(documents, objects) {
  for (const doc of documents.filter((d) => ["process", "process-step"].includes(d.kind))) {
    for (const part of documentReferences(doc)) {
      const object = objects.find((o) => o.id === part.object);
      const property = part.property && object?.properties.find((p) => p.id === part.property);
      if (!object || (part.property && !property)) throw new Error(`${doc.source}: unknown entity reference ${part.object}${part.property ? `.${part.property}` : ""}`);
      const target = property ? property.source : object.source;
      if (resolveReference(doc.source, part.href) !== target) throw new Error(`${doc.source}: entity reference must link to its canonical definition`);
    }
  }
}
