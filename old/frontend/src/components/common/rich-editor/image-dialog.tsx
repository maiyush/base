import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowCounterClockwiseIcon,
  LockSimpleIcon,
  LockSimpleOpenIcon,
  WarningIcon,
} from '@phosphor-icons/react'
import * as React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { useDebouncedValue } from '#/hooks/use-debounced-value'
import { useDismissableDialog } from '#/hooks/use-open-on-request'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { detached } from '#/lib/detached'
import type { DialogHandle } from '#/lib/dialog-handle'
import { messages } from '#/lib/validator-messages'
import { m } from '#/paraglide/messages.js'
import type { ImageAttributes, Merge } from '@lowcodejs/shared'

import type { ImageFormType } from './image-dialog-fields'
import {
  AdvancedFields,
  IconAction,
  ImageAlignInput,
  ImageDialogFormValidator,
  ImagePreview,
  ImageSrcInput,
  LinkFields,
  PixelField,
  PixelFieldLabel,
  TextField,
} from './image-dialog-fields'
import { uploadFile } from './upload'

// `onSubmit` collides with the trigger's DOM attribute, and `Merge` intersects a
// conflicting key instead of overriding it (dialog-pattern, rule 15).
type ImageDialogProps = Merge<
  Merge<
    Omit<React.ComponentProps<typeof DialogTrigger>, 'onSubmit'>,
    {
      readonly defaultValues?: Partial<ImageAttributes>
      readonly onSubmit: (attributes: ImageAttributes) => void
    }
  >,
  {
    /**
     * Who opens it when there is no user click. See `createDialogHandle`
     * in `lib/dialog-handle`: a trigger mounted in the same commit has no
     * `onClick` yet, and the caller's `ref.click()` opens nothing.
     */
    readonly handle?: DialogHandle
  }
>

type Natural = { readonly width: number; readonly height: number }

/** The natural size and the address that was measured. */
type Measured = Merge<Natural, { readonly src: string }>

function emptyValues(): ImageFormType {
  return {
    src: '',
    alt: null,
    title: null,
    width: null,
    height: null,
    border: null,
    hspace: null,
    vspace: null,
    align: null,
    href: null,
    target: null,
    id: null,
    class: null,
  }
}

function toFormValues(
  defaultValues: Partial<ImageAttributes> | undefined,
): ImageFormType {
  return { ...emptyValues(), ...defaultValues }
}

export function ImageDialog({
  ref,
  handle,
  defaultValues,
  onSubmit,
  ...rest
}: ImageDialogProps): React.JSX.Element {
  return (
    <Dialog handle={handle}>
      {/* Opened through `handle`: no trigger to render. */}
      {!handle && (
        <DialogTrigger
          {...rest}
          ref={ref}
        />
      )}
      <DialogContent
        data-slot="editor-image-dialog"
        data-testid="rich-editor-image-dialog"
        className="sm:max-w-4xl"
      >
        <ImageDialogForm
          defaultValues={defaultValues}
          isEditing={Boolean(defaultValues?.src)}
          onSubmit={onSubmit}
        />
      </DialogContent>
    </Dialog>
  )
}

