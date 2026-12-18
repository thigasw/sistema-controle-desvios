import { useCallback, useRef, useState } from "react";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";

export function useConfirm() {
  const [message, setMessage] = useState<string | null>(null);
  const resolver = useRef<((value: boolean) => void) | undefined>(undefined);

  const confirm = useCallback((msg: string) => {
    setMessage(msg);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const dialog = (
    <ConfirmDialog
      open={message !== null}
      message={message ?? ""}
      onConfirm={() => {
        resolver.current?.(true);
        setMessage(null);
      }}
      onCancel={() => {
        resolver.current?.(false);
        setMessage(null);
      }}
    />
  );

  return { confirm, dialog };
}
