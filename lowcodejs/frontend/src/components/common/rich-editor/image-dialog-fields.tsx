import {
  AlignLeftIcon,
  AlignRightIcon,
  ImageIcon,
  ProhibitIcon,
  TextAlignCenterIcon,
  UploadSimpleIcon,
  WarningIcon,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import * as React from 'react'
import { useWatch } from 'react-hook-form'
import type { Control } from 'react-hook-form'

import {
  NumberFieldInput,
  NumberField as NumberFieldRoot,
} from '#/components/common/number-field'
import { SwitchCard } from '#/components/common/switch-card'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Spinner } from '#/components/ui/spinner'
import { Toggle } from '#/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { errorId, invalidProps } from '#/lib/form-a11y'
import { m } from '#/paraglide/messages.js'
import type { ImageAlign, Infer } from '@lowcodejs/shared'
import { RichTextImage, blankToNull, safeHref, z } from '@lowcodejs/shared'

/**
 * What counts as an image address: an absolute URL, a path of this
 * installation or a data URL. `z.url()` would reject the relative path, which is
 * exactly what the local storage returns.
 */
const IMAGE_SOURCE_PATTERN = /^(https?:\/\/|\/|data:image\/)\S+$/i

/**
 * The rich text editor image properties dialog. None of this travels as a
 * field: everything becomes `<img>` inside the content, which the backend stores
 * as a string; it mirrors `ImageAttributes` from `shared/src/rich-text-schema.ts`.
 * The link goes through the shared `safeHref`.
 */
const ImageDialogFormValidator = z.object({
  src: z.string().trim().min(1).max(2048).regex(IMAGE_SOURCE_PATTERN),
  alt: FormSchema.nullableText(),
  title: FormSchema.nullableText(),
  width: z.number().int().min(1).max(10000).nullable(),
  height: z.number().int().min(1).max(10000).nullable(),
  border: z.number().int().min(0).max(100).nullable(),
  hspace: z.number().int().min(0).max(500).nullable(),
  vspace: z.number().int().min(0).max(500).nullable(),
  align: z.enum(['left', 'center', 'right']).nullable(),
  href: blankToNull(safeHref().nullable()),
  target: z.enum(['_blank']).nullable(),
  id: FormSchema.nullableText(),
  class: FormSchema.nullableText(),
})

type ImageFormType = Infer<typeof ImageDialogFormValidator>

/** An alignment option: `null` is "Nenhum". */
type AlignChoice = {
  readonly value: ImageAlign | null
  readonly label: string
  readonly icon: Icon
}

const ALIGN_CHOICES: ReadonlyArray<AlignChoice> = [
  {
    value: null,
    get label(): string {
      return m.editor_image_align_none()
    },
    icon: ProhibitIcon,
  },
  {
    value: 'left',
    get label(): string {
      return m.editor_image_align_left()
    },
    icon: AlignLeftIcon,
  },
  {
    value: 'center',
    get label(): string {
      return m.editor_image_align_center()
    },
    icon: TextAlignCenterIcon,
  },
  {
    value: 'right',
    get label(): string {
      return m.editor_image_align_right()
    },
    icon: AlignRightIcon,
  },
]

/** The same caps as `ImageDialogFormValidator`, so the field clamps first. */
const LIMITS = {
  width: 10000,
  height: 10000,
  border: 100,
  hspace: 500,
  vspace: 500,
} as const

type PixelFieldName = 'width' | 'height' | 'border' | 'hspace' | 'vspace'

/** The visible label of a `PixelField`. */
function PixelFieldLabel({
  name,
  children,
}: {
  readonly name: PixelFieldName
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <FieldLabel
      htmlFor={`image-dialog-${name}`}
      className="text-muted-foreground text-xs"
    >
      {children}
    </FieldLabel>
  )
}

function PixelField({
  control,
  name,
  label,
  disabled = false,
  onCommit,
  children,
}: {
  readonly control: Control<ImageFormType>
  readonly name: PixelFieldName
  readonly label: string
  readonly disabled?: boolean
  readonly onCommit?: (value: number | null) => void
  /** The visible label (`PixelFieldLabel`), when the field has one. */
  readonly children?: React.ReactNode
}): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <ImagePixelInput
        name={name}
        label={label}
        disabled={disabled}
        onCommit={onCommit}
      >
        {children}
      </ImagePixelInput>
    </AppField>
  )
}

