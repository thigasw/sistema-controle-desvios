import { useCallback, useEffect, useRef } from "react";
import axios from "axios";
import { newIdempotencyKey } from "../api/client";

// Uma chave de idempotência por "sessão" de formulário (gerada ao abrir o modal). Todas as
// tentativas de salvar a mesma ação reutilizam a chave — se a 1ª requisição chegou ao servidor mas a
// resposta se perdeu (rede caiu, timeout), a 2ª recebe o mesmo resultado em vez de duplicar o registro.
// Quando o servidor REJEITA de forma definitiva (4xx, exceto 409 "em processamento"), a chave é
// trocada: o usuário vai corrigir o formulário e a próxima tentativa é uma requisição nova.
export function useIdempotencyKey(open: boolean) {
  const keyRef = useRef(newIdempotencyKey());

  useEffect(() => {
    if (open) keyRef.current = newIdempotencyKey();
  }, [open]);

  const current = useCallback(() => keyRef.current, []);
  const rotateIfRejected = useCallback((err: unknown) => {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status && status >= 400 && status < 500 && status !== 409) keyRef.current = newIdempotencyKey();
  }, []);

  return { current, rotateIfRejected };
}
