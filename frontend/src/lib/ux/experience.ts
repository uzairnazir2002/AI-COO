import { useAppStore, type ExperienceTier } from "@/store/appStore";

const tierWeight: Record<ExperienceTier, number> = {
  simple: 0,
  standard: 1,
  advanced: 2,
};

export function isTierAtLeast(current: ExperienceTier, target: ExperienceTier) {
  return tierWeight[current] >= tierWeight[target];
}

/** Jobs, health checks and recovery tools: for whoever runs the system, not for daily work. */
export function canSeeSystem(tier: ExperienceTier) {
  return isTierAtLeast(tier, "advanced");
}

/** The same question for a component. */
export function useCanSeeSystem() {
  return canSeeSystem(useAppStore((s) => s.experienceTier));
}
