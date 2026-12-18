import { ChangeEvent, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { useQueryClient } from "@tanstack/react-query";
import { UploadCloud, Download, Info, AlertTriangle } from "lucide-react";
import { Modal } from "../ui/Modal";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { useIdempotencyKey } from "../../hooks/useIdempotencyKey";
import { apiErrorMessage } from "../../api/client";
import { importDeviations, ImportRowPayload } from "../../api/deviations";
import { todayIsoDate } from "../../utils/labels";

function normalize(str: string) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function parseExcelDate(rawVal: unknown): string {
  if (!rawVal) return todayIsoDate();
  // Com cellDates, o SheetJS cria a data na meia-noite LOCAL: ler com getters locais.
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) return todayIsoDate(rawVal);
  if (typeof rawVal === "number") {
    const utcDays = Math.floor(rawVal - 25569);
    const dateObj = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dateObj.getTime())) return dateObj.toISOString().slice(0, 10);
  }
  return todayIsoDate();
}

type FieldKey = "date" | "driverName" | "registration" | "plate" | "departmentName" | "typeName" | "priorityLabel" | "statusLabel" | "actionLabel" | "owner" | "title" | "description";

// Cada planilha de empresa/filial usa nomes de coluna diferentes (ex: "Prefixo" em vez de "Placa"
// numa operação de mineração). A detecção automática abaixo é só um ponto de partida — o usuário
// sempre revisa e pode corrigir o mapeamento antes de confirmar (ver passo 2 do modal).
const FIELD_DEFS: { key: FieldKey; label: string; aliases: string[]; hint?: string }[] = [
  { key: "date", label: "Data", aliases: ["data"] },
  { key: "driverName", label: "Condutor", aliases: ["condutor", "motorista", "nome"] },
  { key: "registration", label: "Matrícula / RE", aliases: ["matricula", "re", "cracha", "crachá", "codigo"] },
  { key: "plate", label: "Placa / Veículo", aliases: ["placa", "veiculo", "veículo", "prefixo", "frota"], hint: "Se sua planilha identifica o veículo por frota/prefixo em vez de placa, mapeie essa coluna aqui." },
  { key: "departmentName", label: "Contrato / Filial", aliases: ["contrato", "operacao", "operação", "filial"] },
  { key: "typeName", label: "Tipo de Desvio", aliases: ["tipo de desvio", "tipo", "natureza"] },
  { key: "priorityLabel", label: "Gravidade", aliases: ["gravidade", "prioridade", "risco"] },
  { key: "statusLabel", label: "Status", aliases: ["status", "situacao", "situação"] },
  { key: "actionLabel", label: "Medida Aplicada", aliases: ["medida aplicada", "medida", "tratativa", "acao", "ação"] },
  { key: "owner", label: "Responsável", aliases: ["responsavel", "responsável"] },
  { key: "title", label: "Título / Resumo", aliases: ["titulo", "título", "resumo"] },
  { key: "description", label: "Descrição", aliases: ["descricao", "descrição", "observacao", "observação"] },
];

function detectColumn(headers: string[], aliases: string[]): string {
  for (const alias of aliases) {
    const exact = headers.find((h) => normalize(h) === alias);
    if (exact) return exact;
  }
  // Match por substring só pra aliases com 4+ letras — aliases curtos como "re" batiam em qualquer
  // coisa que contivesse essas letras em sequência (ex: "Data Oco-RRE-ncia"), mapeando a coluna errada.
  for (const alias of aliases) {
    if (alias.length < 4) continue;
    const found = headers.find((h) => normalize(h).includes(alias));
    if (found) return found;
  }
  return "";
}

