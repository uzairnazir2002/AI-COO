"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";

import { Panel, PanelBody } from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppStore } from "@/store/appStore";

const examples = ["Why did spending change this month?", "Can I afford to hire someone?", "What should I fix first?"];

export function AskPanel() {
  const router = useRouter();
  const setQuestionToAsk = useAppStore((s) => s.setQuestionToAsk);
  const [question, setQuestion] = useState("");

  function ask(text: string) {
    if (!text.trim()) return;
    // Handed over inside the app: a question in the address would stay in the browser history.
    setQuestionToAsk(text.trim());
    router.push("/app/assistant");
  }

  return (
    <Panel>
      <PanelBody className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Sparkles className="h-4 w-4 text-primary" />
          Ask about your business
        </h2>
        <form
          className="flex gap-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            ask(question);
          }}
        >
          <Input
            aria-label="Your question"
            value={question}
            maxLength={2000}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Type a question"
          />
          <Button type="submit" size="icon" aria-label="Ask" disabled={!question.trim()} className="shrink-0">
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => ask(example)}
              className="min-h-9 rounded-full border border-border px-3 py-1.5 text-left text-xs hover:bg-muted"
            >
              {example}
            </button>
          ))}
        </div>
      </PanelBody>
    </Panel>
  );
}
