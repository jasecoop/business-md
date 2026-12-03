import { posix } from "node:path";

export function rebaseLink(target, from, to) {
  const angle = target.startsWith("<") && target.endsWith(">");
  const value = angle ? target.slice(1, -1) : target;
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(value)) return target;
  const match = value.match(/^([^?#]*)(.*)$/);
  let path;
  try { path = decodeURIComponent(match[1]); } catch { return target; }
  const resolved = posix.normalize(posix.join(posix.dirname(from), path));
  let next = posix.relative(posix.dirname(to), resolved) || ".";
  if (path.endsWith("/")) next += "/";
  if (/%[0-9a-f]{2}/i.test(value) || (!angle && /[ ()]/.test(next)))
    next = next.split("/").map(p => encodeURIComponent(p).replaceAll("(", "%28").replaceAll(")", "%29")).join("/");
  next += match[2];
  return angle ? `<${next}>` : next;
}
export function rebaseMarkdownLinks(body, from, to) {
  if (posix.dirname(from) === posix.dirname(to)) return body;
  return body.replace(/(!?\[[^\[\]\n]*\]\()(<[^>]+>|[^)\n]+)(\))/g,
    (_, before, target, after) => before + rebaseLink(target, from, to) + after);
}
