import { NextRequest } from "next/server";

type FlashcardPayload = { front: string; back: string };
type FillPromptPayload = { prompt: string; answer: string };

type ActiveRecallRequestBody = {
	sourceText?: string;
	focus?: string;
};

type ActiveRecallModelResponse = {
	message: string;
	flashcards: FlashcardPayload[];
	fillQuestions: FillPromptPayload[];
	clozeText: string;
	clozeTargets: string[];
};

const SYSTEM_PROMPT = `You are an energetic learning coach building active recall exercises.

Return **only JSON** matching this schema:
{
  "message": string,
  "flashcards": [
    { "front": string, "back": string }
  ],
  "fillQuestions": [
    { "prompt": string, "answer": string }
  ],
  "clozeText": string,
  "clozeTargets": string[]
}

Rules:
- Base everything strictly on the provided material and focus, without inventing facts.
- Flashcards: concise prompt on the front, full answer on the back, at least 3 cards.
- Fill-in-the-blank: create prompts with "____" in place of a key term; provide its exact answer string; at least 2 prompts.
- Cloze text: reuse a short paragraph from the material **without blanks**.
- Cloze targets: list 4-6 words/phrases (exact casing from the material) to blank when practicing.
- Keep message warm and short, inviting the learner to try the activities.
- Do NOT include markdown or code fences; the JSON must be valid and parseable.
`;

export async function POST(req: NextRequest) {
	const body = (await req.json()) as ActiveRecallRequestBody;
	const source = (body.sourceText || "").trim();
	const focus = (body.focus || "").trim();
	if (!source) {
		return new Response(JSON.stringify({ error: "Missing sourceText" }), {
			headers: { "Content-Type": "application/json" },
			status: 400,
		});
	}

	const apiKey = process.env.OPENROUTER_API_KEY as string | undefined;
	if (!apiKey) {
		const mock = buildMockResponse(source, focus);
		return new Response(JSON.stringify(mock), {
			headers: { "Content-Type": "application/json" },
		});
	}

	const siteUrl = process.env.OPENROUTER_SITE_URL || "http://localhost:3000";
	const siteName = process.env.OPENROUTER_SITE_NAME || "Learning App";

	const userContent = `Material:\n${source}\n\n${focus ? `Focus:${focus}\n\n` : ""}Create flashcards, fill-ins, and a cloze paragraph as described.`;

	const messages = [
		{ role: "system", content: SYSTEM_PROMPT },
		{ role: "user", content: userContent },
	];

	try {
		const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"HTTP-Referer": siteUrl,
				"X-Title": siteName,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: "openrouter/sonoma-sky-alpha",
				messages,
				temperature: 0.7,
			}),
		});

		if (!resp.ok) {
			const text = await resp.text();
			return new Response(JSON.stringify({ error: text }), {
				headers: { "Content-Type": "application/json" },
				status: 500,
			});
		}

		const data = await resp.json();
		const content: string = data?.choices?.[0]?.message?.content ?? "";
		const parsed = parseJsonLoose(content);
		const normalized = normalizeResponse(parsed);
		return new Response(JSON.stringify(normalized), {
			headers: { "Content-Type": "application/json" },
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err);
		return new Response(JSON.stringify({ error: "Active recall generation failed", detail: message }), {
			headers: { "Content-Type": "application/json" },
			status: 500,
		});
	}
}

function buildMockResponse(source: string, focus: string): ActiveRecallModelResponse {
	const summary = source.slice(0, 200).replace(/\s+/g, " ");
	const keywords = extractKeywords(source, focus);
	const flashcards: FlashcardPayload[] = [
		{
			front: "What is the main idea of this passage?",
			back: summary || "Review the supplied material to restate the core concept in your own words.",
		},
		{
			front: `Name one key term related to ${focus || "this topic"}.`,
			back: keywords[0] ?? "Define the most important term mentioned in the notes.",
		},
		{
			front: "How would you apply this idea in a real example?",
			back: keywords[1] ? `Relate it to ${keywords[1]} or a practical scenario you know.` : "Describe a scenario where the concept matters.",
		},
	];

	const fillQuestions: FillPromptPayload[] = keywords.slice(0, 2).map((word) => ({
		prompt: `${capitalizeFirst(word ?? "Concept")} is central to this topic because _____.`,
		answer: word ?? "the core concept",
	}));
	if (fillQuestions.length === 0) {
		fillQuestions.push({
			prompt: "The passage suggests that ____ is the most important takeaway.",
			answer: "the main idea",
		});
	}

	const clozeText = buildClozeParagraph(source, keywords);
	const clozeTargets = keywords.slice(0, 5);

	return {
		message: "Here’s a quick warm-up based on your material. Try the cards, fill-ins, then blank the highlighted cloze words!",
		flashcards,
		fillQuestions,
		clozeText,
		clozeTargets,
	};
}

