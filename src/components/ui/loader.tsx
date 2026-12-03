import { cn } from "cn";
import "./loader.css";

// A centred loading state: three Markdown-like lines draw in turn while the
// company's files are read. Fades in after a short delay so quick loads
// don't flash.
export function Loader({
  label,
  detail,
  screen = false,
  className,
}: {
  label: string;
  detail?: string;
  screen?: boolean;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("cs-loader", screen && "cs-loader-screen", className)}
    >
      <span className="cs-loader-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="cs-loader-label">{label}</span>
      {detail && <span className="cs-loader-detail">{detail}</span>}
    </div>
  );
}