function buildRows(rawRows: Record<string, unknown>[], mapping: Record<FieldKey, string>): ImportRowPayload[] {
  const get = (row: Record<string, unknown>, key: FieldKey) => {
    const col = mapping[key];
    if (!col) return "";
    const val = row[col];
    return val === undefined || val === null ? "" : String(val).trim();
  };

  const rows: ImportRowPayload[] = [];
  rawRows.forEach((row) => {
    const driverName = get(row, "driverName");
    const typeName = get(row, "typeName");
    if (!driverName && !typeName) return;

    rows.push({
      title: get(row, "title") || typeName || "Desvio importado",
      driverName: driverName || "Condutor Não Informado",
      registration: get(row, "registration"),
      plate: (get(row, "plate") || "SEM-PLACA").toUpperCase(),
      departmentName: get(row, "departmentName") || "Não Informado",
      typeName: typeName || "Não Classificado",
      priorityLabel: get(row, "priorityLabel"),
      statusLabel: get(row, "statusLabel"),
      actionLabel: get(row, "actionLabel"),
      owner: get(row, "owner"),
      description: get(row, "description"),
      date: parseExcelDate(mapping.date ? row[mapping.date] : undefined),
    });
  });
  return rows;
}

export function ImportSpreadsheetModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const showToast = useToast();
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<FieldKey, string> | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [importing, setImporting] = useState(false);
  const idempotency = useIdempotencyKey(open);
  const { user } = useAuth();
  // "Substituir toda a base" apaga todos os desvios atuais — o backend só aceita de ADMIN/GESTOR.
  const canReplace = user?.role === "ADMIN" || user?.role === "GESTOR";

  const rows = useMemo(() => (mapping ? buildRows(rawRows, mapping) : []), [rawRows, mapping]);

  const plateMappedCount = mapping?.plate ? rows.filter((r) => r.plate !== "SEM-PLACA").length : 0;
  const regMappedCount = mapping?.registration ? rows.filter((r) => r.registration).length : 0;

  function reset() {
    setFileName("");
    setHeaders([]);
    setRawRows([]);
    setMapping(null);
  }

  function handleClose() {
    reset();
    onClose();
  }

  function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array", cellDates: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        const foundHeaders = json.length > 0 ? Object.keys(json[0]) : [];
        setHeaders(foundHeaders);
        setRawRows(json);
        setMapping(
          Object.fromEntries(FIELD_DEFS.map((f) => [f.key, detectColumn(foundHeaders, f.aliases)])) as Record<FieldKey, string>,
        );
      } catch {
        showToast("Erro ao ler arquivo. Verifique o formato.");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function downloadTemplate() {
    const templateRows = [
      {
        Data: todayIsoDate(),
        Condutor: "Bruno Andrade Teixeira",
        Matricula: "90101",
        Placa: "RQM-4E12",
        Contrato: "Contrato Mineração Norte",
        "Tipo de Desvio": "Excesso de Velocidade",
        Gravidade: "Grave",
        Status: "Aberto",
        "Medida Aplicada": "Feedback Orientativo",
        Responsavel: "Equipe SSO",
        Descricao: "Excesso de velocidade registrado.",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Base_Desvios");
    XLSX.writeFile(wb, "Modelo_Importacao_Desvios.xlsx");
  }

  async function confirmImport() {
    if (rows.length === 0) return;
    setImporting(true);
    try {
      const result = await importDeviations(rows, canReplace ? mode : "append", idempotency.current());
      await queryClient.invalidateQueries();
      showToast(`${result.imported} registro(s) importado(s). ${result.skipped} duplicado(s) ignorado(s). ${result.newDrivers} novo(s) condutor(es).`);
      handleClose();
    } catch (err) {
      idempotency.rotateIfRejected(err);
      showToast(apiErrorMessage(err, "Não foi possível importar a planilha."));
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title="Importar Dados via Planilha" maxWidth="max-w-4xl">
      <div className="space-y-5">
        <div className="bg-brand-light/70 border border-brand-lime/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h4 className="text-xs font-extrabold text-brand-dark uppercase tracking-wider flex items-center gap-1.5"><Info className="w-4 h-4" /> Como funciona</h4>
            <p className="text-xs text-gray-700">
              Envie o arquivo e depois revise o mapeamento de colunas — o sistema tenta adivinhar qual coluna da sua
              planilha é qual campo, mas cada empresa nomeia diferente, então vale conferir antes de importar.
            </p>
          </div>
          <button type="button" onClick={downloadTemplate} className="bg-brand-dark hover:bg-brand-darker text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition flex items-center justify-center gap-2 shrink-0">
            <Download className="w-4 h-4 text-brand-lime" /> Baixar Planilha Modelo
          </button>
        </div>

        <label className="border-2 border-dashed border-gray-300 hover:border-brand-dark rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition bg-gray-50/60 relative block">
          <input type="file" accept=".xlsx,.xls,.xlsb,.csv" onChange={handleFile} className="absolute inset-0 opacity-0 cursor-pointer" />
          <div className="flex flex-col items-center space-y-2">
            <div className="p-3 bg-white rounded-2xl shadow-sm text-brand-dark"><UploadCloud className="w-8 h-8" /></div>
            <p className="text-sm font-bold text-gray-800">{fileName || "Clique aqui ou arraste sua planilha (.xlsx, .xlsb, .csv)"}</p>
            <p className="text-xs text-gray-400">Condutores e contratos novos encontrados serão cadastrados automaticamente</p>
          </div>
        </label>

        {mapping && (
          <div className="space-y-3">
            <p className="text-xs font-bold text-gray-700 uppercase tracking-wider">Mapeamento de Colunas</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {FIELD_DEFS.map((f) => (
                <div key={f.key}>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">{f.label}</label>
                  <select
                    value={mapping[f.key]}
                    onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-gray-200 rounded-xl text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-dark"
                  >
                    <option value="">Não usar</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                  {f.hint && <p className="text-[10px] text-gray-400 mt-0.5">{f.hint}</p>}
                </div>
              ))}
            </div>

            {rows.length > 0 && (!mapping.plate || !mapping.registration) && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800">
                  {!mapping.plate && "Nenhuma coluna de Placa/Veículo mapeada — todos os registros vão entrar como \"SEM-PLACA\". "}
                  {!mapping.registration && "Nenhuma coluna de Matrícula mapeada — os condutores novos vão entrar sem matrícula (\"N/D\")."}
                  {" "}Se sua planilha tem essa informação em outra coluna, selecione ela acima antes de importar.
                </p>
              </div>
            )}
          </div>
        )}

        {rows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 p-3.5 rounded-xl border border-gray-200">
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase">Modo de Importação</label>
                <select value={mode} onChange={(e) => setMode(e.target.value as "append" | "replace")} className="mt-0.5 px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-800 focus:outline-none">
                  <option value="append">Adicionar aos registros existentes</option>
                  {canReplace && <option value="replace">Substituir toda a base atual</option>}
                </select>
              </div>
              <div className="text-right space-y-1">
                <span className="inline-flex items-center gap-1.5 bg-emerald-100 text-emerald-800 text-xs font-extrabold px-3 py-1 rounded-full">{rows.length} registros prontos</span>
                <p className="text-[11px] text-gray-500">{plateMappedCount}/{rows.length} com placa &bull; {regMappedCount}/{rows.length} com matrícula</p>
              </div>
            </div>

            <div className="border border-gray-200 rounded-xl overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase"><tr><th className="py-2 px-3">Data</th><th className="py-2 px-3">Condutor</th><th className="py-2 px-3">Placa</th><th className="py-2 px-3">Tipo</th><th className="py-2 px-3">Gravidade</th></tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.slice(0, 5).map((r, idx) => (
                    <tr key={idx}><td className="py-2 px-3">{r.date}</td><td className="py-2 px-3">{r.driverName}</td><td className="py-2 px-3">{r.plate}</td><td className="py-2 px-3">{r.typeName}</td><td className="py-2 px-3">{r.priorityLabel || "-"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={handleClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">Cancelar</button>
          <button onClick={confirmImport} disabled={rows.length === 0 || importing} className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand-dark hover:bg-brand-darker text-white disabled:opacity-50">
            {importing ? "Importando..." : "Confirmar Importação"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
