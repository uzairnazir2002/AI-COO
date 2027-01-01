"use client";

import { type FormEvent, useEffect, useRef } from "react";

import { AnswerSources } from "@/components/ai/answer-sources";
import { PromptSuggestions } from "@/components/ai/prompt-suggestions";
import { SuggestedAction } from "@/components/ai/suggested-action";
import { Panel, PanelBody, PanelHeader } from "@/components/layout/panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AiChatMessage, AiChatStatus } from "@/lib/api/schemas";
import { cn } from "@/lib/utils/cn";
import { formatRange } from "@/lib/utils/date-range";
import type { AiChatSession } from "@/types/domain";

function privacyNote(status: AiChatStatus): string {
  if (status.services.length === 0) {
    return "No AI service is connected, so answers are simple sentences made from your data. Nothing leaves this app.";
  }
  const note = `Your question and the figures needed to answer it are sent to ${status.services.join(" or ")}.`;
  return status.google_may_use_data
    ? `${note} Google may use them to improve its products, so leave out personal details.`
    : note;
}

function AssistantMessage({
  message,
  canAct,
  decidingId,
  onDecide,
}: {
  message: AiChatMessage;
  canAct: boolean;
  decidingId: string | null;
  onDecide: (id: string, approve: boolean) => void;
}) {
  return (
    <div className="flex justify-start" data-testid="ai-chat-assistant-message">
      <div className="w-full max-w-[95%] rounded-2xl border border-border/70 bg-background px-3 py-2 text-sm md:max-w-[85%]">
        <p className="whitespace-pre-wrap break-words leading-relaxed">{message.content}</p>
        {message.grounding_violations.length > 0 ? (
          <p role="note" className="mt-2 rounded-lg border border-warning/35 bg-warning/10 px-2 py-1 text-xs">
            Check these figures yourself. They were not found in your data: {message.grounding_violations.join(", ")}
          </p>
        ) : null}
        {message.actions.map((action) => (
          <SuggestedAction
            key={action.id}
            action={action}
            canAct={canAct}
            pending={decidingId !== null}
            onDecide={(approve) => onDecide(action.id, approve)}
          />
        ))}
        <AnswerSources sources={message.sources} />
        <div className="mt-2">
          <Badge variant="secondary">{message.fallback_used ? "Not written by AI" : "Written by AI"}</Badge>
        </div>
      </div>
    </div>
  );
}

function UserMessage({ content }: { content: string }) {
  return (
    <div className="flex justify-end" data-testid="ai-chat-user-message">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground">
        {content}
      </p>
    </div>
  );
}

export function AssistantWorkspaceContainer({
  sessionsLoading,
  sessionsData,
  activeSessionId,
  onSessionSelect,
  sessionTitle,
  detailLoading,
  messages,
  pendingQuestion,
  messageInput,
  onMessageInputChange,
  onSend,
  busy,
  rangeFrom,
  rangeTo,
  status,
  canAct,
  decidingId,
  onDecide,
  suggestedPrompts,
  onUsePrompt,
}: {
  sessionsLoading: boolean;
  sessionsData: AiChatSession[];
  activeSessionId: string | null;
  onSessionSelect: (id: string) => void;
  sessionTitle: string;
  detailLoading: boolean;
  messages: AiChatMessage[];
  pendingQuestion: string | null;
  messageInput: string;
  onMessageInputChange: (value: string) => void;
  onSend: (event?: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  rangeFrom: string;
  rangeTo: string;
  status: AiChatStatus | undefined;
  canAct: boolean;
  decidingId: string | null;
  onDecide: (id: string, approve: boolean) => void;
  suggestedPrompts: string[];
  onUsePrompt: (prompt: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const empty = messages.length === 0 && pendingQuestion === null;
  const usedUp = status?.questions_left === 0;
  const lastMessageId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastMessageId, pendingQuestion]);

  return (
    <section className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <Panel className="order-2 lg:order-1">
        <PanelHeader>
          <h2 className="text-base font-semibold">Your chats</h2>
        </PanelHeader>
        <PanelBody className="max-h-[60vh] space-y-2 overflow-y-auto">
          {sessionsLoading ? <p className="text-sm text-muted-foreground">Loading chats...</p> : null}
          {!sessionsLoading && sessionsData.length === 0 ? (
            <p className="text-sm text-muted-foreground">No chats yet. Ask your first question.</p>
          ) : null}
          {sessionsData.map((session) => (
            <button
              key={session.id}
              type="button"
              data-testid="ai-chat-session-item"
              aria-current={activeSessionId === session.id}
              disabled={busy}
              className={cn(
                "w-full rounded-2xl border px-3 py-2 text-left",
                activeSessionId === session.id ? "border-primary/60 bg-primary/10" : "border-border/70 hover:bg-muted",
              )}
              onClick={() => onSessionSelect(session.id)}
            >
              <p className="line-clamp-2 text-sm font-medium">{session.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{new Date(session.last_activity_at).toLocaleString()}</p>
            </button>
          ))}
        </PanelBody>
      </Panel>

      <Panel className="order-1 lg:order-2">
        <PanelHeader>
          <h2 className="line-clamp-1 text-base font-semibold">{sessionTitle}</h2>
        </PanelHeader>
        <PanelBody className="space-y-4">
          {detailLoading ? <p className="text-sm text-muted-foreground">Loading conversation...</p> : null}
          {empty && !detailLoading ? (
            <p className="text-sm text-muted-foreground">
              Ask about cash, spending, budgets, the forecast, alerts, your team or stock. Every answer shows the data it
              comes from.
            </p>
          ) : null}

          {empty ? null : (
            <div
              ref={listRef}
              role="log"
              aria-label="Conversation"
              className="max-h-[60vh] space-y-3 overflow-y-auto rounded-2xl border border-border/70 bg-card p-3"
              data-testid="ai-chat-messages"
            >
              {messages.map((message) =>
                message.role === "USER" ? (
                  <UserMessage key={message.id} content={message.content} />
                ) : (
                  <AssistantMessage
                    key={message.id}
                    message={message}
                    canAct={canAct}
                    decidingId={decidingId}
                    onDecide={onDecide}
                  />
                ),
              )}
              {pendingQuestion !== null ? (
                <>
                  <UserMessage content={pendingQuestion} />
                  <p className="text-sm text-muted-foreground">Looking at your data...</p>
                </>
              ) : null}
            </div>
          )}

          <form className="space-y-2" onSubmit={onSend}>
            <label htmlFor="ai-chat-question" className="sr-only">
              Your question
            </label>
            <textarea
              id="ai-chat-question"
              value={messageInput}
              maxLength={2000}
              onChange={(event) => onMessageInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  onSend();
                }
              }}
              placeholder="Ask a question about your business..."
              rows={3}
              className="w-full rounded-2xl border border-border bg-background px-3 py-2 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="ai-chat-composer"
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground" data-testid="ai-chat-limit">
                Whole business, {formatRange(rangeFrom, rangeTo)}.
                {status
                  ? usedUp
                    ? " No questions left today. You can ask again tomorrow."
                    : ` ${status.questions_left} of ${status.daily_limit} questions left today.`
                  : ""}
              </p>
              <Button type="submit" disabled={busy || usedUp || !messageInput.trim()} data-testid="ai-chat-send">
                {pendingQuestion !== null ? "Answering..." : "Ask"}
              </Button>
            </div>
          </form>

          <PromptSuggestions prompts={suggestedPrompts} onSelect={onUsePrompt} />
          {status ? <p className="text-xs text-muted-foreground">{privacyNote(status)}</p> : null}
        </PanelBody>
      </Panel>
    </section>
  );
}
