"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { OnboardingStep } from "@/features/onboarding/hooks";

export function OnboardingProgressRail({
  completedCount,
  totalSteps,
  nextStep,
}: {
  completedCount: number;
  totalSteps: number;
  nextStep: OnboardingStep | null;
}) {
  return (
    <div
      data-testid="onboarding-progress-rail"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3"
    >
      <p className="text-sm">
        <span className="font-semibold">
          Setup: {completedCount} of {totalSteps} done.
        </span>{" "}
        {nextStep ? `Next: ${nextStep.title.charAt(0).toLowerCase()}${nextStep.title.slice(1)}.` : null}
      </p>
      {nextStep ? (
        <Button asChild size="sm" variant="outline" data-testid="onboarding-progress-next">
          <Link href={nextStep.href}>
            {nextStep.cta} <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      ) : (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
          <CheckCircle2 className="h-4 w-4" />
          All done
        </span>
      )}
    </div>
  );
}
