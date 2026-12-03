import { useEffect, useState, type CSSProperties } from "react";

export function useCardMotion() {
  const [lifted, setLifted] = useState<{ id: string; angle: number } | null>(
    null,
  );
  useEffect(() => {
    const cancel = () => setLifted(null);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("blur", cancel);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return {
    start: (id: string) =>
      setLifted({ id, angle: Math.random() < 0.5 ? -10 : 10 }),
    end: () => setLifted(null),
    appearance: (id: string) => ({
      className: lifted?.id === id ? "card-is-dragging" : "",
      style: {
        "--card-tilt": `${lifted?.id === id ? lifted.angle : 0}deg`,
      } as CSSProperties,
    }),
  };
}
