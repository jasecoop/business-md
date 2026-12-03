import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ArrowRight, Check, ChevronLeft, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { companyId, companyName } from "@/lib/brain";
import { mapperApi, profileApi, toolsApi } from "./onboarding-api";
import { saveBrief } from "./onboarding-brief";
import { saveToolPicks } from "./onboarding-tools";
import {
  answerLink,
  answerOwner,
  connectQuestions,
  emptyAnswers,
  firstScreenOf,
  footerFor,
  fromClaudeCode,
  handedOver,
  onboardingSteps,
  prefill,
  sidebarIndex,
  sidebarState,
  sidebarSteps,
  syncRecords,
  validEmail,
  type Answers,
  type Profile,
  type StepId,
} from "./onboarding-model";
import { drawWave, waveDuration } from "./background-wave";
import { Screen, type PendingDraft } from "./screens";
import "../diagram/modules.css";
import "./onboarding.css";

// Answers stay in this browser until they are handed over, so people can
// leave and pick up where they were.
const storageKey = `control-station:onboarding:${companyId}`;
function loadProgress(): { answers: Answers; step: StepId | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved?.answers)
      return {
        answers: { ...emptyAnswers(), ...saved.answers },
        step: saved.step ?? null,
      };
  } catch {
    // Storage can be unavailable; start fresh.
  }
  return { answers: emptyAnswers(), step: null };
}
function saveProgress(answers: Answers, step: StepId) {
  try {
    // Once handed over there is nothing to resume.
    if (step === "done") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify({ answers, step }));
  } catch {
    // Progress is a convenience; ignore storage failures.
  }
}

type Start = {
  answers: Answers;
  step: StepId | null;
  profile: Profile | null;
  askEmail: boolean;
};

// Reads the onboarding profile Claude Code wrote, then starts the flow. A
// page opened without one (not from Claude Code) still works, blank.
export function Onboarding() {
  const [start, setStart] = useState<Start | null>(null);
  useEffect(() => {
    let live = true;
    void profileApi
      .get()
      .catch(() => null)
      .then((profile) => {
        if (!live) return;
        const saved = loadProgress();
        // Claude Code is told the person has arrived.
        if (profile?.status === "collecting")
          void profileApi.save({ status: "in-control-station" }).catch(() => undefined);
        setStart({
          answers: prefill(saved.answers, profile, companyName),
          step: handedOver(profile) ? "done" : saved.step,
          profile,
          // Fixed for the visit, so saving the email doesn't remove its step.
          askEmail: !profile?.email?.trim(),
        });
      });
    return () => {
      live = false;
    };
  }, []);
  if (!start)
    return (
      <div className="onb" aria-busy="true">
        <StepList step="email" steps={[]} onJump={() => undefined} />
      </div>
    );
  return <Flow start={start} />;
}

