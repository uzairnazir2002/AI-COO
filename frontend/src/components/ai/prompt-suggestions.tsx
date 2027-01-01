"use client";

import { Button } from "@/components/ui/button";

export function PromptSuggestions({
  prompts,
  onSelect,
}: {
  prompts: string[];
  onSelect: (prompt: string) => void;
}) {
  return (
    <div data-testid="ai-chat-suggested-prompts">
      <p className="text-xs text-muted-foreground">You can ask</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {prompts.map((prompt) => (
          <Button
            key={prompt}
            type="button"
            size="sm"
            variant="outline"
            className="h-auto whitespace-normal py-1.5 text-left"
            onClick={() => onSelect(prompt)}
          >
            {prompt}
          </Button>
        ))}
      </div>
    </div>
  );
}