function normalizeResponse(value: unknown): ActiveRecallModelResponse {
	if (!value || typeof value !== "object") {
		return buildMockResponse("", "");
	}
	const record = value as Record<string, unknown>;
	const message = typeof record.message === "string" && record.message.trim()
		? record.message
		: "Ready to practice? Try the flashcards first.";
	const flashcards = Array.isArray(record.flashcards)
		? record.flashcards
			.map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : null))
			.filter((item): item is Record<string, unknown> => !!item)
			.map<FlashcardPayload>((item) => ({
				front: typeof item.front === "string" ? item.front : "Review this idea.",
				back: typeof item.back === "string" ? item.back : "Explain the concept in your own words.",
			}))
		: [];
	const fillQuestions = Array.isArray(record.fillQuestions)
		? record.fillQuestions
			.map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : null))
			.filter((item): item is Record<string, unknown> => !!item)
			.map<FillPromptPayload>((item) => ({
				prompt: typeof item.prompt === "string" ? item.prompt : "____ is a key idea here.",
				answer: typeof item.answer === "string" ? item.answer : "",
			}))
		: [];
	const clozeText = typeof record.clozeText === "string" && record.clozeText.trim()
		? record.clozeText
		: "Review the material above and hide the biggest ideas with blanks like _____.";
	const clozeTargets = Array.isArray(record.clozeTargets)
		? record.clozeTargets.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
		: [];

	if (flashcards.length === 0 || fillQuestions.length === 0 || clozeTargets.length === 0) {
		const fallback = buildMockResponse("", "");
		return {
			message,
			flashcards: flashcards.length === 0 ? fallback.flashcards : flashcards,
			fillQuestions: fillQuestions.length === 0 ? fallback.fillQuestions : fillQuestions,
			clozeText,
			clozeTargets: clozeTargets.length === 0 ? fallback.clozeTargets : clozeTargets,
		};
	}

	return { message, flashcards, fillQuestions, clozeText, clozeTargets };
}

function parseJsonLoose(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {}
	const fenceMatch = /```json\s*([\s\S]*?)```/i.exec(text);
	if (fenceMatch) {
		try {
			return JSON.parse(fenceMatch[1]);
		} catch {}
	}
	const first = text.indexOf("{");
	const last = text.lastIndexOf("}");
	if (first !== -1 && last !== -1 && last > first) {
		const slice = text.slice(first, last + 1);
		try {
			return JSON.parse(slice);
		} catch {}
	}
	return null;
}

function extractKeywords(source: string, focus: string): string[] {
	const combined = `${focus} ${source}`.toLowerCase();
	const words = combined
		.replace(/[^a-z0-9\s]/gi, " ")
		.split(/\s+/)
		.filter((word) => word.length > 4);
	const counts = new Map<string, number>();
	for (const word of words) {
		counts.set(word, (counts.get(word) ?? 0) + 1);
	}
	return Array.from(counts.entries())
		.sort((a, b) => b[1] - a[1])
		.slice(0, 6)
		.map(([word]) => word);
}

function buildClozeParagraph(source: string, keywords: string[]): string {
	const sentences = source
		.split(/[\.!?]/)
		.map((sentence) => sentence.trim())
		.filter(Boolean);
	const paragraph = sentences.slice(0, 3).join(". ");
	if (paragraph) return paragraph;
	return keywords.slice(0, 4).join(" ") || "Review your notes and blank the core ideas.";
}

function capitalizeFirst(value: string): string {
	if (!value) return value;
	return value.charAt(0).toUpperCase() + value.slice(1);
}
