import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";

const uploadRoot = path.resolve(process.cwd(), env.uploadDir);
if (!fs.existsSync(uploadRoot)) fs.mkdirSync(uploadRoot, { recursive: true });

// Lista de permissões (não de bloqueio): só formatos esperados como evidência de um desvio.
// HTML, SVG, scripts e executáveis ficam de fora — um arquivo desses, baixado e aberto, poderia
// executar código no navegador/máquina de quem abre.
const ALLOWED_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".bmp",
  ".pdf", ".txt", ".csv",
  ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods",
  ".mp4", ".mov", ".avi", ".mkv", ".webm", ".3gp",
  ".mp3", ".wav", ".ogg", ".m4a",
  ".zip",
]);

export function isAllowedUpload(originalName: string) {
  return ALLOWED_EXTENSIONS.has(path.extname(originalName).toLowerCase());
}

// O ID do desvio vem da URL e vira nome de diretório: aceitar qualquer string permitiria
// travessia de diretório ("../../algum-lugar", já que o Express decodifica %2F nos params).
// Só inteiros positivos passam — o diretório final é sempre um filho direto de uploadRoot.
export function deviationUploadDir(rawId: string) {
  if (!/^\d{1,10}$/.test(rawId)) throw new AppError("ID de desvio inválido.", 400);
  const dir = path.join(uploadRoot, rawId);
  if (path.dirname(dir) !== uploadRoot) throw new AppError("ID de desvio inválido.", 400);
  return dir;
}

// Resolve um caminho salvo no banco garantindo que ele continue dentro de uploadRoot
// (defesa em profundidade caso um storedPath adulterado chegue ao banco).
export function resolveStoredPath(storedPath: string) {
  const absolute = path.resolve(uploadRoot, storedPath);
  if (!absolute.startsWith(uploadRoot + path.sep)) throw new AppError("Arquivo não encontrado.", 404);
  return absolute;
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    try {
      const dir = deviationUploadDir(String(req.params.id));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    } catch (err) {
      cb(err as Error, "");
    }
  },
  filename: (_req, file, cb) => {
    // O nome em disco nunca usa o nome enviado pelo usuário (só a extensão, já validada).
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 10 }, // 15MB por arquivo, 10 por envio
  fileFilter: (_req, file, cb) => {
    if (!isAllowedUpload(file.originalname)) {
      return cb(new AppError(`Tipo de arquivo não permitido: ${path.extname(file.originalname) || "(sem extensão)"}`, 415));
    }
    cb(null, true);
  },
});

export { uploadRoot };
