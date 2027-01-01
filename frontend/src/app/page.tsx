import type { Metadata } from "next";

import { LandingPage } from "@/features/landing/landing-page";

export const metadata: Metadata = {
  title: { absolute: "AI COO: know how your business is doing, every morning" },
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return <LandingPage />;
}
