import { api } from "./client";
import { EscalationRule, Priority } from "../types";

export async function listEscalationRules() {
  const { data } = await api.get<EscalationRule[]>("/escalation-rules");
  return data;
}

export async function saveEscalationRules(rules: { priority: Priority; ordinal: number; actionId: string }[]) {
  const { data } = await api.put<EscalationRule[]>("/escalation-rules", rules);
  return data;
}

export interface SuggestionResult {
  priority: Priority;
  ordinal: number;
  actionId: string | null;
  actionName: string | null;
}

export async function suggestClassification(driverId: string, typeId: string, excludeId?: number) {
  const { data } = await api.get<SuggestionResult | null>("/deviations/suggest-action", {
    params: { driverId, typeId, excludeId },
  });
  return data;
}
