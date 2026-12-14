// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { describe, expect, it } from 'vitest'

import { AppField } from '#/integrations/react-hook-form/app-field'

import { ImageField } from './image-field'

function Form(): React.JSX.Element {
  const form = useForm<{ logoFile: Array<File> }>({
    defaultValues: { logoFile: [] },
  })
  return (
    <AppField
      name="logoFile"
      control={form.control}
    >
      <ImageField
        label="Logo"
        placeholder="Arraste ou selecione o logo"
        onUploaded={() => {}}
      />
    </AppField>
  )
}

describe('ImageField', () => {
  it('takes a single image under its label', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { container } = render(
      <QueryClientProvider client={client}>
        <Form />
      </QueryClientProvider>,
    )
    expect(screen.getByText('Logo')).toBeTruthy()
    const input = container.querySelector('input[type="file"]')
    expect(input?.getAttribute('accept')).toBe('image/*')
    expect(input?.hasAttribute('multiple')).toBe(false)
  })
})
