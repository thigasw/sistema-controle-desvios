import { SettingsPanel } from "../components/parameters/SettingsPanel";
import { EscalationRulesEditor } from "../components/parameters/EscalationRulesEditor";
import { useAuth } from "../context/AuthContext";

export function SettingsPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN" || user?.role === "GESTOR";
  return (
    <div className="space-y-6">
      <SettingsPanel />
      <EscalationRulesEditor canEdit={canEdit} />
    </div>
  );
}
