import { useState, type FormEvent } from "react";
import { operationPhrase } from "../../i18n/operations";
import { ActionIcon } from "./ActionIcon";
import { Modal } from "./Modal";
import { todayIso } from "../renewal";
import "./renewal.css";

/**
 * Closes a followed record (a bond released by the bank, a cancelled
 * policy): a date and an optional note. The record stays in the history
 * but no longer sends reminders.
 */
export function CloseRecordDialog({
  title,
  intro,
  dateLabel,
  submitLabel,
  allowFutureDate = false,
  onClose,
  onSubmit,
}: {
  title: string;
  intro: string;
  dateLabel: string;
  submitLabel: string;
  allowFutureDate?: boolean;
  onClose: () => void;
  onSubmit: (date: string, note: string | null) => Promise<void>;
}) {
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSubmit(date, note.trim() || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : operationPhrase("Impossible d’enregistrer."));
      setSaving(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose} size="site">
      <form className="renewal-form close-record-form" onSubmit={submit}>
        <p className="renewal-previous">
          <ActionIcon name="inbox" />
          {intro}
        </p>
        {error && (
          <div className="form-alert field-wide" role="alert">
            {error}
          </div>
        )}
        <label className="renewal-date">
          <span>{dateLabel}</span>
          <input
            required
            type="date"
            max={allowFutureDate ? undefined : todayIso()}
            value={date}
            disabled={saving}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label className="field-wide">
          {operationPhrase("Motif (facultatif)")}
          <textarea
            rows={2}
            maxLength={500}
            value={note}
            disabled={saving}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <div className="maintenance-form-actions">
          <button className="primary-button save-button" type="submit" disabled={saving}>
            <ActionIcon name="inbox" />
            {saving ? operationPhrase("Enregistrement…") : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
