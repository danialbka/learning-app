"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { idbLoadMessages, idbSaveMessages, idbListSessions, idbCreateSession, idbUpdateSession } from "@/lib/idb";
import type { IDBMessage } from "@/lib/idb";
import Link from "next/link";
import { ActiveRecallSection } from "@/components/active-recall";

type McqActivity = {
  type: "mcq";
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

type ChatMessage = Omit<IDBMessage, "activities"> & {
  activities?: McqActivity[];
};

type AutoMaterialPayload = {
  text: string;
  trigger: number;
};

export default function Home() {
  const [input, setInput] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [autoMaterial, setAutoMaterial] = useState<AutoMaterialPayload | null>(null);
  const [mcqSelections, setMcqSelections] = useState<Record<string, { selected: string; result: "" | "correct" | "incorrect" }>>({});
  const endRef = useRef<HTMLDivElement | null>(null);
  const [sessionId, setSessionId] = useState<string>("");

  // localStorage persistence
  useEffect(() => {
    (async () => {
      // Load sessions list
      try {
        const listSessions = await idbListSessions();
        let sid = listSessions?.[0]?.id || "";
        const stored = typeof window !== "undefined" ? localStorage.getItem("activeSessionId") : null;
        if (stored) sid = stored;
        if (!sid) {
          const s = await idbCreateSession("New Chat");
          sid = s.id;
        }
        setSessionId(sid);
      } catch {}

      // Load from IndexedDB first; fall back to localStorage once
      try {
        const idb = await idbLoadMessages((await idbListSessions())?.[0]?.id);
        if (idb && idb.length > 0) {
          setMessages(idb);
          return;
        }
      } catch {}
      const saved = typeof window !== "undefined" ? window.localStorage.getItem("chatState") : null;
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setMessages(parsed.messages ?? []);
        } catch {}
      }
    })();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload = { messages };
    window.localStorage.setItem("chatState", JSON.stringify(payload));
    // Persist to IndexedDB
    try {
      if (sessionId) {
        const persistableMessages: IDBMessage[] = messages.map((msg) => ({
          ...msg,
          activities: msg.activities?.map((activity) => ({ ...activity })) as Array<Record<string, unknown>> | undefined,
        }));
        void idbSaveMessages(sessionId, persistableMessages);
        if (messages.length > 0) {
          void idbUpdateSession(sessionId, { updatedAt: Date.now(), title: deriveTitle(messages) });
        }
      }
    } catch {}
  }, [messages, sessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage() {
    const content = input.trim();
    if (!content) return;
    const userMsg: ChatMessage = { id: `${Date.now()}-u`, role: "user", content };
    setMessages((m) => [...m, userMsg]);
    if (shouldAutoPopulateFromInput(content)) {
      setAutoMaterial({ text: content, trigger: Date.now() + Math.random() });
    }
    setInput("");
    try {
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: content, history: messages.slice(-10) }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      const assistantMsg: ChatMessage = {
        id: `${Date.now()}-a`,
        role: "assistant",
        content: data?.message ?? "",
        activities: data?.activities ?? [],
      };
      setMessages((m) => [...m, assistantMsg]);
      toast.success("Assistant responded");
    } catch {
      toast.error("Failed to send message");
    }
  }

  async function requestManyMcqs() {
    try {
      const res = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: "Generate multiple MCQs for our topic.", history: messages.slice(-10), mcqCount: 20 }),
      });
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      const assistantMsg: ChatMessage = {
        id: `${Date.now()}-a`,
        role: "assistant",
        content: data?.message ?? "",
        activities: data?.activities ?? [],
      };
      setMessages((m) => [...m, assistantMsg]);
      toast.success("Generated MCQs");
    } catch {
      toast.error("Failed to generate MCQs");
    }
  }

  return (
    <div className="min-h-screen w-full p-6 md:p-10">
      <div className="mx-auto max-w-5xl grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4">
        <div className="md:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-2xl font-semibold">Study Assistant</h1>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  const s = await idbCreateSession("New Chat");
                  setSessionId(s.id);
                  setMessages([]);
                  setMcqSelections({});
                  localStorage.setItem("activeSessionId", s.id);
                }}
              >
                New chat
              </Button>
              <Link href="/chats" className="text-sm underline">Past chats</Link>
            </div>
          </div>
          

        <div className="h-[70vh] w-full overflow-y-auto border rounded-lg p-4 space-y-4 bg-background">
          {messages.length === 0 && (
            <div className="text-sm text-muted-foreground">Start the conversation below.</div>
          )}

          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2 whitespace-pre-wrap text-sm ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-muted text-foreground"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form
          className="mt-4 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or paste study material..."
          />
          <Button type="submit">Send</Button>
          <Button type="button" variant="secondary" onClick={requestManyMcqs}>20 MCQs</Button>
        </form>
        </div>
      </div>
      {
        // Activities section: render latest assistant MCQs below the chat
      }
      <ActivitiesPanel messages={messages} mcqSelections={mcqSelections} setMcqSelections={setMcqSelections} />
      <ActiveRecallSection autoMaterial={autoMaterial} />
    </div>
  );
}

