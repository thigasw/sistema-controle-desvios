// Código exibido do desvio (DEV-AAAA-NNN). Módulo próprio para quem só precisa do código não
// importar o deviationService inteiro (evita importações circulares entre serviços).
export function deviationCode(id: number, createdAt: Date) {
  return `DEV-${createdAt.getFullYear()}-${String(id).padStart(3, "0")}`;
}
