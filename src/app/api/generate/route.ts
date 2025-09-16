import { NextRequest } from "next/server";

type OptionsState = {
	tone: { friendly: boolean; professional: boolean; concise: boolean };
	addons: { greeting: boolean; signoff: boolean; summary: boolean };
	constraints: { max150: boolean; noEmojis: boolean; activeVoice: boolean };
};

function simpleMockGenerate(
	filled: string,
	options: OptionsState,
	count: number
): Array<{ id: number; text: string }> {
	const tones: Array<keyof OptionsState["tone"]> = [
		"friendly",
		"professional",
		"concise",
	];
	const activeTones = tones.filter((t) => options.tone[t]);
	const versions: Array<{ id: number; text: string }> = [];
	for (let i = 1; i <= count; i++) {
		const tone = activeTones[(i - 1) % Math.max(activeTones.length, 1)] ?? "friendly";
		let text = filled;
		if (options.addons.summary) {
			text = `Summary: A message regarding the provided template.\n\n${text}`;
		}
		if (options.addons.greeting) {
			text = `${tone === "professional" ? "Hello" : tone === "concise" ? "Hi" : "Hey"},\n\n${text}`;
		}
		if (options.addons.signoff) {
			text = `${text}\n\n${tone === "professional" ? "Regards," : "Thanks,"}\nAutoGen`;
		}
		if (options.constraints.noEmojis) {
			text = text.replace(/[\u{1F300}-\u{1FAFF}]/gu, "");
		}
		if (options.constraints.max150) {
			const words = text.split(/\s+/);
			if (words.length > 150) text = words.slice(0, 150).join(" ") + " …";
		}
		versions.push({ id: i, text });
	}
	return versions;
}

export async function POST(req: NextRequest) {
	const { template, values, options, versionCount } = await req.json();
	const count = Math.max(1, Math.min(10, Number(versionCount) || 1));

	// If OPENAI_API_KEY present, you can wire real LLM here (left mocked for now)
	// const apiKey = process.env.OPENAI_API_KEY as string | undefined;
	// if (apiKey) { ... }

	// Resolve placeholders simply client-side before mock variations
	const filled = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => values?.[k] ?? "");
	const versions = simpleMockGenerate(filled, options, count);

	return new Response(JSON.stringify({ versions }), {
		headers: { "Content-Type": "application/json" },
		status: 200,
	});
}


