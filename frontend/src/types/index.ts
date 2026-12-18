// Tipos espelham os enums/estruturas do backend (ver backend/prisma/schema.prisma).
// Mantê-los em sincronia manualmente é um trade-off aceito aqui para não introduzir um pacote
// "shared" num monorepo de apenas 2 serviços — ver docs/ARCHITECTURE.md.

export type Role = "ADMIN" | "GESTOR" | "OPERADOR";
export type Priority = "BAIXA" | "MEDIA" | "ALTA" | "CRITICA";
export type DeviationStatus = "ABERTO" | "EM_TRATATIVA" | "FECHADO";
export type DriverStatus = "ATIVO" | "EM_RECICLAGEM" | "AFASTADO" | "INATIVO" | "DESLIGADO";
// Filtro da lista de condutores: um status ou "NAO_DESLIGADO" (todos que ainda estão na empresa).
export type DriverStatusFilter = DriverStatus | "NAO_DESLIGADO";
export type Farol = "Crítico" | "Atenção" | "Normal";

export interface AuthUser {
  id?: string;
  sub?: string;
  name: string;
  email?: string;
  role: Role;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt?: string;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface DriverLite {
  id: string;
  name: string;
  registration: string;
  departmentId: string;
  status: DriverStatus;
}

export interface Department {
  id: string;
  name: string;
}

export interface DeviationType {
  id: string;
  name: string;
  defaultPriority?: Priority | null;
}

export interface EscalationRule {
  id: string;
  priority: Priority;
  ordinal: number;
  actionId: string;
  action?: ActionType;
}

export interface ActionType {
  id: string;
  name: string;
}

export interface Driver {
  id: string;
  name: string;
  registration: string;
  status: DriverStatus;
  dismissedAt?: string | null;
  departmentId: string;
  department?: Department;
  points?: number;
  farol?: Farol;
  total?: number;
  criticalCount?: number;
}

export interface DeviationFile {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface Deviation {
  id: number;
  code?: string;
  title: string;
  description?: string | null;
  plate: string;
  frota?: string | null;
  sapId?: string | null;
  owner: string;
  priority: Priority;
  status: DeviationStatus;
  occurredAt: string;
  closedAt?: string | null;
  driverId: string;
  driver: Driver;
  departmentId: string;
  department: Department;
  typeId: string;
  type: DeviationType;
  actionId?: string | null;
  action?: ActionType | null;
  files: DeviationFile[];
  sla?: { diffDays: number; onTime: boolean | null; overdue: boolean };
}

export interface Settings {
  slaDays: number;
  farolWeightCritica: number;
  farolWeightAlta: number;
  farolWeightMedia: number;
  farolWeightBaixa: number;
  farolCriticoThreshold: number;
  farolAtencaoThreshold: number;
  recommendationCritico: string;
  recommendationAtencao: string;
  recommendationNormal: string;
}

export interface DashboardData {
  scope: { totalInSystem: number; totalInFilter: number };
  kpis: {
    total: number;
    avgPerMonth: number;
    driversWithDev: number;
    recidivistDrivers: number;
    conclusaoPct: number;
    pendentes: number;
    slaPct: number;
    slaDays: number;
    reincPct: number;
    repeatedOccurrences: number;
    criticalDrivers: number;
    attentionDrivers: number;
    monitorDrivers: number;
  };
  overdueAlert: { count: number; oldestDays: number };
  monthlySeries: Array<{ month: string; count: number; reincPct: number; closedPct: number; slaPct: number }>;
  topDrivers: Array<{ id: string; name: string; registration: string; status: DriverStatus; dismissedAt: string | null; total: number; points: number; farol: Farol; criticalCount: number }>;
  topVehicles: Array<{ plate: string; frota?: string | null; department: string; total: number; critical: number; driverCount: number; types: Record<string, number> }>;
  byStatus: Record<DeviationStatus, number>;
  byDepartment: Record<string, number>;
  byPriority: Record<Priority, number>;
  byType: Record<string, number>;
  recentActivity: Array<{ id: number; code: string; title: string; driver: string; plate: string; status: DeviationStatus; occurredAt: string }>;
}

// ---- Histórico de farol ----
export type FarolLevel = "NORMAL" | "ATENCAO" | "CRITICO";
export type FarolReason =
  | "DESVIO_REGISTRADO"
  | "TRATATIVA_CONCLUIDA"
  | "DESVIO_REABERTO"
  | "DESVIO_ALTERADO"
  | "DESVIO_EXCLUIDO"
  | "IMPORTACAO"
  | "PARAMETROS";

export interface FarolEvent {
  id: string;
  fromFarol: FarolLevel;
  toFarol: FarolLevel;
  fromPoints: number;
  toPoints: number;
  pendingCount: number;
  reason: FarolReason;
  deviationId: number | null;
  deviationCode: string | null;
  reconstructed: boolean;
  occurredAt: string;
  driver: { id: string; name: string; registration: string; status: DriverStatus; dismissedAt: string | null };
}

export interface FarolRecurrenceRow {
  driver: { id: string; name: string; registration: string; status: DriverStatus; dismissedAt: string | null; department: { name: string } };
  criticalEntries: number;
  attentionEntries: number;
  recoveries: number;
  peakPoints: number;
  lastCriticalAt: string | null;
  events: number;
  currentFarol: FarolLevel;
  currentPoints: number;
}

export interface FarolRecurrence {
  summary: { driversEverCritical: number; recurrentCritical: number; criticalEntries: number; recoveries: number };
  drivers: FarolRecurrenceRow[];
}
