import type { Metadata } from "next";
import { RobotLab } from "@/components/robot-lab";

export const metadata: Metadata = { title: "Robot Lab" };

export default function RobotPage() {
  return <div className="space-y-6"><div className="max-w-prose space-y-2"><h1>Robot Lab</h1><p>Move a real robot arm in a physics engine. Its weight, its motors and its grip all count, so it can sag, strain and drop things.</p></div><RobotLab /></div>;
}
