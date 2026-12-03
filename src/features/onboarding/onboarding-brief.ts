// Saving onboarding's findings as the Business Mapper brief. An existing
// brief is never overwritten: the onboarding text is appended to it and new
// questions are added, without duplicates, up to ten.
import {
  mapperBrief,
  maxQuestions,
  type Answers,
} from "./onboarding-model.ts";

export type MapperInput = {
  purpose: string;
  business: string;
  questions: string[];
  sources: unknown[];
};
export type MapperSession = {
  revision: string;
  input: MapperInput;
  run?: string | null;
  published?: string | null;
};
export type MapperApi = {
  get(): Promise<MapperSession>;
  save(body: { revision: string; input: MapperInput }): Promise<MapperSession>;
};
const maxBusiness = 6000;

export function mergeBrief(
  input: MapperInput,
  brief: ReturnType<typeof mapperBrief>,
): MapperInput {
  const existing = input.business.trim();
  const business = !existing
    ? brief.business
    : existing.includes(brief.business.trim())
      ? input.business
      : `${existing}\n\nFrom onboarding:\n${brief.business}`;
  const questions: string[] = [];
  for (const q of [...input.questions, ...brief.questions]) {
    const text = q.trim();
    if (
      text &&
      questions.length < maxQuestions &&
      !questions.some((x) => x.toLowerCase() === text.toLowerCase())
    )
      questions.push(text);
  }
  return {
    ...input,
    purpose: input.purpose.trim() ? input.purpose : brief.purpose,
    business: business.slice(0, maxBusiness),
    questions,
  };
}

// Saving the brief discards an unpublished draft, so leave the brief alone
// while one is in progress.
export const draftInProgress = (session: MapperSession) =>
  !!session.run && session.published !== session.run;

const isConflict = (e: unknown) =>
  (e as { status?: number } | null)?.status === 409;

export async function saveBrief(
  answers: Answers,
  api: MapperApi,
): Promise<{ saved: boolean; reason?: "draft" }> {
  const brief = mapperBrief(answers);
  // A revision conflict (someone saved in between) is retried once against
  // the latest brief.
  for (let attempt = 0; ; attempt++) {
    const session = await api.get();
    if (draftInProgress(session)) return { saved: false, reason: "draft" };
    try {
      await api.save({
        revision: session.revision,
        input: mergeBrief(session.input, brief),
      });
      return { saved: true };
    } catch (e) {
      if (!isConflict(e) || attempt > 0) throw e;
    }
  }
}
