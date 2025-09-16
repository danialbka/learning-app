"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

type Flashcard = {
  id: string;
  front: string;
  back: string;
  box: number;
  nextReview: number;
};

type FillBlankItem = {
  id: string;
  prompt: string;
  answer: string;
};

type FillFeedback = "correct" | "almost" | "incorrect" | "";

type FillStateEntry = {
  attempt: string;
  feedback: string;
  status: FillFeedback;
};

type FillStateMap = Record<string, FillStateEntry>;

type ActiveRecallStorage = {
  flashcards: Flashcard[];
  fillQuestions: FillBlankItem[];
  fillState: FillStateMap;
  clozeText: string;
  clozeSelections: number[];
  clozeReveal: boolean;
  sourceMaterial: string;
  sourceFocus: string;
  coachMessage: string;
};

type ActiveRecallAutoMaterial = {
  text: string;
  trigger: number;
};

type ActiveRecallSectionProps = {
  autoMaterial?: ActiveRecallAutoMaterial | null;
};

const LEITNER_INTERVALS = [
  0,
  5 * 60 * 1000,
  25 * 60 * 1000,
  12 * 60 * 60 * 1000,
  2 * 24 * 60 * 60 * 1000,
  7 * 24 * 60 * 60 * 1000,
];

const ACTIVE_RECALL_STORAGE_KEY = "learning-app-active-recall";