function ActivitiesPanel({
  messages,
  mcqSelections,
  setMcqSelections,
}: {
  messages: Array<{
    id: string;
    role: "user" | "assistant";
    activities?: McqActivity[];
  }>;
  mcqSelections: Record<string, { selected: string; result: "" | "correct" | "incorrect" }>;
  setMcqSelections: React.Dispatch<
    React.SetStateAction<Record<string, { selected: string; result: "" | "correct" | "incorrect" }>>
  >;
}) {
  const latest = useMemo(
    () => [...messages].reverse().find((m) => m.role === "assistant" && m.activities && m.activities.length > 0),
    [messages]
  );
  const activities = latest?.activities ?? [];
  if (activities.length === 0) return null;

  return (
    <div className="mx-auto max-w-3xl mt-6 border rounded-lg p-4">
      <div className="mb-2">
        <div className="text-base font-semibold">Activities</div>
        <div className="text-sm text-muted-foreground">Multiple-choice check-in</div>
      </div>
      <div className="space-y-4">
        {activities.map((a, idx) => {
          const key = `${latest!.id}-${idx}`;
          const sel = mcqSelections[key]?.selected ?? "";
          const res = mcqSelections[key]?.result ?? "";
          return (
            <div key={key} className="space-y-2">
              <div className="font-medium">{a.question}</div>
              <RadioGroup
                value={sel}
                onValueChange={(v) =>
                  setMcqSelections((m) => ({
                    ...m,
                    [key]: { selected: v, result: "" },
                  }))
                }
              >
                {a.options.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <RadioGroupItem id={`${key}-opt-${i}`} value={String(i)} />
                    <Label htmlFor={`${key}-opt-${i}`}>{opt}</Label>
                  </div>
                ))}
              </RadioGroup>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const chosen = Number(sel);
                    if (Number.isNaN(chosen)) return toast.message("Choose an option first");
                    const isCorrect = chosen === a.answerIndex;
                    setMcqSelections((m) => ({
                      ...m,
                      [key]: { selected: String(chosen), result: isCorrect ? "correct" : "incorrect" },
                    }));
                    if (isCorrect) toast.success("Nice! That's correct.");
                    else toast.error("Not quite. Want a hint or see the explanation?");
                  }}
                >
                  Check answer
                </Button>
                {res === "incorrect" && (
                  <Button size="sm" variant="secondary" onClick={() => toast.message(a.explanation)}>
                    Show explanation
                  </Button>
                )}
              </div>
              {res === "correct" && (
                <div className="text-sm font-medium text-green-600">Nice! That&apos;s correct.</div>
              )}
              {res === "incorrect" && (
                <div className="text-sm font-medium text-red-600">Not quite. Try again or view the explanation.</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function deriveTitle(messages: { role: string; content: string }[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser || !firstUser.content) return "New Chat";
  const text = firstUser.content.trim().replace(/\s+/g, " ");
  return text.length > 48 ? text.slice(0, 45) + "…" : text;
}

function shouldAutoPopulateFromInput(text: string): boolean {
  const normalized = text.trim();
  if (normalized.length < 80) return false;
  const wordCount = normalized.split(/\s+/).filter(Boolean).length;
  if (wordCount >= 30) return true;
  const newlineCount = (normalized.match(/\n/g) ?? []).length;
  return newlineCount > 0;
}
