'use client'

import { useState, type ComponentProps } from 'react'

export function TextField({ defaultValue = '', ...props }: ComponentProps<'input'>) {
  const [value, setValue] = useState(defaultValue)
  return <input {...props} value={value} onChange={(event) => setValue(event.target.value)} />
}

export function TextArea({ defaultValue = '', ...props }: ComponentProps<'textarea'>) {
  const [value, setValue] = useState(defaultValue)
  return <textarea {...props} value={value} onChange={(event) => setValue(event.target.value)} />
}

export function Checkbox({ defaultChecked = false, ...props }: ComponentProps<'input'>) {
  const [checked, setChecked] = useState(defaultChecked)
  return <input {...props} type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
}
