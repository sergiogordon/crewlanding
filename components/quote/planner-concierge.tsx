"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Leaf, Loader2 } from "lucide-react";
import { useEveAgent } from "eve/react";
import { Button } from "@/components/ui/button";
import { DesignerReply } from "./designer-reply";
import { Textarea } from "@/components/ui/textarea";
import { plannerBrief, plannerFoundation, plannerQuestion, PLANNER_SUMMARY_MAX, PLANNER_TURN_MAX } from "@/lib/planner-brief";

type Turn = { role: "designer" | "you"; text: string };
type Pending = { at: number; notes: string[]; timer: ReturnType<typeof setTimeout> };

export function PlannerConcierge({ id, services, photos, onBrief, onBlocked }: {
  id: string;
  services: string[];
  photos: number;
  onBrief: (brief: string) => void;
  onBlocked: (blocked: boolean) => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useRef<Pending | null>(null);
  const offline = useRef(false);
  const token = useRef<{ value: string; at: number } | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const getToken = useCallback(async () => {
    const cached = token.current;
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
    const res = await fetch("/api/concierge/token", { method: "POST", signal: AbortSignal.timeout(6_000) });
    if (!res.ok) throw new Error("Designer unavailable");
    const response = (await res.json()) as { token?: string };
    if (!response.token) throw new Error("Designer unavailable");
    token.current = { value: response.token, at: Date.now() };
    return response.token;
  }, []);
  const agent = useEveAgent({ auth: { bearer: getToken } });
  const brief = plannerBrief(notes, summary);
  const foundation = plannerFoundation(notes);

  useEffect(() => onBrief(brief), [brief, onBrief]);
  useEffect(() => onBlocked(busy || Boolean(draft.trim())), [busy, draft, onBlocked]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, busy]);
  useEffect(() => () => {
    if (current.current) clearTimeout(current.current.timer);
    current.current = null;
  }, []);

  const settle = useCallback((run: Pending, reply: string, outline = "") => {
    if (current.current !== run) return;
    clearTimeout(run.timer);
    current.current = null;
    setBusy(false);
    setSummary(outline);
    setTurns((value) => [...value, { role: "designer", text: reply }]);
  }, []);

  const fallback = useCallback((run: Pending) => {
    if (current.current !== run) return;
    offline.current = true;
    settle(run, plannerQuestion(run.notes));
  }, [settle]);

  useEffect(() => {
    const run = current.current;
    if (!run) return;
    if (agent.error) { fallback(run); return; }
    if (agent.status !== "idle") return;
    const messages = agent.messages.slice(run.at).filter((message) => message.role === "assistant");
    let outline = "";
    const words: string[] = [];
    for (const message of messages) for (const part of message.parts) {
      if (part.type === "text" && part.state !== "streaming" && part.text.trim()) words.push(part.text.trim());
      if (part.type === "tool" && part.name === "update_project_brief" && part.state === "completed") {
        const output = part.output as { brief?: unknown };
        if (typeof output?.brief === "string") outline = output.brief.slice(0, PLANNER_SUMMARY_MAX);
      }
    }
    if (words.length || outline) settle(run, words.join("\n\n").slice(0, 1000) || plannerQuestion(run.notes), outline);
  }, [agent.error, agent.messages, agent.status, fallback, settle]);

  async function send(raw = draft) {
    const text = raw.trim();
    if (!text || current.current) return;
    const nextNotes = [...notes, text];
    setNotes(nextNotes);
    setSummary("");
    setDraft("");
    setTurns((value) => [...value, { role: "you", text }]);
    const run: Pending = {
      at: agent.messages.length, notes: nextNotes,
      timer: setTimeout(() => {
        if (current.current !== run) return;
        fallback(run);
        void Promise.resolve(agent.cancel()).catch(() => undefined);
      }, 15_000),
    };
    current.current = run;
    setBusy(true);
    if (offline.current) { fallback(run); return; }
    try {
      await getToken();
      if (current.current !== run) return;
      await agent.send(text, { clientContext: {
        surface: "landscape project planner", selectedServices: services, photoCount: photos,
        nextFoundationalQuestion: plannerFoundation(nextNotes)?.question ?? null,
      } });
    } catch {
      fallback(run);
    }
  }

  return (
    <section aria-label="Designer concierge" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-3 border-b bg-brand-soft/55 px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground"><Leaf className="size-4" aria-hidden /></span>
        <div>
          <h4 className="font-semibold">Designer concierge</h4>
          <p className="text-xs text-muted-foreground">Talk through what you want to change. Your answers guide your concept and estimate.</p>
        </div>
      </div>
      <div ref={log} role="log" aria-label="Design conversation" className="max-h-64 min-h-20 space-y-3 overflow-y-auto px-4 py-3 text-sm">
        <p className="mr-5 rounded-lg bg-secondary px-3 py-2.5">{plannerQuestion([])}</p>
        {turns.map((turn, i) => (
          <div key={i} className={turn.role === "you" ? "ml-5 break-words rounded-lg bg-brand-soft/80 px-3 py-2.5" : "mr-5 break-words rounded-lg bg-secondary px-3 py-2.5"}>
            <span className="sr-only">{turn.role === "you" ? "You: " : "Designer: "}</span>
            {turn.role === "designer" ? <DesignerReply text={turn.text} /> : <p className="whitespace-pre-line">{turn.text}</p>}
          </div>
        ))}
        {busy && <p aria-live="polite" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden /> The designer is thinking…</p>}
      </div>
      <div className="border-t px-4 py-3">
        {!busy && foundation && (
          <div className="mb-3">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">{foundation.label}</p>
            <div className="flex flex-wrap gap-1.5">
            {foundation.answers.map((answer) => (
              <Button key={answer.label} type="button" size="sm" variant="outline" className="h-auto min-h-8 whitespace-normal px-2.5 text-xs"
                onClick={() => void send(answer.text).finally(() => input.current?.focus({ preventScroll: true }))} disabled={Boolean(draft.trim())}>{answer.label}</Button>
            ))}
            </div>
          </div>
        )}
        <label htmlFor={id} className="sr-only">Message the designer</label>
        <div className="flex items-end gap-2">
          <Textarea ref={input} rows={2} id={id} value={draft} maxLength={PLANNER_TURN_MAX} placeholder="Tell the designer what you’re picturing…" onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void send();
            }} />
          <Button type="button" variant="brand" size="icon" onClick={() => void send().finally(() => input.current?.focus({ preventScroll: true }))} disabled={busy || !draft.trim()} aria-label="Send to designer">
            <ArrowUp aria-hidden />
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Chat is optional. Keep contact details in the fields below.</p>
      </div>
    </section>
  );
}
