import { Briefcase, Tag, ShieldAlert } from "lucide-react";
import { ParameterCard } from "../components/parameters/ParameterCard";

export function ParametersPage() {
  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-gray-100">
        <h2 className="text-lg sm:text-xl font-bold text-gray-800">Parâmetros do Sistema</h2>
        <p className="text-xs text-gray-500 mt-1">
          Edite contratos/operações, tipos de desvio e ações de tratativa. O enum de Gravidade/Status em si não é
          editável aqui de propósito (a lógica de criticidade e SLA depende desses valores exatos) — mas cada Tipo de
          Desvio pode ter uma Gravidade padrão, que classifica automaticamente o cadastro de novos desvios (veja
          também o Escalonamento de Medidas em Regras de SLA/Farol).
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ParameterCard category="departments" title="Contratos / Operações" icon={<Briefcase className="w-5 h-5 text-brand-dark" />} />
        <ParameterCard category="types" title="Tipos / Natureza de Desvio" icon={<Tag className="w-5 h-5 text-brand-dark" />} />
        <ParameterCard category="actions" title="Tipos de Tratativa / Medida" icon={<ShieldAlert className="w-5 h-5 text-brand-dark" />} />
      </div>
    </div>
  );
}
