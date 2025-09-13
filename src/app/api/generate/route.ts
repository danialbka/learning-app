import { NextRequest } from "next/server";

type OptionsState = {
	tone: { friendly: boolean; professional: boolean; concise: boolean };
	addons: { greeting: boolean; signoff: boolean; summary: boolean };
	constraints: { max150: boolean; noEmojis: boolean; activeVoice: boolean };
};

function buildPrompt(params: {
	template: string;
	values: Record<string, string>;
	options: OptionsState;
	versionCount: number;
}) {
	const { template, values, options, versionCount } = params;
	return {
		system: `You are an assistant that generates multiple high-quality text variants from a base template with {{placeholders}}. Respect all instructions. Never invent private data. Follow constraints strictly. Return valid JSON only.`,
		user: `TASK
You will generate multiple versions of a message based on:
1) A base template with {{placeholders}}
2) Filled values for those placeholders
3) Checkbox-style options (tone, add-ons, constraints)
4) A requested number of versions

INPUTS
- Base template (with placeholders):\n${template}

- Placeholder values as JSON (keys match {{placeholders}}):\n${JSON.stringify(values, null, 2)}

- Style options and constraints as JSON:\n${JSON.stringify(options, null, 2)}

- Number of distinct versions to generate (integer 1–10):\n${versionCount}

REQUIREMENTS
- Use the filled values to resolve all placeholders.
- Honor the tone options. If multiple tones are selected, diversify across versions.
- Apply add-ons:\n  - If "greeting" is true, include an appropriate greeting.\n  - If "signoff" is true, include a closing/sign-off.\n  - If "summary" is true, prepend a one-sentence summary.
- Apply constraints:\n  - If "max150" is true, keep each version ≤ 150 words.\n  - If "noEmojis" is true, do not include emojis.\n  - If "activeVoice" is true, prefer active voice.
- Ensure each version is meaningfully different in phrasing/structure.
- Keep facts consistent with the provided values and do not invent details.
- If any placeholder is missing a value, omit that line or rewrite gracefully.

OUTPUT FORMAT (must be valid JSON)
{
  "meta": {
    "word_limit_applied": true,
    "tones_used": ["friendly","professional","concise"]
  },
  "versions": [
    {"id": 1, "text": "..." },
    {"id": 2, "text": "..." }
  ]
}`,
	};
}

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


