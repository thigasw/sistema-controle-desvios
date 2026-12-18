import fs from "fs";
import path from "path";
import { prisma, withTransaction } from "../lib/prisma";
import { AppError } from "../utils/AppError";
import { resolveStoredPath, uploadRoot } from "../middleware/upload";
import { logAudit } from "./auditService";

function removeFromDisk(files: { path: string }[]) {
  files.forEach((f) => fs.rm(f.path, { force: true }, () => undefined));
}

// Chamado ANTES do multer gravar qualquer coisa em disco: antes, o upload para um desvio
// inexistente gravava os arquivos e só depois respondia 404, deixando lixo órfão no servidor.
export async function assertDeviationExists(deviationId: number) {
  const d = await prisma.deviation.findFirst({ where: { id: deviationId, deletedAt: null }, select: { id: true } });
  if (!d) throw new AppError("Desvio não encontrado.", 404);
}

// Metadados + auditoria numa transação. Se o banco falhar, os arquivos já gravados pelo multer são
// apagados — disco e banco nunca ficam divergentes.
export async function attachFiles(deviationId: number, files: Express.Multer.File[], userId?: string) {
  if (files.length === 0) throw new AppError("Nenhum arquivo enviado.", 400);
  try {
    return await withTransaction(async (tx) => {
      const exists = await tx.deviation.findFirst({ where: { id: deviationId, deletedAt: null }, select: { id: true } });
      if (!exists) throw new AppError("Desvio não encontrado.", 404);

      const created = await tx.deviationFile.createManyAndReturn({
        data: files.map((file) => ({
          deviationId,
          originalName: path.basename(file.originalname).slice(0, 255),
          storedPath: path.relative(uploadRoot, file.path),
          mimeType: file.mimetype,
          sizeBytes: file.size,
        })),
      });
      await logAudit(
        { action: "CREATE", entity: "DeviationFile", entityId: String(deviationId), userId, metadata: { files: created.map((f) => f.id) } },
        tx,
      );
      return created;
    });
  } catch (err) {
    removeFromDisk(files);
    throw err;
  }
}

export async function getFileForDownload(deviationId: number, fileId: string) {
  const file = await prisma.deviationFile.findFirst({
    where: { id: fileId, deviationId, deviation: { deletedAt: null } },
  });
  if (!file) throw new AppError("Arquivo não encontrado.", 404);
  const absolutePath = resolveStoredPath(file.storedPath);
  if (!fs.existsSync(absolutePath)) throw new AppError("Arquivo não encontrado em disco.", 404);
  return { absolutePath, originalName: file.originalName };
}

// Remove o registro (com auditoria) e, só depois do commit, o arquivo em disco.
// Idempotente: remover um anexo que já não existe responde sucesso.
export async function deleteFile(deviationId: number, fileId: string, userId?: string) {
  const removed = await withTransaction(async (tx) => {
    const file = await tx.deviationFile.findFirst({ where: { id: fileId, deviationId } });
    if (!file) return null;
    await tx.deviationFile.delete({ where: { id: file.id } });
    await logAudit({ action: "DELETE", entity: "DeviationFile", entityId: file.id, userId, metadata: { deviationId } }, tx);
    return file;
  });
  if (removed) fs.rm(resolveStoredPath(removed.storedPath), { force: true }, () => undefined);
}
