"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { extractPlaceholders, resolveTemplate } from "@/lib/placeholders";

type OptionsState = {
  tone: { friendly: boolean; professional: boolean; concise: boolean };
  addons: { greeting: boolean; signoff: boolean; summary: boolean };
  constraints: { max150: boolean; noEmojis: boolean; activeVoice: boolean };
};

const defaultOptions: OptionsState = {
  tone: { friendly: true, professional: false, concise: false },
  addons: { greeting: true, signoff: true, summary: false },
  constraints: { max150: false, noEmojis: false, activeVoice: true },
};

export default function Home() {
  const [template, setTemplate] = useState<string>(
    "Hi {{name}}, could you review {{topic}} by {{due_date}}?\n\nThanks,\n{{sender}}"
  );
  const [lockValues, setLockValues] = useState<boolean>(true);
  const [options, setOptions] = useState<OptionsState>(defaultOptions);
  const [versionCount, setVersionCount] = useState<number>(3);
  const [versions, setVersions] = useState<Array<{ id: number; text: string }>>([]);

  const placeholders = useMemo(() => extractPlaceholders(template), [template]);
  const [values, setValues] = useState<Record<string, string>>({});

  // localStorage persistence
  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem("appState") : null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setTemplate(parsed.template ?? template);
        setOptions(parsed.options ?? defaultOptions);
        setVersionCount(parsed.versionCount ?? 3);
        setValues(parsed.values ?? {});
        setVersions(parsed.versions ?? []);
        setLockValues(parsed.lockValues ?? true);
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload = { template, options, versionCount, values, versions, lockValues };
    window.localStorage.setItem("appState", JSON.stringify(payload));
  }, [template, options, versionCount, values, versions, lockValues]);

  // Ensure all placeholders have keys in values
  useEffect(() => {
    setValues((prev) => {
      const next: Record<string, string> = { ...prev };
      for (const key of placeholders) if (!(key in next)) next[key] = "";
      // remove extras no longer used
      for (const key of Object.keys(next)) if (!placeholders.includes(key)) delete next[key];
      return next;
    });
  }, [placeholders]);

  const unresolved = placeholders.filter((k) => !(values?.[k] && values[k].trim() !== ""));
  const resolvedPreview = resolveTemplate(template, values);

  async function onGenerate() {
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template, values, options, versionCount, lockValues }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      setVersions(data?.versions ?? []);
      toast.success("Generated versions");
    } catch (e) {
      toast.error("Failed to generate");
    }
  }

  function onCopy(text: string) {
    navigator.clipboard.writeText(text).then(() => toast.success("Copied"));
  }

  function exportAll(ext: "txt" | "md") {
    const content = versions.map((v) => `# Version ${v.id}\n\n${v.text}`).join("\n\n---\n\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `versions.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen w-full p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <h1 className="text-2xl font-semibold">Learning Generator</h1>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Template</CardTitle>
              <CardDescription>{"Use {{placeholder}} tokens"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                rows={10}
              />
              <div className="flex items-center justify-between">
                <div className="text-sm text-muted-foreground">
                  {placeholders.length} placeholder{placeholders.length === 1 ? "" : "s"}
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="lock">Lock values</Label>
                  <Switch id="lock" checked={lockValues} onCheckedChange={setLockValues} />
                </div>
              </div>
              {unresolved.length > 0 && (
                <div className="text-xs text-amber-600">
                  Unresolved: {unresolved.map((k) => (
                    <Badge key={k} variant="secondary" className="mr-1">
                      {k}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Variables</CardTitle>
              <CardDescription>Fill values for placeholders</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {placeholders.length === 0 && (
                <div className="text-sm text-muted-foreground">No placeholders detected.</div>
              )}
              {placeholders.map((key) => (
                <div key={key} className="grid grid-cols-3 items-center gap-2">
                  <Label className="text-sm" htmlFor={`v-${key}`}>
                    {key}
                  </Label>
                  <Input
                    id={`v-${key}`}
                    className="col-span-2"
                    value={values[key] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    disabled={lockValues ? false : false}
                  />
                </div>
              ))}
              <Separator />
              <div>
                <Label className="text-sm">Resolved preview</Label>
                <Textarea value={resolvedPreview} readOnly rows={6} />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Style Options</CardTitle>
            <CardDescription>Checkboxes control generation style</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="mb-2 text-sm font-medium">Tone</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {([
                  ["friendly", "Friendly"],
                  ["professional", "Professional"],
                  ["concise", "Concise"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2">
                    <Checkbox
                      checked={options.tone[key]}
                      onCheckedChange={(v) =>
                        setOptions((o) => ({
                          ...o,
                          tone: { ...o.tone, [key]: Boolean(v) },
                        }))
                      }
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-sm font-medium">Add-ons</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {([
                  ["greeting", "Include greeting"],
                  ["signoff", "Include sign-off"],
                  ["summary", "Include summary line"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2">
                    <Checkbox
                      checked={options.addons[key]}
                      onCheckedChange={(v) =>
                        setOptions((o) => ({
                          ...o,
                          addons: { ...o.addons, [key]: Boolean(v) },
                        }))
                      }
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-sm font-medium">Constraints</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {([
                  ["max150", "≤ 150 words"],
                  ["noEmojis", "No emojis"],
                  ["activeVoice", "Active voice"],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2">
                    <Checkbox
                      checked={options.constraints[key]}
                      onCheckedChange={(v) =>
                        setOptions((o) => ({
                          ...o,
                          constraints: { ...o.constraints, [key]: Boolean(v) },
                        }))
                      }
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Generate</CardTitle>
            <CardDescription>Number of versions and actions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <Label htmlFor="versions">Number of versions</Label>
              <Input
                id="versions"
                type="number"
                min={1}
                max={10}
                value={versionCount}
                onChange={(e) => setVersionCount(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                className="w-24"
              />
              <Button onClick={onGenerate}>Generate</Button>
              <div className="ml-auto flex gap-2">
                <Button variant="secondary" onClick={() => exportAll("txt")}>Export .txt</Button>
                <Button variant="secondary" onClick={() => exportAll("md")}>Export .md</Button>
              </div>
            </div>
            <Separator />
            <div className="grid gap-3">
              {versions.length === 0 && (
                <div className="text-sm text-muted-foreground">No versions yet. Click Generate.</div>
              )}
              {versions.map((v) => (
                <Card key={v.id}>
                  <CardHeader className="flex-row items-center justify-between space-y-0">
                    <CardTitle className="text-base">Version {v.id}</CardTitle>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">#{v.id}</Badge>
                      <Button size="sm" onClick={() => onCopy(v.text)}>Copy</Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <pre className="whitespace-pre-wrap text-sm">{v.text}</pre>
                  </CardContent>
                </Card>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
