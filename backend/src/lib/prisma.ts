import { Prisma, PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

// Cliente que pode ser tanto o global quanto o de uma transação interativa. Toda função de
// serviço que escreve no banco recebe um `Db` opcional: dentro de uma transação, TODAS as queries
// precisam usar o cliente da transação (`tx`). Se uma função chamada dentro da transação usasse o
// `prisma` global, ela pediria uma SEGUNDA conexão ao pool enquanto a transação segura a primeira —
// sob carga, com o pool esgotado, isso trava (deadlock de pool) até o timeout.
export type Db = PrismaClient | Prisma.TransactionClient;

// P2034 = "Transaction failed due to a write conflict or a deadlock" (o Prisma mapeia para ele os
// erros 40001 serialization_failure e 40P01 deadlock_detected do PostgreSQL).
const RETRYABLE_CODES = new Set(["P2034"]);

function isRetryable(err: unknown) {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return RETRYABLE_CODES.has(err.code);
  // Fallback para erros de driver que chegam sem código Prisma.
  const message = err instanceof Error ? err.message : "";
  return /deadlock detected|could not serialize access/i.test(message);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface TxOptions {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  timeoutMs?: number;
  maxRetries?: number;
}

// Executa `fn` numa transação interativa curta. Estratégia contra deadlocks:
//  1. Transações curtas, com timeout (o PostgreSQL nunca fica segurando locks indefinidamente);
//  2. Retry automático com backoff exponencial + jitter quando o banco aborta a transação por
//     deadlock ou conflito de serialização — o PostgreSQL escolhe uma vítima e a outra prossegue,
//     então repetir a vítima é seguro (a transação inteira foi desfeita);
//  3. Todas as queries dentro de `fn` devem usar o `tx` recebido (ver comentário de `Db`).
export async function withTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, options: TxOptions = {}) {
  const maxRetries = options.maxRetries ?? 3;
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: options.isolationLevel ?? Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: options.timeoutMs ?? 10_000,
        maxWait: 5_000,
      });
    } catch (err) {
      if (attempt >= maxRetries || !isRetryable(err)) throw err;
      await sleep(2 ** attempt * 50 + Math.random() * 50);
    }
  }
}