function Flow({ start }: { start: Start }) {
  const [answers, setAnswers] = useState(start.answers);
  const [profile, setProfile] = useState(start.profile);
  const options = { askEmail: start.askEmail };
  const [stepId, setStepId] = useState<StepId>(
    start.step ?? onboardingSteps(start.answers, options)[0],
  );
  const [claudeCode] = useState(() => fromClaudeCode(start.profile));
  const [direction, setDirection] = useState<1 | -1>(1);
  // Counts forward moves; each one sends a wave across the background.
  const [waves, setWaves] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // True when the Business Mapper had a draft in progress, so the brief was
  // left as it was.
  const [briefKept, setBriefKept] = useState(false);
  const steps = onboardingSteps(answers, options);
  const index = Math.max(0, steps.indexOf(stepId));
  const step = steps[index];
  const progress = index / (steps.length - 1);
  const footer = footerFor(step);
  const heading = useRef<HTMLHeadingElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  // Text typed into the current screen's add field but not yet added.
  const pending = useRef<PendingDraft | null>(null);
  const setPending = useCallback((draft: PendingDraft | null) => {
    pending.current = draft;
  }, []);
  // Set while Continue is being pressed, to tell a click from Enter.
  const pressedContinue = useRef(false);

  useEffect(() => saveProgress(answers, step), [answers, step]);
  // Move focus to the new screen: its own autofocused field, or else its
  // heading so screen readers announce it.
  useEffect(() => {
    if (!screen.current?.contains(document.activeElement))
      heading.current?.focus({ preventScroll: true });
  }, [step]);

  const update = (patch: Partial<Answers>) =>
    setAnswers((current) => ({ ...current, ...patch }));
  function go(next: Answers, by: 1 | -1) {
    setError("");
    setDirection(by);
    if (by === 1) setWaves((n) => n + 1);
    const list = onboardingSteps(next, options);
    const at = Math.max(0, list.indexOf(step));
    setStepId(list[Math.min(list.length - 1, Math.max(0, at + by))]);
  }
  function jump(to: StepId) {
    setError("");
    setDirection(steps.indexOf(to) < index ? -1 : 1);
    setStepId(to);
  }

  // Work that runs when leaving a screen. It returns the answers to move on
  // with, or throws to stay put and show the error.
  async function leave(current: Answers): Promise<Answers> {
    if (step === "email") {
      const email = current.email.trim();
      try {
        setProfile(await profileApi.save({ email }));
      } catch (e) {
        // Without the profile service the email stays in this browser.
        if (claudeCode) throw e;
      }
      return { ...current, email };
    }
    if (step === "tools") {
      const tools = await saveToolPicks(current.tools, current.name, toolsApi);
      // Refresh the suggested records from the tools and ticked tasks.
      const moved = { ...current, tools };
      return { ...moved, records: syncRecords(moved) };
    }
    if (step === "findings") {
      const result = await saveBrief(current, mapperApi);
      setBriefKept(result.reason === "draft");
      // Hand over: Claude Code waits for this to build the workspace. Where
      // the profile service isn't available (not from Claude Code), the
      // final screen gives the instruction to paste instead.
      try {
        setProfile(await profileApi.save({ status: "ready-to-build" }));
      } catch (e) {
        if (claudeCode) throw e;
      }
      return current;
    }
    return current;
  }
  async function next(patch: Partial<Answers> = {}) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const moved = await leave({ ...answers, ...patch });
      setAnswers(moved);
      go(moved, 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const canContinueWith = (a: Answers) =>
    step === "email"
      ? validEmail(a.email)
      : step === "records"
        ? a.records.length > 0
        : true;
  const canContinue = canContinueWith(answers);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clicked = pressedContinue.current;
    pressedContinue.current = false;
    const typed = pending.current;
    // Enter in an add field (some phone keyboards only submit the form):
    // add what was typed and stay.
    if (typed && !clicked && document.activeElement?.closest(".onb-screen")) {
      typed.commit();
      return;
    }
    if (footer.hidden || footer.noContinue) return;
    // Continue keeps anything still typed in an add field.
    const patch = typed?.patch() ?? {};
    if (canContinueWith({ ...answers, ...patch })) void next(patch);
  };
  // Screens that show "Enter ↵ to continue" honour it even when focus isn't
  // in a field (for example after ticking record cards).
  const onEnter = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Enter" || e.defaultPrevented || !footer.enterHint) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, button, a, [role]")) return;
    e.preventDefault();
    if (canContinue && !busy) void next();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onEnter(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const skip = () => {
    const entry = connectQuestions(answers).find((q) => q.step === step);
    if (!entry) return void next();
    void next(
      entry.kind === "link"
        ? answerLink(answers, entry.question.id, undefined)
        : answerOwner(answers, entry.question.id, undefined),
    );
  };
  const at = sidebarIndex(step);

  return (
    <div className="onb">
      <BackgroundWave play={waves} />
      <StepList step={step} steps={steps} onJump={jump} />
      <div className="onb-stage">
        <div className="onb-compact" aria-hidden="true">
          <span>
            {step === "done"
              ? "All done"
              : `Step ${at + 1} of ${sidebarSteps.length}`}
          </span>
          {step !== "done" && <strong>{sidebarSteps[at]?.title}</strong>}
          {step !== "done" && <a href="#/activity">Save and exit</a>}
        </div>
        <form className="onb-box" onSubmit={submit} noValidate>
          <div
            className="onb-progress"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <span style={{ transform: `scaleX(${Math.max(0.05, progress)})` }} />
          </div>
          <div className="onb-body">
            <div
              className="onb-screen"
              key={step}
              ref={screen}
              data-direction={direction}
            >
              <Screen
                step={step}
                error={error}
                briefKept={briefKept}
                profile={profile}
                claudeCode={claudeCode}
                answers={answers}
                update={update}
                next={next}
                setPending={setPending}
                heading={heading}
              />
              {error && (
                <p className="onb-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
          {!footer.hidden && (
            <footer className="onb-footer">
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="onb-back"
                disabled={index === 0 || busy}
                onClick={() => go(answers, -1)}
              >
                <ChevronLeft data-icon="inline-start" /> Back
              </Button>
              <div className="onb-footer-actions">
                {footer.enterHint && (
                  <span className="onb-enter" aria-hidden="true">
                    <kbd>Enter ↵</kbd> to continue
                  </span>
                )}
                {footer.skip && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className="onb-skip"
                    disabled={busy}
                    onClick={skip}
                  >
                    {footer.skip}
                  </Button>
                )}
                {!footer.noContinue && (
                  <Button
                    type="submit"
                    size="lg"
                    className="onb-continue"
                    onPointerDown={() => (pressedContinue.current = true)}
                    disabled={!canContinue || busy}
                  >
                    {busy ? "Saving…" : (footer.continueLabel ?? "Continue")}
                    {!busy && <ArrowRight data-icon="inline-end" />}
                  </Button>
                )}
              </div>
            </footer>
          )}
        </form>
      </div>
    </div>
  );
}

// A canvas over the grid background that plays the wave each time `play`
// changes. Skipped when the person prefers reduced motion.
function BackgroundWave({ play }: { play: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!play || !element || !context) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { width, height } = element.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const cell =
      parseFloat(getComputedStyle(element).getPropertyValue("--veroni-cell")) ||
      32;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / waveDuration;
      drawWave(context, width, height, cell, t);
      if (t < 1) frame = requestAnimationFrame(tick);
      else context.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
    };
  }, [play]);
  return <canvas ref={canvas} className="onb-wave" aria-hidden="true" />;
}

