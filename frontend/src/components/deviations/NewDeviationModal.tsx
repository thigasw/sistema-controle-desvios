import { DeviationFormModal } from "./DeviationFormModal";

export function NewDeviationModal({
  open,
  onClose,
  presetDriverId,
}: {
  open: boolean;
  onClose: () => void;
  presetDriverId?: string;
}) {
  return <DeviationFormModal open={open} onClose={onClose} presetDriverId={presetDriverId} />;
}
