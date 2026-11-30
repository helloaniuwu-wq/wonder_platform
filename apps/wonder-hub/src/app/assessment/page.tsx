import type { Metadata } from "next";
import RiskProfilerClient from "@/components/assessment/RiskProfilerClient";

export const metadata: Metadata = {
  title: "三维风险心理与目标特征评估 | WONDER",
  description:
    "将客观财务承受能力、主观心理容忍度与收益目标强度分离测算，识别七大行为金融盲区与约束边界。",
};

export default function AssessmentPage() {
  return <RiskProfilerClient />;
}