// The step list on the grid: one white item per step, done, current or
// upcoming. Done steps can be revisited; upcoming ones are blurred.
function StepList({
  step,
  steps,
  onJump,
}: {
  step: StepId;
  steps: StepId[];
  onJump: (step: StepId) => void;
}) {
  const at = sidebarIndex(step);
  return (
    <aside className="onb-steps" aria-label="Setup steps">
      <div className="onb-steps-top">
        <div className="onb-brand">
          <span className="onb-brand-mark" aria-hidden="true">
            <Network size={15} />
          </span>
          <span className="onb-brand-text">
            <strong>{companyName}</strong>
            <small>Control Station</small>
          </span>
        </div>
        <ol>
          {sidebarSteps.map((s, i) => {
            const state = sidebarState(step, i);
            const content = (
              <>
                <span className="onb-step-mark" aria-hidden="true">
                  {state === "done" && <Check size={10} strokeWidth={3.5} />}
                </span>
                {s.title}
              </>
            );
            return (
              <li
                key={s.id}
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
              >
                {state === "done" && step !== "done" && steps.length ? (
                  <button
                    type="button"
                    onClick={() => onJump(firstScreenOf(i, steps))}
                  >
                    {content}
                    <span className="sr-only"> (done)</span>
                  </button>
                ) : (
                  <span
                    className="onb-step"
                    aria-label={
                      state === "upcoming" ? `${s.title} (upcoming)` : undefined
                    }
                    role={state === "upcoming" ? "note" : undefined}
                  >
                    {content}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="onb-steps-foot">
        {step === "done" ? (
          <span>All done</span>
        ) : (
          <>
            <span>
              {at} of {sidebarSteps.length} done
            </span>
            <a href="#/activity">Save and exit</a>
          </>
        )}
      </div>
    </aside>
  );
}