function IconAction({
  icon: Icon,
  altIcon: AltIcon,
  pressed,
  label,
  altLabel,
  disabled = false,
  onClick,
}: {
  readonly icon: Icon
  readonly altIcon?: Icon
  /** With a value, the button is a Toggle (`aria-pressed` comes from it). */
  readonly pressed?: boolean
  readonly label: string
  readonly altLabel?: string
  readonly disabled?: boolean
  readonly onClick: () => void
}): React.JSX.Element {
  const active = pressed ?? false

  let CurrentIcon = Icon
  if (AltIcon && !active) CurrentIcon = AltIcon

  let currentLabel = label
  if (altLabel && !active) currentLabel = altLabel

  // `focusableWhenDisabled`: when disabled, the button still gets focus and
  // hover, and the Tooltip opens explaining what it would do.
  const button = (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="shrink-0 data-pressed:bg-muted"
      focusableWhenDisabled
    />
  )

  let trigger = (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="shrink-0"
      aria-label={currentLabel}
      disabled={disabled}
      focusableWhenDisabled
      onClick={onClick}
    >
      <CurrentIcon />
    </Button>
  )
  if (pressed !== undefined) {
    trigger = (
      <Toggle
        render={button}
        aria-label={currentLabel}
        pressed={pressed}
        onPressedChange={onClick}
        disabled={disabled}
      >
        <CurrentIcon />
      </Toggle>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side="bottom">{currentLabel}</TooltipContent>
    </Tooltip>
  )
}

/** ToggleGroup works with strings; "Nenhum" (`null`) becomes `none`. */
function alignKey(value: ImageAlign | null): string {
  return value ?? 'none'
}

function AlignButton({
  choice,
}: {
  readonly choice: AlignChoice
}): React.JSX.Element {
  const Icon = choice.icon

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ToggleGroupItem
            value={alignKey(choice.value)}
            aria-label={choice.label}
          >
            <Icon />
          </ToggleGroupItem>
        }
      />
      <TooltipContent side="bottom">{choice.label}</TooltipContent>
    </Tooltip>
  )
}

