import { Modal } from "./Modal";

export function ConfirmDialog({
  open,
  message,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title="Confirmação" maxWidth="max-w-md">
      <p className="text-sm text-gray-700">{message}</p>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onCancel} className="px-4 py-2 rounded-xl text-sm font-semibold bg-gray-100 hover:bg-gray-200 text-gray-700">
          Cancelar
        </button>
        <button onClick={onConfirm} className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-700 text-white">
          Confirmar
        </button>
      </div>
    </Modal>
  );
}
