"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { idbListSessions, idbCreateSession, idbLoadMessages } from "@/lib/idb";
import Link from "next/link";

export default function ChatsPage() {
  const [sessions, setSessions] = useState<Array<{ id: string; title: string; createdAt: number; updatedAt: number }>>([]);

  useEffect(() => {
    (async () => {
      const list = await idbListSessions();
      setSessions(list);
    })();
  }, []);

  async function createChat() {
    const s = await idbCreateSession("New Chat");
    localStorage.setItem("activeSessionId", s.id);
    setSessions(await idbListSessions());
  }

  return (
    <div className="min-h-screen w-full p-6 md:p-10">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-semibold">Past chats</h1>
          <div className="flex items-center gap-2">
            <Button onClick={createChat}>New chat</Button>
            <Link href="/" className="text-sm underline">Back to chat</Link>
          </div>
        </div>

        {sessions.length === 0 && (
          <div className="text-sm text-muted-foreground">No past chats yet.</div>
        )}

        <div className="space-y-2">
          {sessions.map((s) => (
            <SessionRow key={s.id} id={s.id} title={s.title} updatedAt={s.updatedAt} />
          ))}
        </div>
      </div>
    </div>
  );
}

function SessionRow({ id, title, updatedAt }: { id: string; title: string; updatedAt: number }) {
  const [preview, setPreview] = useState<string>("");

  useEffect(() => {
    (async () => {
      const msgs = await idbLoadMessages(id);
      const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
      setPreview(lastAssistant?.content?.slice(0, 120) || "");
    })();
  }, [id]);

  return (
    <Link
      href="/"
      onClick={() => localStorage.setItem("activeSessionId", id)}
      className="block border rounded-lg p-3 hover:bg-muted"
      title={new Date(updatedAt).toLocaleString()}
    >
      <div className="text-sm font-medium">{title}</div>
      {preview && <div className="text-xs text-muted-foreground mt-1 line-clamp-2">{preview}</div>}
    </Link>
  );
}