function ImagePreview({
  control,
  source,
  uploading,
  onPickFile,
}: {
  readonly control: Control<ImageFormType>
  readonly source: string
  readonly uploading: boolean
  readonly onPickFile: () => void
}): React.JSX.Element {
  const values = useWatch({ control })
  const [failed, setFailed] = React.useState(false)
  const style: React.CSSProperties = RichTextImage.buildStyleObject(values)

  // The chosen aspect ratio, scaled to the column. The pixel height does not fit
  // here (see the `h-auto` below), but without this the preview kept the original
  // ratio even with the lock off, and it looked like it did not unlock.
  const { width, height } = values
  if (width && width > 0 && height && height > 0) {
    style.aspectRatio = `${width} / ${height}`
  }

  // A new address clears the previous failure. In render, not in an effect: the
  // effect painted a frame with the error notice over the new image.
  const [failedSource, setFailedSource] = React.useState(source)
  if (failedSource !== source) {
    setFailedSource(source)
    setFailed(false)
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-sm font-medium">
        {m.editor_image_dialog_preview()}
      </span>

      {!source && (
        <Empty className="min-h-64 border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {uploading && <Spinner />}
              {!uploading && <ImageIcon />}
            </EmptyMedia>
            <EmptyTitle>{m.editor_image_dialog_no_image()}</EmptyTitle>
            <EmptyDescription>
              {m.editor_image_dialog_upload_file_paste_address_see()}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              type="button"
              variant="outline"
              onClick={onPickFile}
              disabled={uploading}
            >
              <UploadSimpleIcon data-icon="inline-start" />
              {m.editor_image_dialog_upload_file()}
            </Button>
          </EmptyContent>
        </Empty>
      )}

      {source && failed && (
        <Empty className="border-destructive/40 text-destructive min-h-64 border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WarningIcon />
            </EmptyMedia>
            <EmptyTitle>{m.editor_image_dialog_could_not_load()}</EmptyTitle>
            <EmptyDescription className="text-destructive/80">
              {m.editor_image_dialog_address_did_not_return_image()}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {source && !failed && (
        <div className="bg-background max-h-96 min-h-64 overflow-hidden rounded-lg border p-3">
          <img
            src={source}
            alt={values.alt ?? ''}
            width={values.width ?? undefined}
            height={values.height ?? undefined}
            style={style}
            // `h-auto` cancels the `height` attribute **here**: the column is narrow,
            // so the width falls to `max-w-full` and a fixed height would distort
            // every large image. The preview shows how the image behaves in the
            // text; the fields say the pixel size.
            className="h-auto max-w-full"
            onError={() => setFailed(true)}
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {m.editor_image_preview_text()}
          </p>
          <div className="clear-both" />
        </div>
      )}
    </div>
  )
}

// --- Link tab ---

function LinkFields({
  control,
}: {
  readonly control: Control<ImageFormType>
}): React.JSX.Element {
  return (
    <FieldGroup className="gap-5">
      <TextField
        control={control}
        name="href"
        label={m.editor_image_dialog_link_address()}
        placeholder="https://exemplo.com"
        description={
          <FieldDescription>
            {m.editor_image_dialog_link_image_becomes_clickable_published()}
          </FieldDescription>
        }
      />

      <AppField
        name="target"
        control={control}
      >
        <ImageTargetInput />
      </AppField>
    </FieldGroup>
  )
}

// --- Advanced tab ---

function AdvancedFields({
  control,
}: {
  readonly control: Control<ImageFormType>
}): React.JSX.Element {
  return (
    <FieldGroup className="gap-5">
      <TextField
        control={control}
        name="id"
        label={m.editor_image_dialog_id()}
        placeholder="foto-capa"
      />
      <TextField
        control={control}
        name="class"
        label={m.editor_image_dialog_css_classes()}
        placeholder="destaque"
      />
      <TextField
        control={control}
        name="title"
        label={m.common_title()}
        placeholder={m.editor_image_dialog_shown_mouse_hover()}
        description={
          <FieldDescription>
            {m.editor_image_dialog_text_browser_shows_when_mouse()}
          </FieldDescription>
        }
      />
    </FieldGroup>
  )
}

// --- Tab text field (AppField + Field + Label + Input + error) ---

function TextField({
  control,
  name,
  label,
  placeholder,
  description,
}: {
  readonly control: Control<ImageFormType>
  readonly name: 'alt' | 'href' | 'id' | 'class' | 'title'
  readonly label: string
  readonly placeholder: string
  readonly description?: React.ReactNode
}): React.JSX.Element {
  return (
    <AppField
      name={name}
      control={control}
    >
      <ImageTextInput
        name={name}
        label={label}
        placeholder={placeholder}
        description={description}
      />
    </AppField>
  )
}

/** The image address, with the upload button at its end. */
function ImageSrcInput({
  uploading,
  onPickFile,
}: {
  readonly uploading: boolean
  readonly onPickFile: () => void
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string | null>(
    'ImageSrcInput',
  )
  const { ref: inputRef } = field
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor="image-dialog-src">
        {m.editor_image_dialog_address()}
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          name={field.name}
          ref={inputRef}
          onBlur={field.onBlur}
          onChange={(event) => field.onChange(event.target.value)}
          id="image-dialog-src"
          value={field.value ?? ''}
          placeholder="https://exemplo.com/foto.jpg"
          {...invalidProps(isInvalid, 'image-dialog-src')}
        />
        <InputGroupAddon align="inline-end">
          <Tooltip>
            <TooltipTrigger
              render={
                <InputGroupButton
                  size="icon-xs"
                  aria-label={m.editor_image_dialog_upload_file()}
                  onClick={onPickFile}
                  disabled={uploading}
                  focusableWhenDisabled
                >
                  {uploading && <Spinner />}
                  {!uploading && <UploadSimpleIcon />}
                </InputGroupButton>
              }
            />
            <TooltipContent side="top">
              {m.editor_image_dialog_upload_file()}
            </TooltipContent>
          </Tooltip>
        </InputGroupAddon>
      </InputGroup>
      {!isInvalid && (
        <FieldDescription>
          {m.editor_image_dialog_paste_address_upload_file_computer()}
        </FieldDescription>
      )}
      {isInvalid && (
        <FieldError
          id={errorId('image-dialog-src')}
          errors={errors}
        />
      )}
    </Field>
  )
}

/** The alignment of the image, one toggle per choice. */
function ImageAlignInput(): React.JSX.Element {
  const { field } = useFieldValidation<ImageAlign | null>('ImageAlignInput')
  const current = ALIGN_CHOICES.find(
    (choice) => choice.value === (field.value ?? null),
  )

  return (
    <Field>
      <FieldTitle id="image-dialog-align">
        {m.editor_image_dialog_alignment()}
      </FieldTitle>
      <div className="flex items-center gap-3">
        <ToggleGroup
          aria-labelledby="image-dialog-align"
          variant="outline"
          size="sm"
          value={[alignKey(field.value ?? null)]}
          onValueChange={(groupValue) => {
            // Single selection, always with a value: unchecking the active item
            // arrives as an empty list and is ignored.
            const next = ALIGN_CHOICES.find(
              (choice) => alignKey(choice.value) === groupValue[0],
            )
            if (next) field.onChange(next.value)
          }}
        >
          {ALIGN_CHOICES.map((choice) => (
            <AlignButton
              key={choice.label}
              choice={choice}
            />
          ))}
        </ToggleGroup>
        <span className="text-muted-foreground text-sm">{current?.label}</span>
      </div>
    </Field>
  )
}

/** One pixel measure, typed as a number and kept in its limits. */
function ImagePixelInput({
  name,
  label,
  disabled,
  onCommit,
  children,
}: {
  readonly name: PixelFieldName
  readonly label: string
  readonly disabled: boolean
  readonly onCommit?: (value: number | null) => void
  readonly children?: React.ReactNode
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<number | null>(
    'ImagePixelInput',
  )
  const { ref: inputRef } = field
  return (
    <Field
      data-invalid={isInvalid}
      className="min-w-0 flex-1 gap-1.5"
    >
      {children}
      {/* Base UI number field: `min`/`max` clamp on blur and the value
              already comes out `number | null`. No grouping: "10.000" in a pixel
              field looks like a decimal. */}
      <NumberFieldRoot
        id={`image-dialog-${name}`}
        name={field.name}
        min={0}
        max={LIMITS[name]}
        format={{ useGrouping: false }}
        disabled={disabled}
        value={field.value ?? null}
        onValueChange={(next) => {
          let value = next
          if (value !== null && !Number.isFinite(value)) value = null
          field.onChange(value)
          onCommit?.(value)
        }}
      >
        <NumberFieldInput
          ref={inputRef}
          onBlur={field.onBlur}
          inputMode="numeric"
          aria-label={label}
          {...invalidProps(isInvalid, `image-dialog-${name}`)}
          className="w-full min-w-16"
        />
      </NumberFieldRoot>
      {/* Like the other dialog fields: only `aria-invalid` marked the
              error, and the message never showed. */}
      {isInvalid && (
        <FieldError
          id={errorId(`image-dialog-${name}`)}
          errors={errors}
        />
      )}
    </Field>
  )
}

/** Opens the link in a new tab (`_blank`) or in the same one (`null`). */
function ImageTargetInput(): React.JSX.Element {
  const { field } = useFieldValidation<string | null>('ImageTargetInput')
  return (
    <SwitchCard
      id="image-dialog-target"
      title={m.editor_image_dialog_open_new_tab()}
      checked={field.value === '_blank'}
      onCheckedChange={(checked) => {
        if (checked) field.onChange('_blank')
        if (!checked) field.onChange(null)
      }}
    />
  )
}

/** A text field of the tabs: label, input, description and error. */
function ImageTextInput({
  name,
  label,
  placeholder,
  description,
}: {
  readonly name: string
  readonly label: string
  readonly placeholder: string
  readonly description?: React.ReactNode
}): React.JSX.Element {
  const { field, isInvalid, errors } = useFieldValidation<string | null>(
    'ImageTextInput',
  )
  const { ref: inputRef } = field
  return (
    <Field data-invalid={isInvalid}>
      <FieldLabel htmlFor={`image-dialog-${name}`}>{label}</FieldLabel>
      <Input
        name={field.name}
        ref={inputRef}
        onBlur={field.onBlur}
        onChange={(event) => field.onChange(event.target.value)}
        id={`image-dialog-${name}`}
        value={field.value ?? ''}
        placeholder={placeholder}
        {...invalidProps(isInvalid, `image-dialog-${name}`)}
      />
      {description}
      {isInvalid && (
        <FieldError
          id={errorId(`image-dialog-${name}`)}
          errors={errors}
        />
      )}
    </Field>
  )
}
export {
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
  type ImageFormType,
}
