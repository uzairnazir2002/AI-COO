"use client";

import type { Role } from "@/types/domain";
import { formatDate } from "@/lib/utils/format";
import { useToast } from "@/components/common/use-toast";
import { useInviteMember, useRequestAccountDeletion, useRequestOrgDeletion } from "@/features/settings/hooks";

export function useSettingsServiceAdapter() {
  const toast = useToast();
  const invite = useInviteMember();
  const requestAccountDeletion = useRequestAccountDeletion();
  const requestOrgDeletion = useRequestOrgDeletion();

  return {
    invitePending: invite.isPending,
    requestAccountDeletionPending: requestAccountDeletion.isPending,
    requestOrgDeletionPending: requestOrgDeletion.isPending,
    inviteMember: async (email: string, role: Role, reauthToken?: string) => {
      const result = await invite.mutateAsync({ email, role, reauthToken });
      toast.toast({
        title: "Invitation made",
        description: result.invite_token
          ? `Send this link to the person: ${window.location.origin}/auth/register?invite_token=${result.invite_token}`
          : "An email is on its way.",
      });
      return result;
    },
    requestAccountDeletionAction: async (reason?: string) => {
      const result = await requestAccountDeletion.mutateAsync({ reason: reason || undefined });
      toast.toast({
        title: "Your account will be deleted",
        description: `After ${formatDate(result.delete_after)}.`,
        variant: "warning",
      });
      return result;
    },
    requestOrgDeletionAction: async (reason: string | undefined, reauthToken?: string) => {
      const result = await requestOrgDeletion.mutateAsync({
        reason: reason || undefined,
        reauthToken,
      });
      toast.toast({
        title: "The business will be deleted",
        description: `After ${formatDate(result.delete_after)}.`,
        variant: "warning",
      });
      return result;
    },
  };
}

