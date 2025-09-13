export function extractPlaceholders(template: string): string[] {
	const placeholderPattern = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
	const found = new Set<string>();
	let match: RegExpExecArray | null;
	while ((match = placeholderPattern.exec(template)) !== null) {
		found.add(match[1]);
	}
	return Array.from(found);
}

export function resolveTemplate(
	template: string,
	values: Record<string, string>
): string {
	return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
		const value = values?.[key];
		return value != null && value !== "" ? String(value) : `{{${key}}}`;
	});
}


