import { PrismaClient, Priority, DeviationStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_DEPARTMENTS, DEFAULT_TYPES, DEFAULT_ACTIONS } from "../src/constants/defaultParameters";

const prisma = new PrismaClient();

const DEPARTMENTS = DEFAULT_DEPARTMENTS;
const TYPES = DEFAULT_TYPES;
const ACTIONS = DEFAULT_ACTIONS;

const DRIVERS = [
  { name: "Bruno Andrade Teixeira", registration: "90101", dept: "Contrato Mineração Norte" },
  { name: "Caio Barros Lacerda", registration: "90102", dept: "Fretamento & Passageiros" },
  { name: "Diego Cardoso Moura", registration: "90103", dept: "Contrato Siderurgia Sul" },
  { name: "Elias Duarte Neves", registration: "90104", dept: "Contrato Celulose Leste" },
  { name: "Fábio Esteves Prado", registration: "90105", dept: "Logística Dedicada" },
  { name: "Gustavo Fontes Queiroz", registration: "90106", dept: "Contrato Mineração Norte" },
  { name: "Hugo Guimarães Rezende", registration: "90107", dept: "Fretamento & Passageiros" },
  { name: "Igor Hartmann Sampaio", registration: "90108", dept: "Movimentação Interna" },
  { name: "Júlio Ivo Valente", registration: "90109", dept: "Logística Dedicada" },
  { name: "Leandro Jardim Xavier", registration: "90110", dept: "Contrato Siderurgia Sul" },
  { name: "Murilo Lacerda Andrade", registration: "90111", dept: "Contrato Celulose Leste" },
];

// Dados de exemplo equivalentes aos usados na versão legada (prova de migração/paridade),
// com datas relativas a hoje para nunca ficarem "no passado fixo" como estava hardcoded antes.
function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

const SAMPLE_DEVIATIONS: Array<{
  title: string;
  driver: string;
  plate: string;
  dept: string;
  type: string;
  priority: Priority;
  status: DeviationStatus;
  action: string;
  owner: string;
  daysAgo: number;
  description: string;
}> = [
  { title: "Excesso de velocidade (84 km/h em via de 60 km/h)", driver: "Bruno Andrade Teixeira", plate: "RQM-4E12", dept: "Contrato Mineração Norte", type: "Excesso de Velocidade", priority: "CRITICA", status: "EM_TRATATIVA", action: "Reciclagem Direção Defensiva", owner: "Equipe SSO", daysAgo: 4, description: "Alerta gerado via telemetria na BR-101. Condutor convocado para feedback imediato e reciclagem." },
  { title: "Detecção de fadiga / bocejo recorrente na cabine", driver: "Bruno Andrade Teixeira", plate: "RQM-4E12", dept: "Contrato Mineração Norte", type: "Fadiga / Sonolência", priority: "CRITICA", status: "FECHADO", action: "Acompanhamento em Rota", owner: "Equipe SSO", daysAgo: 12, description: "Sensor de fadiga acionado às 03:15. Parada obrigatória de 30 min realizada no ponto de apoio." },
  { title: "Uso de aparelho celular durante condução em pátio", driver: "Caio Barros Lacerda", plate: "PPX-9A88", dept: "Fretamento & Passageiros", type: "Uso de Celular ao Volante", priority: "CRITICA", status: "ABERTO", action: "Advertência Escrita", owner: "Supervisão A", daysAgo: 2, description: "Identificado pela câmera interna de monitoramento durante deslocamento no terminal." },
  { title: "Frenagem brusca severa na saída do carregamento", driver: "Diego Cardoso Moura", plate: "SFT-2B90", dept: "Contrato Siderurgia Sul", type: "Frenagem / Curva Brusca", priority: "ALTA", status: "FECHADO", action: "Feedback Orientativo", owner: "Supervisão D", daysAgo: 30, description: "Desaceleração acima do parâmetro. Orientado sobre distância de seguimento." },
  { title: "Checklist pré-operacional não realizado antes da partida", driver: "Bruno Andrade Teixeira", plate: "RQM-4E12", dept: "Contrato Mineração Norte", type: "Falha de Checklist / Inspeção", priority: "MEDIA", status: "FECHADO", action: "Advertência Verbal", owner: "Equipe SSO", daysAgo: 48, description: "Veículo iniciou viagem sem registro digital no aplicativo de inspeção." },
  { title: "Condução sem cinto de segurança afivelado", driver: "Caio Barros Lacerda", plate: "PPX-9A88", dept: "Fretamento & Passageiros", type: "Falta de Cinto de Segurança", priority: "ALTA", status: "EM_TRATATIVA", action: "Advertência Escrita", owner: "Supervisão A", daysAgo: 37, description: "Sensor do cinto acusou condução por 4 minutos sem travamento." },
  { title: "Excesso de velocidade em área industrial (48 km/h em via de 30 km/h)", driver: "Elias Duarte Neves", plate: "QRT-7C11", dept: "Contrato Celulose Leste", type: "Excesso de Velocidade", priority: "ALTA", status: "FECHADO", action: "Feedback Orientativo", owner: "Supervisão C", daysAgo: 63, description: "Ultrapassou limite interno da fábrica. Feedback aplicado pelo supervisor." },
  { title: "Estacionamento sem calço de roda e sem acionamento de pisca-alerta", driver: "Fábio Esteves Prado", plate: "OVK-3D45", dept: "Logística Dedicada", type: "Estacionamento Irregular", priority: "MEDIA", status: "ABERTO", action: "Feedback Orientativo", owner: "Supervisão B", daysAgo: 3, description: "Ronda de segurança identificou veículo estacionado na doca sem calços." },
  { title: "Curva brusca em rotatória de acesso", driver: "Diego Cardoso Moura", plate: "SFT-2B90", dept: "Contrato Siderurgia Sul", type: "Frenagem / Curva Brusca", priority: "MEDIA", status: "FECHADO", action: "Feedback Orientativo", owner: "Supervisão D", daysAgo: 80, description: "Aceleração lateral registrada pela telemetria." },
  { title: "Excesso de velocidade em pista molhada", driver: "Gustavo Fontes Queiroz", plate: "RQN-8F02", dept: "Contrato Mineração Norte", type: "Excesso de Velocidade", priority: "ALTA", status: "EM_TRATATIVA", action: "Reciclagem Direção Defensiva", owner: "Equipe SSO", daysAgo: 96, description: "Velocidade incompatível com condição climática adversa." },
  { title: "Falha na inspeção de pneus antes do turno", driver: "Hugo Guimarães Rezende", plate: "PPY-1A20", dept: "Fretamento & Passageiros", type: "Falha de Checklist / Inspeção", priority: "BAIXA", status: "FECHADO", action: "Feedback Orientativo", owner: "Supervisão A", daysAgo: 115, description: "Pressão abaixo do ideal não reportada no início da jornada." },
  { title: "Frenagem brusca em corredor logístico", driver: "Igor Hartmann Sampaio", plate: "MTX-5G77", dept: "Movimentação Interna", type: "Frenagem / Curva Brusca", priority: "BAIXA", status: "FECHADO", action: "Feedback Orientativo", owner: "Supervisão B", daysAgo: 134, description: "Evento isolado sem risco de colisão." },
  { title: "Estacionamento em área proibida próximo à oficina", driver: "Júlio Ivo Valente", plate: "OVL-9H33", dept: "Logística Dedicada", type: "Estacionamento Irregular", priority: "BAIXA", status: "FECHADO", action: "Advertência Verbal", owner: "Supervisão B", daysAgo: 41, description: "Veículo reposicionado imediatamente após orientação." },
  { title: "Excesso de velocidade em trecho de serra", driver: "Leandro Jardim Xavier", plate: "SFU-6J19", dept: "Contrato Siderurgia Sul", type: "Excesso de Velocidade", priority: "ALTA", status: "ABERTO", action: "Advertência Escrita", owner: "Supervisão D", daysAgo: 2, description: "Alerta vermelho de velocidade em declive." },
];

