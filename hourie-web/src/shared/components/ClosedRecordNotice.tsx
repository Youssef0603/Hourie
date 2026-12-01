import { operationPhrase } from "../../i18n/operations";
import { ActionIcon } from "./ActionIcon";

/** Grey banner at the top of a closed record, with the way back if it was a mistake. */
export function ClosedRecordNotice({
  label,
  note,
  onReopen,
  reopening = false,
}: {
  label: string;
  note: string | null;
  onReopen?: () => void;
  reopening?: boolean;
}) {
  return (
    <div className="closed-record-notice" role="status">
      <span className="closed-record-notice-icon"><ActionIcon name="inbox" /></span>
      <div>
        <strong>{label}</strong>
        <small>{note || operationPhrase("Plus de rappels pour ce dossier.")}</small>
      </div>
      {onReopen && (
        <button type="button" className="secondary-button" disabled={reopening} onClick={onReopen}>
          {operationPhrase("Rouvrir")}
        </button>
      )}
    </div>
  );
}