export function ActiveRecallSection({ autoMaterial }: ActiveRecallSectionProps = {}) {
  const flashFrontId = useId();
  const flashBackId = useId();
  const fillPromptId = useId();
  const fillAnswerId = useId();

  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [flashFront, setFlashFront] = useState("");
  const [flashBack, setFlashBack] = useState("");
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);

  const seedId = "seed-1";
  const [fillQuestions, setFillQuestions] = useState<FillBlankItem[]>([
    {
      id: seedId,
      prompt: "Photosynthesis happens in the ____ of plant cells.",
      answer: "chloroplast",
    },
  ]);
  const [fillPrompt, setFillPrompt] = useState("");
  const [fillAnswer, setFillAnswer] = useState("");
  const [fillState, setFillState] = useState<FillStateMap>({
    [seedId]: { attempt: "", feedback: "", status: "" },
  });

  const [clozeText, setClozeText] = useState("Paste your notes here and click words to hide them.");
  const [clozeSelections, setClozeSelections] = useState<number[]>([]);
  const [clozeReveal, setClozeReveal] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [sourceMaterial, setSourceMaterial] = useState("");
  const [sourceFocus, setSourceFocus] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [coachMessage, setCoachMessage] = useState("");
  const lastAutoTriggerRef = useRef<number>(0);

  const now = Date.now();

  const dueFlashcards = useMemo(
    () =>
      flashcards
        .filter((card) => card.nextReview <= now)
        .sort((a, b) => a.nextReview - b.nextReview),
    [flashcards, now],
  );

  const nextFlashcard = useMemo(() => {
    if (dueFlashcards.length > 0) return dueFlashcards[0];
    return [...flashcards].sort((a, b) => a.nextReview - b.nextReview)[0];
  }, [dueFlashcards, flashcards]);

  useEffect(() => {
    setRevealedCardId(null);
  }, [nextFlashcard?.id]);

  const leitnerSummary = useMemo(() => {
    if (flashcards.length === 0) return [] as Array<{ box: number; count: number }>;
    const counts = new Map<number, number>();
    for (const card of flashcards) {
      counts.set(card.box, (counts.get(card.box) ?? 0) + 1);
    }
    return Array.from({ length: LEITNER_INTERVALS.length - 1 }, (_, idx) => {
      const box = idx + 1;
      return { box, count: counts.get(box) ?? 0 };
    });
  }, [flashcards]);

  const clozeTokens = useMemo(() => tokenizeText(clozeText), [clozeText]);

  const selectedClozeWords = useMemo(() => {
    const tokens = clozeTokens;
    return clozeSelections
      .filter((index) => tokens[index] && !/^\s+$/.test(tokens[index]))
      .map((index) => sanitizeToken(tokens[index]!))
      .filter((token) => token.length > 0);
  }, [clozeSelections, clozeTokens]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(ACTIVE_RECALL_STORAGE_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Partial<ActiveRecallStorage>;
        const storedFlashcards = sanitizeFlashcardList(parsed.flashcards);
        if (storedFlashcards.length > 0) {
          setFlashcards(storedFlashcards);
        }
        const storedFillQuestions = sanitizeFillQuestionList(parsed.fillQuestions);
        if (storedFillQuestions.length > 0) {
          setFillQuestions(storedFillQuestions);
          const storedFillState = sanitizeFillStateMap(parsed.fillState);
          setFillState(buildFillStateMap(storedFillQuestions, storedFillState));
        }
        if (typeof parsed.clozeText === "string") {
          setClozeText(parsed.clozeText);
        }
        if (Array.isArray(parsed.clozeSelections)) {
          setClozeSelections(sanitizeNumberArray(parsed.clozeSelections));
        }
        if (typeof parsed.clozeReveal === "boolean") {
          setClozeReveal(parsed.clozeReveal);
        }
        if (typeof parsed.sourceMaterial === "string") {
          setSourceMaterial(parsed.sourceMaterial);
        }
        if (typeof parsed.sourceFocus === "string") {
          setSourceFocus(parsed.sourceFocus);
        }
        if (typeof parsed.coachMessage === "string") {
          setCoachMessage(parsed.coachMessage);
        }
      } catch {
        // Ignore corrupted localStorage entries
      }
    }
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !isHydrated) return;
    const normalizedState: ActiveRecallStorage = {
      flashcards,
      fillQuestions,
      fillState: buildFillStateMap(fillQuestions, fillState),
      clozeText,
      clozeSelections,
      clozeReveal,
      sourceMaterial,
      sourceFocus,
      coachMessage,
    };
    window.localStorage.setItem(ACTIVE_RECALL_STORAGE_KEY, JSON.stringify(normalizedState));
  }, [flashcards, fillQuestions, fillState, clozeText, clozeSelections, clozeReveal, sourceMaterial, sourceFocus, coachMessage, isHydrated]);

  useEffect(() => {
    if (!autoMaterial || !autoMaterial.text.trim()) return;
    if (!isHydrated) return;
    if (autoMaterial.trigger === lastAutoTriggerRef.current) return;
    lastAutoTriggerRef.current = autoMaterial.trigger;
    setSourceMaterial(autoMaterial.text);
    setSourceFocus("");
    void runGenerationFromMaterial(autoMaterial.text, "", { auto: true });
  }, [autoMaterial, isHydrated]);

  async function generateFromCoach(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runGenerationFromMaterial(sourceMaterial, sourceFocus);
  }

  async function runGenerationFromMaterial(
    materialValue: string,
    focusValue?: string,
    options: { auto?: boolean } = {},
  ) {
    const material = materialValue.trim();
    if (!material) {
      if (!options.auto) {
        toast.error("Add some source material first.");
      }
      return;
    }
    setIsGenerating(true);
    try {
      const payload: { sourceText: string; focus?: string } = { sourceText: material };
      const trimmedFocus = focusValue?.trim();
      if (trimmedFocus) {
        payload.focus = trimmedFocus;
      }
      const res = await fetch("/api/active-recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail || "Request failed");
      }
      const data = (await res.json()) as {
        message?: string;
        flashcards?: unknown;
        fillQuestions?: unknown;
        clozeText?: unknown;
        clozeTargets?: unknown;
      };
      const generatedFlashcards = sanitizeFlashcardList(data.flashcards);
      if (generatedFlashcards.length > 0) {
        setFlashcards(generatedFlashcards);
      }
      const generatedFill = sanitizeFillQuestionList(data.fillQuestions);
      if (generatedFill.length > 0) {
        setFillQuestions(generatedFill);
        setFillState(buildFillStateMap(generatedFill));
      }
      const nextClozeText =
        typeof data.clozeText === "string" && data.clozeText.trim() ? data.clozeText : undefined;
      if (nextClozeText) {
        setClozeText(nextClozeText);
        const targets = Array.isArray(data.clozeTargets)
          ? data.clozeTargets.filter((item): item is string => typeof item === "string")
          : [];
        const indices = targets.length > 0 ? mapTargetsToIndices(nextClozeText, targets) : [];
        setClozeSelections(indices);
        setClozeReveal(false);
      }
      if (typeof data.message === "string" && data.message.trim()) {
        setCoachMessage(data.message);
      }
      toast.success("Generated study activities");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(message || "Unable to generate activities");
    } finally {
      setIsGenerating(false);
    }
  }

  function handleAddFlashcard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const front = flashFront.trim();
    const back = flashBack.trim();
    if (!front || !back) return;
    setFlashcards((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        front,
        back,
        box: 1,
        nextReview: Date.now(),
      },
    ]);
    setFlashFront("");
    setFlashBack("");
  }

  function updateFlashcard(cardId: string, updater: (card: Flashcard) => Flashcard) {
    setFlashcards((prev) => prev.map((card) => (card.id === cardId ? updater(card) : card)));
  }

  function gradeFlashcard(cardId: string, result: "again" | "hard" | "good") {
    updateFlashcard(cardId, (card) => {
      const maxBox = LEITNER_INTERVALS.length - 1;
      let box = card.box;
      if (result === "again") {
        box = 1;
      } else if (result === "good") {
        box = Math.min(maxBox, card.box + 1);
      }

      let intervalIndex = box;
      if (result === "hard") {
        intervalIndex = Math.max(1, box - 1);
      }

      const delay = LEITNER_INTERVALS[intervalIndex] ?? LEITNER_INTERVALS[1];
      const nextReview = Date.now() + delay;

      return { ...card, box, nextReview };
    });
  }

  function toggleFlashcardReveal(cardId: string) {
    setRevealedCardId((current) => (current === cardId ? null : cardId));
  }

  function handleAddFillQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = fillPrompt.trim();
    const answer = fillAnswer.trim();
    if (!prompt || !answer) return;
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setFillQuestions((prev) => [...prev, { id, prompt, answer }]);
    setFillPrompt("");
    setFillAnswer("");
    setFillState((prev) => ({ ...prev, [id]: { attempt: "", feedback: "", status: "" } }));
  }

  function updateFillAttempt(id: string, attempt: string) {
    setFillState((prev) => ({
      ...prev,
      [id]: { attempt, feedback: prev[id]?.feedback ?? "", status: prev[id]?.status ?? "" },
    }));
  }

  function checkFillAnswer(id: string) {
    const question = fillQuestions.find((item) => item.id === id);
    if (!question) return;
    const attempt = fillState[id]?.attempt ?? "";
    const evaluation = evaluateAnswer(attempt, question.answer);
    setFillState((prev) => ({
      ...prev,
      [id]: { attempt, feedback: evaluation.message, status: evaluation.status },
    }));
  }

  function resetFillAnswer(id: string) {
    setFillState((prev) => ({ ...prev, [id]: { attempt: "", feedback: "", status: "" } }));
  }

  function toggleClozeToken(index: number) {
    const token = clozeTokens[index];
    if (!token || /^\s+$/.test(token)) return;
    setClozeSelections((prev) => {
      const exists = prev.includes(index);
      if (exists) {
        return prev.filter((value) => value !== index);
      }
      return [...prev, index].sort((a, b) => a - b);
    });
  }

  function resetClozeSelections() {
    setClozeSelections([]);
    setClozeReveal(false);
  }

  return (
    <section className="mx-auto mt-10 flex w-full max-w-5xl flex-col gap-8">
      <Card>
        <CardHeader>
          <CardTitle>Ask the coach to build activities</CardTitle>
          <CardDescription>
            Paste source material and let the assistant draft flashcards, fill-ins, and cloze targets for you.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={generateFromCoach} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="source-material">Material</Label>
              <Textarea
                id="source-material"
                value={sourceMaterial}
                placeholder="Drop in notes, textbook excerpts, or bullet points..."
                onChange={(event) => setSourceMaterial(event.target.value)}
                className="min-h-32"
              />
            </div>
            <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
              <div className="space-y-2">
                <Label htmlFor="source-focus">Optional focus</Label>
                <Input
                  id="source-focus"
                  value={sourceFocus}
                  placeholder="e.g., Explain the Calvin cycle"
                  onChange={(event) => setSourceFocus(event.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={isGenerating} className="w-full">
                  {isGenerating ? "Generating..." : "Generate activities"}
                </Button>
              </div>
            </div>
          </form>
          {coachMessage && <p className="text-sm text-muted-foreground">{coachMessage}</p>}
        </CardContent>
      </Card>

      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Active Recall Lab</h2>
        <p className="text-sm text-muted-foreground">
          Build flashcards, tighten recall with fill-in-the-blank checks, and turn raw notes into cloze deletions.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Flashcards with spaced repetition</CardTitle>
          <CardDescription>
            Capture bite-sized prompts, flip the card when you&apos;re ready, and advance through Leitner boxes as you master the material.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleAddFlashcard} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={flashFrontId}>Front</Label>
              <Input
                id={flashFrontId}
                value={flashFront}
                placeholder="e.g., What does DNA stand for?"
                onChange={(event) => setFlashFront(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={flashBackId}>Back</Label>
              <Textarea
                id={flashBackId}
                value={flashBack}
                placeholder="Deoxyribonucleic acid"
                onChange={(event) => setFlashBack(event.target.value)}
              />
            </div>
            <div className="md:col-span-2 flex items-center gap-3">
              <Button type="submit">Add flashcard</Button>
              <div className="text-xs text-muted-foreground">
                Leitner queue: {dueFlashcards.length} due now · {flashcards.length} total cards
              </div>
            </div>
          </form>

          <div className="space-y-3">
            {nextFlashcard ? (
              <div className="space-y-3">
                <div className="rounded-lg border bg-muted/10 p-4 text-center">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">{revealedCardId === nextFlashcard.id ? "Answer" : "Prompt"}</div>
                  <div className="mt-2 min-h-16 text-balance text-lg font-medium leading-relaxed">
                    {revealedCardId === nextFlashcard.id ? nextFlashcard.back : nextFlashcard.front}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button type="button" variant="outline" onClick={() => toggleFlashcardReveal(nextFlashcard.id)}>
                    {revealedCardId === nextFlashcard.id ? "Hide answer" : "Flip card"}
                  </Button>
                  <Button type="button" variant="destructive" onClick={() => gradeFlashcard(nextFlashcard.id, "again")}>
                    Again
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => gradeFlashcard(nextFlashcard.id, "hard")}>
                    Hard
                  </Button>
                  <Button type="button" onClick={() => gradeFlashcard(nextFlashcard.id, "good")}>
                    Good
                  </Button>
                </div>
                <div className="text-center text-xs text-muted-foreground">
                  Next review {formatRelativeTime(nextFlashcard.nextReview)} · Box {nextFlashcard.box}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                Add your first flashcard to start building the spaced repetition queue.
              </div>
            )}
          </div>

          {leitnerSummary.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {leitnerSummary.map((item) => (
                <Badge key={item.box} variant={item.count > 0 ? "default" : "outline"}>
                  Box {item.box}: {item.count}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fill-in-the-blank drills</CardTitle>
          <CardDescription>
            Author quick recall prompts and get instant feedback that distinguishes typos from incorrect answers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={handleAddFillQuestion} className="grid gap-4 md:grid-cols-[2fr_1fr]">
            <div className="space-y-2">
              <Label htmlFor={fillPromptId}>Prompt</Label>
              <Textarea
                id={fillPromptId}
                value={fillPrompt}
                placeholder="Example: The mitochondria is the ____ of the cell."
                onChange={(event) => setFillPrompt(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">Use underscores (____) to mark the blank in your sentence.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={fillAnswerId}>Expected answer</Label>
              <Input
                id={fillAnswerId}
                value={fillAnswer}
                placeholder="powerhouse"
                onChange={(event) => setFillAnswer(event.target.value)}
              />
              <Button type="submit" className="w-full">
                Add prompt
              </Button>
            </div>
          </form>

          <div className="space-y-4">
            {fillQuestions.map((question) => {
              const state = fillState[question.id] ?? { attempt: "", feedback: "", status: "" as FillFeedback };
              return (
                <div key={question.id} className="rounded-lg border bg-muted/10 p-4">
                  <div className="text-sm font-medium text-foreground">
                    {renderFillPrompt(question.prompt)}
                  </div>
                  <form
                    className="mt-3 flex flex-col gap-2 md:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      checkFillAnswer(question.id);
                    }}
                  >
                    <Input
                      value={state.attempt}
                      onChange={(event) => updateFillAttempt(question.id, event.target.value)}
                      placeholder="Type your answer"
                    />
                    <div className="flex gap-2">
                      <Button type="submit">Check</Button>
                      <Button type="button" variant="outline" onClick={() => resetFillAnswer(question.id)}>
                        Reset
                      </Button>
                    </div>
                  </form>
                  {state.status && (
                    <div
                      className={`mt-2 text-sm ${
                        state.status === "correct"
                          ? "text-green-600"
                          : state.status === "almost"
                          ? "text-amber-600"
                          : "text-red-600"
                      }`}
                    >
                      {state.feedback}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cloze deletion builder</CardTitle>
          <CardDescription>
            Highlight key terms in your notes to blank them out instantly, then toggle reveals to self-check.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={clozeText}
            onChange={(event) => {
              setClozeText(event.target.value);
              setClozeSelections([]);
              setClozeReveal(false);
            }}
            className="min-h-32"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={resetClozeSelections}>
              Reset selections
            </Button>
            <Button type="button" onClick={() => setClozeReveal((prev) => !prev)}>
              {clozeReveal ? "Hide answers" : "Reveal answers"}
            </Button>
          </div>
          <div className="rounded-lg border bg-background p-4 text-sm leading-relaxed">
            <div className="whitespace-pre-wrap">
              {clozeTokens.length === 0 && <span className="text-muted-foreground">Paste text above to start creating deletions.</span>}
              {clozeTokens.map((token, index) => {
                if (/^\s+$/.test(token)) {
                  return <span key={index}>{token}</span>;
                }
                const isHidden = clozeSelections.includes(index);
                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => toggleClozeToken(index)}
                    className={`inline-block rounded px-1 py-0.5 transition ${
                      isHidden
                        ? "bg-primary/10 font-semibold text-primary"
                        : "hover:bg-muted"
                    }`}
                  >
                    {isHidden ? (clozeReveal ? token : "_____") : token}
                  </button>
                );
              })}
            </div>
          </div>
          {selectedClozeWords.length > 0 && (
            <div className="text-xs text-muted-foreground">
              Hidden answers: {selectedClozeWords.join(", ")}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function formatRelativeTime(target: number): string {
  const diff = target - Date.now();
  if (diff <= 0) return "now";
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "in <1 min";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(diff / 3600000);
  if (hours < 24) return `in ${hours} hr${hours === 1 ? "" : "s"}`;
  const days = Math.round(diff / 86400000);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

function sanitizeFlashcardList(value: unknown): Flashcard[] {
  if (!Array.isArray(value)) return [];
  const now = Date.now();
  const cards: Flashcard[] = [];
  value.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const card = item as Partial<Flashcard> & Record<string, unknown>;
    const front = typeof card.front === "string" ? card.front : "";
    const back = typeof card.back === "string" ? card.back : "";
    if (!front && !back) return;
    const id =
      typeof card.id === "string" && card.id.trim().length > 0
        ? card.id
        : generateClientId(`fc-${index}`);
    const box = typeof card.box === "number" && Number.isFinite(card.box) ? card.box : 1;
    const nextReviewRaw = card.nextReview;
    const nextReview =
      typeof nextReviewRaw === "number" && Number.isFinite(nextReviewRaw)
        ? nextReviewRaw
        : now;
    cards.push({ id, front, back, box, nextReview });
  });
  return cards;
}

function sanitizeFillQuestionList(value: unknown): FillBlankItem[] {
  if (!Array.isArray(value)) return [];
  const questions: FillBlankItem[] = [];
  value.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const question = item as Partial<FillBlankItem> & Record<string, unknown>;
    const prompt = typeof question.prompt === "string" ? question.prompt : "";
    const answer = typeof question.answer === "string" ? question.answer : "";
    if (!prompt || !answer) return;
    const id =
      typeof question.id === "string" && question.id.trim().length > 0
        ? question.id
        : generateClientId(`fill-${index}`);
    questions.push({ id, prompt, answer });
  });
  return questions;
}

function generateClientId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
function sanitizeFillStateMap(value: unknown): FillStateMap | undefined {
  if (!value || typeof value !== "object") return undefined;
  const entries = value as Record<string, unknown>;
  const result: FillStateMap = {};
  let hasEntry = false;
  for (const [key, raw] of Object.entries(entries)) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Partial<FillStateEntry>;
    const attempt = typeof entry.attempt === "string" ? entry.attempt : "";
    const feedback = typeof entry.feedback === "string" ? entry.feedback : "";
    const status = isFillFeedbackValue(entry.status) ? entry.status : "";
    result[key] = { attempt, feedback, status };
    hasEntry = true;
  }
  return hasEntry ? result : undefined;
}

function sanitizeNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "number" ? item : Number(item)))
    .filter((item) => Number.isFinite(item));
}

function buildFillStateMap(questions: FillBlankItem[], stored?: FillStateMap): FillStateMap {
  const next: FillStateMap = {};
  for (const question of questions) {
    const existing = stored?.[question.id];
    next[question.id] = existing
      ? { attempt: existing.attempt, feedback: existing.feedback, status: existing.status }
      : { attempt: "", feedback: "", status: "" };
  }
  return next;
}

function isFillFeedbackValue(value: unknown): value is FillFeedback {
  return value === "correct" || value === "almost" || value === "incorrect" || value === "";
}

function mapTargetsToIndices(text: string, targets: string[]): number[] {
  if (!text || targets.length === 0) return [];
  const tokens = tokenizeText(text);
  const normalizedTargets = targets
    .map((target) => sanitizeToken(target).toLowerCase())
    .filter((target) => target.length > 0);
  if (normalizedTargets.length === 0) return [];
  const indices: number[] = [];
  tokens.forEach((token, index) => {
    if (/^\s+$/.test(token)) return;
    const cleaned = sanitizeToken(token).toLowerCase();
    if (!cleaned) return;
    if (normalizedTargets.includes(cleaned)) {
      indices.push(index);
    }
  });
  return indices;
}

function evaluateAnswer(attempt: string, answer: string): { status: FillFeedback; message: string } {
  const user = normalizeAnswer(attempt);
  const correct = normalizeAnswer(answer);
  if (!user) {
    return { status: "", message: "" };
  }
  if (user === correct) {
    return { status: "correct", message: "Perfect! That matches the expected answer." };
  }
  const distance = levenshtein(user, correct);
  const allowance = Math.max(1, Math.floor(correct.length * 0.3));
  if (distance <= allowance) {
    return { status: "almost", message: "So close — looks like a small typo." };
  }
  return {
    status: "incorrect",
    message: `Not quite. The expected answer was "${answer}".`,
  };
}

function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));

  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[a.length][b.length];
}

function tokenizeText(text: string): string[] {
  if (!text) return [];
  return text.match(/\s+|[^\s]+/g) ?? [];
}

function sanitizeToken(token: string): string {
  return token.replace(/^[^\w]+|[^\w]+$/g, "");
}

function renderFillPrompt(prompt: string): ReactNode {
  if (!prompt.includes("____")) return prompt;
  const parts = prompt.split("____");
  return (
    <span>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 && <span className="mx-1 inline-flex h-4 w-12 items-center justify-center rounded bg-muted text-muted-foreground">____</span>}
        </span>
      ))}
    </span>
  );
}

