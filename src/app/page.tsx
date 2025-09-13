"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

type McqActivity = {
  type: "mcq";
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

export default function Home() {
  const [studyInput, setStudyInput] = useState<string>("");
  const [teacherMessage, setTeacherMessage] = useState<string>("");
  const [activities, setActivities] = useState<McqActivity[]>([]);
  const [selectedOption, setSelectedOption] = useState<string>("");
  const [result, setResult] = useState<"" | "correct" | "incorrect">("");

  // localStorage persistence
  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem("studyState") : null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setStudyInput(parsed.studyInput ?? "");
        setTeacherMessage(parsed.teacherMessage ?? "");
        setActivities(parsed.activities ?? []);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload = { studyInput, teacherMessage, activities };
    window.localStorage.setItem("studyState", JSON.stringify(payload));
  }, [studyInput, teacherMessage, activities]);

  async function startStudy() {
    setResult("");
    setSelectedOption("");
    try {
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: studyInput }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      setTeacherMessage(data?.message ?? "");
      setActivities(data?.activities ?? []);
      toast.success("Study session started");
    } catch (e) {
      toast.error("Failed to start study");
    }
  }

  return (
    <div className="min-h-screen w-full p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <h1 className="text-2xl font-semibold">Study Assistant</h1>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>What do you want to study?</CardTitle>
              <CardDescription>Paste a question or topic. Keep it simple.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea value={studyInput} onChange={(e) => setStudyInput(e.target.value)} rows={10} />
              <div className="flex items-center gap-3">
                <Button onClick={startStudy}>Start</Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Teacher</CardTitle>
              <CardDescription>Guidance and next steps</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea value={teacherMessage} readOnly rows={12} />
            </CardContent>
          </Card>
        </div>

        {activities.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
              <CardDescription>Multiple-choice check-in</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activities.map((a, idx) => (
                <div key={idx} className="space-y-3">
                  <div className="font-medium">{a.question}</div>
                  <RadioGroup value={selectedOption} onValueChange={setSelectedOption}>
                    {a.options.map((opt, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <RadioGroupItem id={`opt-${i}`} value={String(i)} />
                        <Label htmlFor={`opt-${i}`}>{opt}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                  <div className="flex items-center gap-2">
                    <Button
                      onClick={() => {
                        const chosen = Number(selectedOption);
                        if (Number.isNaN(chosen)) return toast.message("Choose an option first");
                        if (chosen === a.answerIndex) {
                          setResult("correct");
                          toast.success("Nice! That's correct.");
                        } else {
                          setResult("incorrect");
                          toast.message("Good try. Want a hint or see the explanation?");
                        }
                      }}
                    >
                      Check answer
                    </Button>
                    {result === "incorrect" && (
                      <Button
                        variant="secondary"
                        onClick={() => toast.message(a.explanation)}
                      >
                        Show explanation
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
