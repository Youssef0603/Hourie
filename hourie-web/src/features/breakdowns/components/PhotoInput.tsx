import { localized, operationPhrase as t } from '../../../i18n/operations'
import { compressImages } from '../../../shared/compressImage'

/** Up to five photos; on a phone this offers the camera. */
export function PhotoInput({ photos, onChange }: { photos: File[]; onChange: (photos: File[]) => void }) {
  return (
    <label className="field-wide">
      <span>{t('Photos (5 maximum)')}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => void compressImages(Array.from(event.target.files ?? []).slice(0, 5)).then(onChange)} />
      {photos.length > 0 && <small className="breakdown-hint">{localized(`${photos.length} photo(s) choisie(s)`, `${photos.length} صور مختارة`)}</small>}
    </label>
  )
}