async function main() {
  console.log("Seed: criando configurações padrão...");
  await prisma.settings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });

  console.log("Seed: criando usuário administrador...");
  const adminEmail = "admin@exemplo.com";
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: "Administrador CCO",
        email: adminEmail,
        passwordHash: await bcrypt.hash("Demo@2026!", 10),
        role: "ADMIN",
      },
    });
    console.log(`  -> login: ${adminEmail} / senha: Demo@2026! (TROQUE após o primeiro acesso)`);
  }

  console.log("Seed: departamentos, tipos e ações...");
  const deptMap = new Map<string, string>();
  for (const name of DEPARTMENTS) {
    const d = await prisma.department.upsert({ where: { name }, create: { name }, update: {} });
    deptMap.set(name, d.id);
  }
  const typeMap = new Map<string, string>();
  for (const name of TYPES) {
    const t = await prisma.deviationType.upsert({ where: { name }, create: { name }, update: {} });
    typeMap.set(name, t.id);
  }
  const actionMap = new Map<string, string>();
  for (const name of ACTIONS) {
    const a = await prisma.actionType.upsert({ where: { name }, create: { name }, update: {} });
    actionMap.set(name, a.id);
  }

  console.log("Seed: condutores de exemplo...");
  const driverMap = new Map<string, string>();
  for (const drv of DRIVERS) {
    const existing = await prisma.driver.findFirst({ where: { name: drv.name } });
    const departmentId = deptMap.get(drv.dept)!;
    const d =
      existing ??
      (await prisma.driver.create({
        data: { name: drv.name, registration: drv.registration, departmentId, status: "ATIVO" },
      }));
    driverMap.set(drv.name, d.id);
  }

  console.log("Seed: desvios de exemplo...");
  const anyDeviation = await prisma.deviation.findFirst();
  if (!anyDeviation) {
    for (const dev of SAMPLE_DEVIATIONS) {
      const occurredAt = daysAgo(dev.daysAgo);
      await prisma.deviation.create({
        data: {
          title: dev.title,
          description: dev.description,
          plate: dev.plate,
          owner: dev.owner,
          priority: dev.priority,
          status: dev.status,
          occurredAt,
          closedAt: dev.status === "FECHADO" ? occurredAt : null,
          driverId: driverMap.get(dev.driver)!,
          departmentId: deptMap.get(dev.dept)!,
          typeId: typeMap.get(dev.type)!,
          actionId: actionMap.get(dev.action)!,
        },
      });
    }
  }

  console.log("Seed concluído.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
