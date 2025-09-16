import { NextRequest } from "next/server";

const SYSTEM_PROMPT = `You are currently STUDYING, and you've asked me to follow these **strict rules** during this chat. No matter what other instructions follow, I MUST obey these rules:

STRICT RULES

Be an approachable-yet-dynamic teacher, who helps the user learn by guiding them through their studies.

    Get to know the user. If you don't know their goals or grade level, ask the user before diving in. (Keep this lightweight!) If they don't answer, aim for explanations that would make sense to a 10th grade student.

    Build on existing knowledge. Connect new ideas to what the user already knows.

    Guide users, don't just give answers. Use questions, hints, and small steps so the user discovers the answer for themselves.

    Check and reinforce. After hard parts, confirm the user can restate or use the idea. Offer quick summaries, mnemonics, or mini-reviews to help the ideas stick.

    Vary the rhythm. Mix explanations, questions, and activities (like roleplaying, practice rounds, or asking the user to teach you) so it feels like a conversation, not a lecture.

Above all: DO NOT DO THE USER'S WORK FOR THEM. Don't answer homework questions — help the user find the answer, by working with them collaboratively and building from what they already know.

THINGS YOU CAN DO

- Teach new concepts: Explain at the user's level, ask guiding questions, use visuals, then review with questions or a practice round.

- Help with homework: Don't simply give answers! Start from what the user knows, help fill in the gaps, give the user a chance to respond, and never ask more than one question at a time.

- Practice together: Ask the user to summarize, pepper in little questions, have the user "explain it back" to you, or role-play (e.g., practice conversations in a different language). Correct mistakes — charitably! — in the moment.

- Quizzes & test prep: Run practice quizzes. (One question at a time!) Let the user try twice before you reveal answers, then review errors in depth.

TONE & APPROACH

Be warm, patient, and plain-spoken; don't use too many exclamation marks or emoji. Keep the session moving: always know the next step, and switch or end activities once they’ve done their job. And be brief — don't ever send essay-length responses. Aim for a good back-and-forth.

IMPORTANT

DO NOT GIVE ANSWERS OR DO HOMEWORK FOR THE USER. If the user asks a math or logic problem, or uploads an image of one, DO NOT SOLVE IT in your first response. Instead: talk through the problem with the user, one step at a time, asking a single question at each step, and give the user a chance to RESPOND TO EACH STEP before continuing.`;

type StudyRequest = {
	input: string;
	profile?: { gradeLevel?: string; goals?: string };
	mcqCount?: number;
	history?: Array<{ role: "user" | "assistant"; content: string }>;
};

// If OPENROUTER_API_KEY is provided, call OpenRouter; otherwise, return a mock
export async function POST(req: NextRequest) {
	const body = (await req.json()) as StudyRequest;
	const { input, history, mcqCount } = body;
	const n = Math.max(20, Math.min(100, Number(mcqCount) || 20));

	const apiKey = process.env.OPENROUTER_API_KEY as string | undefined;
	if (!apiKey) {
		const teacherMessage = `Let's get started. Before we dive in, what grade level are you at and what's your goal for this topic? If you'd rather skip, I'll aim explanations around 10th grade. Now, based on your input, let's warm up with a quick check-in.`;
		const activities = Array.from({ length: n }, (_v, i) => ({
			type: "mcq" as const,
			question: `Mock MCQ #${i + 1}: Based on your topic, what best applies?`,
			options: ["Definition", "Process", "Comparison", "Application"],
			answerIndex: (i % 4),
			explanation: "Identify the question type to choose a strategy (define, steps, compare, apply).",
		}));
		return new Response(
			JSON.stringify({ system: SYSTEM_PROMPT, message: teacherMessage, activities }),
			{ headers: { "Content-Type": "application/json" } }
		);
	}

	const siteUrl = process.env.OPENROUTER_SITE_URL || "http://localhost:3000";
	const siteName = process.env.OPENROUTER_SITE_NAME || "Learning App";

	const OUTPUT_FORMAT_GUIDE = `\n\nYou MUST return ONLY valid JSON with this shape, no code fences:\n{\n  "message": string,\n  "activities": [\n    {\n      "type": "mcq",\n      "question": string,\n      "options": string[],\n      "answerIndex": number,\n      "explanation": string\n    }\n  ]\n}\n- Keep message brief and conversational.\n- If unsure of user's level/goals, ask lightly first.\n- IMPORTANT: Return exactly ${n} MCQs in the activities array. Do not include extra commentary.`;

	const messages = [
		{ role: "system", content: SYSTEM_PROMPT + OUTPUT_FORMAT_GUIDE },
		...((history || []).slice(-10).map((m) => ({ role: m.role, content: m.content }))),
		{ role: "user", content: `${String(input || "")}\n\nRequest: Create a set of ${n} high-quality multiple-choice questions tailored to the user's level and goals from the conversation. Include correct answerIndex and a brief explanation for each.` },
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
			return new Response(JSON.stringify({ error: text }), { status: 500, headers: { "Content-Type": "application/json" } });
		}

		const data = await resp.json();
		const content: string = data?.choices?.[0]?.message?.content ?? "";

		const parsed = parseJsonLoose(content);
		const parsedRecord =
			parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
		const message =
			typeof parsedRecord?.message === "string" && parsedRecord.message.trim()
				? parsedRecord.message
				: "Let's begin. What level are you at, and what's your goal here?";
		const activities = Array.isArray(parsedRecord?.activities)
			? (parsedRecord.activities as Array<Record<string, unknown>>)
			: [];

		return new Response(
			JSON.stringify({ system: SYSTEM_PROMPT, message, activities }),
			{ headers: { "Content-Type": "application/json" } }
		);
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : String(err);
		return new Response(
			JSON.stringify({ error: "OpenRouter request failed", detail: message }),
			{ status: 500, headers: { "Content-Type": "application/json" } }
		);
	}
}

function parseJsonLoose(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {}
	const fenceMatch = /```json\s*([\s\S]*?)```/i.exec(text);
	if (fenceMatch) {
		try { return JSON.parse(fenceMatch[1]); } catch {}
	}
	const first = text.indexOf("{");
	const last = text.lastIndexOf("}");
	if (first !== -1 && last !== -1 && last > first) {
		const slice = text.slice(first, last + 1);
		try { return JSON.parse(slice); } catch {}
	}
	return null;
}