function ImageDialogForm({
  defaultValues,
  isEditing,
  onSubmit,
}: {
  readonly defaultValues?: Partial<ImageAttributes>
  readonly isEditing: boolean
  readonly onSubmit: (attributes: ImageAttributes) => void
}): React.JSX.Element {
  const { closeRef, close } = useDismissableDialog()
  const [uploading, setUploading] = React.useState(false)
  // The measurement keeps the measured address: one from another address does not
  // count, and swapping the image resets the measurement without `setState` in the
  // effect (react.dev/learn/you-might-not-need-an-effect).
  const [measured, setMeasured] = React.useState<Measured | null>(null)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const form = useForm<ImageFormType>({
    resolver: zodResolver(ImageDialogFormValidator, { error: messages.error }),
    defaultValues: toFormValues(defaultValues),
    mode: 'onTouched',
  })

  const source = useWatch({ control: form.control, name: 'src' })
  // The typed address does not go straight to `new Image()` nor to the preview:
  // without the wait, every keystroke fires a request, and typing a long path
  // floods the network with 404s before the address exists.
  const debouncedSource = useDebouncedValue(source, 500)

  // The address the dialog opened with. It only fills the dimensions when the
  // image **changes** in here: filling them on open too would turn a plain
  // `![](src)` into `<img width height>` just by opening the properties and
  // saving without touching anything.
  const openedWithRef = React.useRef(form.getValues('src'))

  let natural: Natural | null = null
  if (measured && measured.src === debouncedSource) natural = measured

  React.useEffect(() => {
    if (!debouncedSource) return

    let cancelled = false
    const probe = new window.Image()
    probe.onload = (): void => {
      if (cancelled) return
      const size = { width: probe.naturalWidth, height: probe.naturalHeight }
      setMeasured({ ...size, src: debouncedSource })

      if (debouncedSource === openedWithRef.current) return
      // New image, new dimensions: both, not only the empty ones. Swapping the
      // image while keeping the previous width would leave the height describing the
      // old image's aspect ratio.
      form.setValue('width', size.width)
      form.setValue('height', size.height)
    }
    probe.src = debouncedSource

    return (): void => {
      cancelled = true
    }
  }, [debouncedSource, form])

  function handleValid(values: ImageFormType): void {
    onSubmit(values)
    close()
  }

  async function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0]
    if (!file) return

    setUploading(true)
    try {
      const url = await uploadFile(file)
      form.setValue('src', url, { shouldValidate: true, shouldDirty: true })
    } catch {
      toast.error(m.editor_image_dialog_error_uploading_image(), {
        id: 'rich-editor-image-upload',
      })
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  function pickFile(): void {
    fileRef.current?.click()
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    // `DialogContent` goes out in a DOM portal, but it is still a child in the React
    // tree, and React event propagation follows the tree, not the DOM.
    // Without stopping here, saving the image also submitted the form that hosts
    // the editor (the kanban card, the table row).
    event.stopPropagation()
    void form.handleSubmit(handleValid)(event)
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{m.editor_image_dialog_image_properties()}</DialogTitle>
        <DialogDescription>
          {m.editor_image_dialog_upload_file_enter_address_adjust()}
        </DialogDescription>
      </DialogHeader>

      {/* A single file input for the two buttons that trigger it. */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={detached(handleFileChange)}
      />

      <div className="grid flex-1 auto-rows-min gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)]">
        {/* The tabs only swap the form. The preview stays outside them: inside,
            it vanished in two of the three and the modal height jumped on every click. */}
        <Tabs defaultValue="image">
          <TabsList variant="line">
            <TabsTrigger value="image">
              {m.editor_image_dialog_image()}
            </TabsTrigger>
            <TabsTrigger value="link">
              {m.editor_image_dialog_link()}
            </TabsTrigger>
            <TabsTrigger value="advanced">
              {m.editor_image_dialog_advanced()}
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="image"
            className="min-h-96 pt-4"
          >
            <ImageInfoFields
              form={form}
              natural={natural}
              uploading={uploading}
              onPickFile={pickFile}
            />
          </TabsContent>

          <TabsContent
            value="link"
            className="min-h-96 pt-4"
          >
            <LinkFields control={form.control} />
          </TabsContent>

          <TabsContent
            value="advanced"
            className="min-h-96 pt-4"
          >
            <AdvancedFields control={form.control} />
          </TabsContent>
        </Tabs>

        <ImagePreview
          control={form.control}
          source={debouncedSource}
          uploading={uploading}
          onPickFile={pickFile}
        />
      </div>

      <DialogFooter>
        {/* Disabled without an image: without this the click fails validation and
            it looks like the button does nothing. */}
        <Button
          type="submit"
          disabled={!source || uploading}
        >
          {isEditing && m.common_save()}
          {!isEditing && m.editor_image_dialog_insert()}
        </Button>
        <DialogClose
          render={
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
            />
          }
        >
          {m.common_cancel()}
        </DialogClose>
      </DialogFooter>
    </form>
  )
}

// --- Image tab ---

function ImageInfoFields({
  form,
  natural,
  uploading,
  onPickFile,
}: {
  readonly form: UseFormReturn<ImageFormType>
  readonly natural: Natural | null
  readonly uploading: boolean
  readonly onPickFile: () => void
}): React.JSX.Element {
  const [locked, setLocked] = React.useState(true)

  const align = useWatch({ control: form.control, name: 'align' })
  const alt = useWatch({ control: form.control, name: 'alt' })
  const isCentered = align === 'center'

  function applyRatio(
    dimension: 'width' | 'height',
    value: number | null,
  ): void {
    if (!locked || value === null) return
    if (!natural || natural.width === 0 || natural.height === 0) return

    const ratio = natural.width / natural.height
    if (dimension === 'width') {
      form.setValue('height', Math.round(value / ratio))
      return
    }
    form.setValue('width', Math.round(value * ratio))
  }

  function resetDimensions(): void {
    if (!natural) return
    form.setValue('width', natural.width)
    form.setValue('height', natural.height)
  }

  let dimensionsHint = m.editor_image_dimensions_load()
  if (natural) {
    dimensionsHint = m.editor_image_dimensions_original(natural)
    if (locked)
      dimensionsHint = m.editor_image_dimensions_original_locked(natural)
  }

  return (
    <FieldGroup className="gap-5">
      <AppField
        name="src"
        control={form.control}
      >
        <ImageSrcInput
          uploading={uploading}
          onPickFile={onPickFile}
        />
      </AppField>

      <TextField
        control={form.control}
        name="alt"
        label={m.editor_image_dialog_alternative_text()}
        placeholder={m.editor_image_dialog_describe_image()}
        description={
          <>
            {!alt && (
              <FieldDescription className="flex items-center gap-1.5">
                <WarningIcon className="size-3.5 shrink-0" />
                {m.editor_image_dialog_without_screen_reader_only_announces()}
              </FieldDescription>
            )}
            {alt && (
              <FieldDescription>
                {m.editor_image_dialog_read_people_who_use_screen()}
              </FieldDescription>
            )}
          </>
        }
      />

      <Field>
        <FieldLabel htmlFor="image-dialog-width">
          {m.editor_image_dialog_dimensions_px()}
        </FieldLabel>
        <div className="flex items-center gap-2">
          <PixelField
            control={form.control}
            name="width"
            label={m.editor_image_dialog_width()}
            onCommit={(value) => applyRatio('width', value)}
          />
          <span className="text-muted-foreground shrink-0 text-sm">×</span>
          <PixelField
            control={form.control}
            name="height"
            label={m.editor_image_dialog_height()}
            onCommit={(value) => applyRatio('height', value)}
          />
          <IconAction
            icon={LockSimpleIcon}
            altIcon={LockSimpleOpenIcon}
            pressed={locked}
            label={m.editor_image_dialog_aspect_ratio_locked()}
            altLabel={m.editor_image_dialog_free_aspect_ratio()}
            disabled={!natural}
            onClick={() => setLocked((current) => !current)}
          />
          <IconAction
            icon={ArrowCounterClockwiseIcon}
            label={m.editor_image_dialog_original_size()}
            disabled={!natural}
            onClick={resetDimensions}
          />
        </div>
        <FieldDescription>{dimensionsHint}</FieldDescription>
      </Field>

      <Field>
        <FieldLabel htmlFor="image-dialog-border">
          {m.editor_image_dialog_border_spacing_px()}
        </FieldLabel>
        <div className="grid grid-cols-3 gap-2">
          <PixelField
            control={form.control}
            name="border"
            label={m.editor_image_dialog_border()}
          >
            <PixelFieldLabel name="border">
              {m.editor_image_dialog_border()}
            </PixelFieldLabel>
          </PixelField>
          <PixelField
            control={form.control}
            name="hspace"
            label={m.editor_image_dialog_horizontal()}
            disabled={isCentered}
          >
            <PixelFieldLabel name="hspace">
              {m.editor_image_dialog_horizontal()}
            </PixelFieldLabel>
          </PixelField>
          <PixelField
            control={form.control}
            name="vspace"
            label={m.editor_image_dialog_vertical()}
          >
            <PixelFieldLabel name="vspace">
              {m.editor_image_dialog_vertical()}
            </PixelFieldLabel>
          </PixelField>
        </div>
        {isCentered && (
          <FieldDescription>
            {m.editor_image_dialog_centered_uses_automatic_margin_so()}
          </FieldDescription>
        )}
      </Field>

      <AppField
        name="align"
        control={form.control}
      >
        <ImageAlignInput />
      </AppField>
    </FieldGroup>
  )
}
