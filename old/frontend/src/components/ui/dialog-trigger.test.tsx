import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AlertDialog, AlertDialogTrigger } from '#/components/ui/alert-dialog'
import { Dialog, DialogTrigger } from '#/components/ui/dialog'
import { Sheet, SheetTrigger } from '#/components/ui/sheet'

describe('dialog triggers in components/ui', () => {
  it('render the Base UI trigger as is, with no app behavior on top', () => {
    const html = renderToStaticMarkup(
      <>
        <Dialog>
          <DialogTrigger>Abrir</DialogTrigger>
        </Dialog>
        <Sheet>
          <SheetTrigger>Abrir</SheetTrigger>
        </Sheet>
        <AlertDialog>
          <AlertDialogTrigger>Abrir</AlertDialogTrigger>
        </AlertDialog>
      </>,
    )
    expect(html.match(/<button/g)).toHaveLength(3)
    expect(html).not.toContain('hidden=""')
    expect(html).not.toContain('aria-hidden')
    expect(html).not.toContain('tabindex="-1"')
  })
})
