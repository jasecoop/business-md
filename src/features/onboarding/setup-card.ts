// Whether Activity shows the "Finish setting up" card, and where onboarding
// would resume. Pure, so the rules are easy to test.
import { sidebarIndex, sidebarSteps } from "./onboarding-model.ts";

export type SetupCardInput = {
  // The Business Mapper brief, or null when it couldn't be read.
  brief: { business: string; questions: string[] } | null;
  // The company tools catalogue, or null when it couldn't be read.
  tools: unknown[] | null;
  dismissed: boolean;
  // The saved onboarding step, if onboarding was started in this browser.
  step: string | null;
};

export const briefIsEmpty = (brief: SetupCardInput["brief"]) =>
  !!brief && !brief.business.trim() && !brief.questions.length;

export function setupCard({ brief, tools, dismissed, step }: SetupCardInput) {
  // Only a company with nothing set up yet gets the card, and only when we
  // know that for sure.
  if (dismissed || !briefIsEmpty(brief) || !tools || tools.length) return null;
  // Nothing to resume on the first screens (the email, or what Claude Code
  // learnt when the email was known) or once handed over.
  const resume =
    step && !["email", "learnt", "done"].includes(step)
      ? (sidebarSteps[sidebarIndex(step)]?.title ?? null)
      : null;
  return { resume };
}

export const dismissKey = (company: string) =>
  `control-station:onboarding-dismissed:${company}`;
export const progressKey = (company: string) =>
  `control-station:onboarding:${company}`;
