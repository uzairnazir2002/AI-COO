import type { Metadata } from "next";

import { StartDemo } from "@/features/demo/start-demo";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Opens a made-up business that is yours alone for a day. No sign-up.",
  robots: { index: false },
};

export default function DemoPage() {
  return <StartDemo />;
}
