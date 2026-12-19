import { useId, useLayoutEffect, useRef, useState } from 'react'
import { countries, countryCode, countryName } from '../lib/countries'

export function CountryField({
  defaultValue = '',
  required = true,
  label = 'Country code',
}: {
  defaultValue?: string
  required?: boolean
  label?: string
}) {
  const [value, setValue] = useState(defaultValue)
  const code = countryCode(value)
  const ref = useRef<HTMLInputElement>(null)
  const list = useId()
  useLayoutEffect(() => {
    const input = ref.current!
    input.setCustomValidity(
      value.trim() || required ? (code ? '' : 'Choose a country by name or two-letter code.') : '',
    )
  }, [value, code, required])
  useLayoutEffect(() => {
    const input = ref.current!
    const form = input.form
    const normalize = (event: FormDataEvent) => {
      if (event.formData.has(input.name)) event.formData.set(input.name, countryCode(input.value))
    }
    form?.addEventListener('formdata', normalize)
    return () => form?.removeEventListener('formdata', normalize)
  }, [])
  return (
    <div className="field">
      <label htmlFor={list + '-input'}>{label} or name</label>
      <input
        id={list + '-input'}
        ref={ref}
        required={required}
        name="country"
        list={list}
        autoComplete="off"
        aria-describedby={list + '-hint'}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="United States or US"
      />
      <datalist id={list}>
        {countries.map((c) => (
          <option key={c.code} value={c.name}>
            {c.code}
          </option>
        ))}
      </datalist>
      <small id={list + '-hint'} className="muted" aria-live="polite">
        {code
          ? countryName(code) + ' · ' + code
          : value
            ? 'Choose a valid country'
            : required
              ? 'Enter a country name or code'
              : 'Leave blank if unknown'}
      </small>
    </div>
  )
}
