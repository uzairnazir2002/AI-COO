"use client";

import { useMemo, useState } from "react";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import Link from "next/link";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToastStore } from "@/components/common/use-toast";
import { plainWords } from "@/lib/ux/labels";
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from "@/features/notifications/inbox-hooks";

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** How new information reaches this page, in words. */
const liveText = {
  idle: "Live updates are off.",
  connecting: "Connecting to live updates.",
  live: "Updates arrive by themselves.",
  error: "Live updates have stopped. Reload the page to see what is new.",
  fallback_polling: "Live updates are not available. This page checks for news every few seconds.",
};

export function NotificationCenter({ streamStatus = "idle" }: { streamStatus?: keyof typeof liveText }) {
  const [open, setOpen] = useState(false);
  const history = useToastStore((s) => s.history);
  const active = useToastStore((s) => s.toasts);
  const markAllRead = useToastStore((s) => s.markAllRead);
  const clearHistory = useToastStore((s) => s.clearHistory);
  const inbox = useNotifications(false);
  const markReadMutation = useMarkNotificationRead();
  const markAllNotificationsRead = useMarkAllNotificationsRead();

  const unreadCount = active.length + (inbox.data?.unread_count ?? 0);
  const items = useMemo(() => history.slice(0, 30), [history]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Open notifications">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 ? (
            <span className="absolute right-0.5 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription data-testid="live-updates" data-status={streamStatus}>
            {liveText[streamStatus]}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              markAllRead();
              await markAllNotificationsRead.mutateAsync();
            }}
          >
            <CheckCheck className="mr-2 h-4 w-4" /> Mark all read
          </Button>
          <Button size="sm" variant="ghost" onClick={clearHistory}>
            <Trash2 className="mr-2 h-4 w-4" /> Clear
          </Button>
        </div>
        <div className="max-h-[60dvh] space-y-4 overflow-auto">
          <div className="space-y-2">
                        {(inbox.data?.items.length ?? 0) === 0 ? (
              <p className="rounded-xl border border-border/60 p-4 text-sm text-muted-foreground">No notifications yet.</p>
            ) : (
              inbox.data?.items.map((item) => (
                <div key={item.id} className="rounded-xl border border-border/70 bg-card p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">{item.title}</p>
                      {item.message ? <p className="mt-1 text-xs text-muted-foreground">{item.message}</p> : null}
                    </div>
                    <span className="text-xs text-muted-foreground">{formatTime(new Date(item.created_at).getTime())}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{plainWords(item.category)}</p>
                    <div className="flex items-center gap-2">
                      {item.link ? (
                        <Button asChild size="sm" variant="ghost">
                          <Link href={item.link}>Open</Link>
                        </Button>
                      ) : null}
                      {!item.is_read ? (
                        <Button size="sm" variant="outline" onClick={() => void markReadMutation.mutateAsync(item.id)}>
                          Mark read
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          {items.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Since you opened the app</p>
              {items.map((item) => (
                <div key={item.id} className="rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{item.title}</p>
                    <span className="text-xs text-muted-foreground">{formatTime(item.createdAt)}</span>
                  </div>
                  {item.description ? <p className="mt-1 text-xs text-muted-foreground">{item.description}</p> : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
