"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useToast } from "@/components/common/use-toast";
import { api, ApiError } from "@/lib/api/client";
import { apiPaths } from "@/lib/api/endpoints";
import {
  registerOutSchema,
  resendConfirmationSchema,
  tokenSchema,
  type RegisterOutResponse,
  type ResendConfirmationResponse,
  type TokenResponse,
} from "@/lib/api/schemas";
import { qk } from "@/lib/query/keys";
import { rememberDemo, setTokens } from "@/lib/auth/tokens";

export function useLogin() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const mode = process.env.NEXT_PUBLIC_AUTH_MODE || "bearer";
  const cookie = mode === "cookie";
  return useMutation({
    mutationFn: async (payload: { email: string; password: string; mfa_code?: string; mfa_recovery_code?: string }) =>
      api<TokenResponse>(apiPaths.login, {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuth: true,
        schema: tokenSchema,
      }),
    onSuccess: async (data) => {
      rememberDemo(false);
      if (!cookie && data.access_token && data.refresh_token) {
        setTokens(data.access_token, data.refresh_token);
      }
      await queryClient.invalidateQueries({ queryKey: qk.me });
      toast.toast({ title: "Logged in" });
    },
  });
}

export function useRegister() {
  const toast = useToast();
  return useMutation({
    mutationFn: async (payload: { email: string; password: string }) =>
      api<RegisterOutResponse>(apiPaths.register, {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuth: true,
        schema: registerOutSchema,
      }),
    onSuccess: () => toast.toast({ title: "Account created" }),
  });
}

/** The account exists, but the code from the email was never entered. */
export function isNotConfirmed(error: unknown) {
  return error instanceof ApiError && (error.details as { code?: string } | undefined)?.code === "account_not_confirmed";
}

/** A copy of the app that sends no real emails gives the code here instead. Always empty on a live site. */
export function useLocalConfirmationCode(email: string) {
  return useQuery({
    queryKey: ["local-confirmation-code", email],
    enabled: email.includes("@"),
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const health = await api<{ emails_off?: boolean }>(apiPaths.health, { skipAuth: true });
      if (!health.emails_off) return { emailsOff: false, code: null };
      const found = await api<{ code?: string | null }>(apiPaths.localConfirmationCode(email), { skipAuth: true });
      return { emailsOff: true, code: found.code ?? null };
    },
  });
}

export function useConfirmRegistration() {
  const toast = useToast();
  return useMutation({
    mutationFn: async (payload: { token?: string; code?: string; email?: string; password?: string; new_password?: string }) =>
      api<RegisterOutResponse>(apiPaths.confirm, {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuth: true,
        schema: registerOutSchema,
      }),
    onSuccess: () => toast.toast({ title: "Account confirmed", description: "You can sign in now.", variant: "success" }),
  });
}

export function useAcceptInvite() {
  const toast = useToast();
  return useMutation({
    mutationFn: async (payload: { token: string; password: string }) =>
      api<RegisterOutResponse>(apiPaths.inviteAccept, {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuth: true,
        schema: registerOutSchema,
      }),
    onSuccess: () => toast.toast({ title: "Invite accepted", description: "Your account is ready. Sign in to continue.", variant: "success" }),
  });
}

export function useResendConfirmation() {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { email: string }) =>
      api<ResendConfirmationResponse>(apiPaths.resendConfirmation, {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuth: true,
        schema: resendConfirmationSchema,
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["local-confirmation-code"] });
      toast.toast({ title: "Request received", description: data.message });
    },
  });
}
