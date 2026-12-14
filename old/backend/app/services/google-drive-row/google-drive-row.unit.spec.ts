import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, GoogleDriveFields } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import type { GoogleDriveFile } from '#services/google-drive/google-drive.contract'

import GoogleDriveRowService, {
  GOOGLE_DRIVE_FORMAT,
} from './google-drive-row.service'

const service = configureServiceTest({
  service: GoogleDriveRowService,
  mocks: [],
})

const FILE: GoogleDriveFile = {
  id: '1AbCdEfGhIjKlMnOpQrStUv',
  name: '  Relatório do Projeto Alfa.pdf ',
  mimeType: 'application/pdf',
  ownerName: 'Jess Hemerly',
  modifiedTime: '2026-09-10T10:00:00.000Z',
  webViewLink: 'https://drive.google.com/file/d/x/view',
  thumbnailLink: null,
}

function field(
  slug: string,
  type: Field['type'],
  extra: Partial<Field> = {},
): Field {
  return FieldFactory.makeField({ _id: `id-${slug}`, slug, type, ...extra })
}

const FIELDS: Field[] = [
  field('titulo', FIELD_TYPE.TEXT_SHORT),
  field('formato', FIELD_TYPE.DROPDOWN, {
    dropdown: [
      { id: 'pdf', label: 'PDF', color: null },
      { id: 'outro', label: 'Outro', color: null },
    ],
  }),
  field('autor', FIELD_TYPE.TEXT_SHORT),
  field('atualizado-em', FIELD_TYPE.DATE),
  field('link', FIELD_TYPE.TEXT_SHORT, { format: FIELD_FORMAT.URL }),
  field('capa', FIELD_TYPE.FILE),
]

const MAPPING: GoogleDriveFields = {
  name: 'id-titulo',
  mimeType: 'id-formato',
  owner: 'id-autor',
  modifiedTime: 'id-atualizado-em',
  link: 'id-link',
  thumbnail: 'id-capa',
}

describe('GoogleDriveRowService.payloadOf', () => {
  it('fills each mapped field from the Drive metadata', () => {
    const payload = service.payloadOf(
      FILE,
      { fields: FIELDS, googleDriveFields: MAPPING },
      'storage-1',
    )

    expect(payload).toEqual({
      titulo: 'Relatório do Projeto Alfa.pdf',
      formato: ['pdf'],
      autor: 'Jess Hemerly',
      'atualizado-em': '2026-09-10T10:00:00.000Z',
      link: 'https://drive.google.com/file/d/x/view',
      capa: ['storage-1'],
    })
  })

  it('leaves out what is not mapped, has no value, or whose field no longer fits', () => {
    const payload = service.payloadOf(
      { ...FILE, ownerName: null, modifiedTime: 'not a date' },
      {
        fields: FIELDS,
        googleDriveFields: {
          ...MAPPING,
          link: 'id-autor', // text field without the URL format: ignored
          thumbnail: null,
        },
      },
      null,
    )

    expect(payload).toEqual({
      titulo: 'Relatório do Projeto Alfa.pdf',
      formato: ['pdf'],
    })
  })

  it('writes the readable format into a text field', () => {
    const payload = service.payloadOf(
      FILE,
      {
        fields: [field('formato', FIELD_TYPE.TEXT_SHORT)],
        googleDriveFields: {
          ...MAPPING,
          name: null,
          owner: null,
          modifiedTime: null,
          link: null,
          thumbnail: null,
          mimeType: 'id-formato',
        },
      },
      null,
    )

    expect(payload).toEqual({ formato: 'PDF' })
  })
})

describe('GoogleDriveRowService.formatOf', () => {
  it.each([
    ['application/pdf', GOOGLE_DRIVE_FORMAT.PDF],
    ['application/vnd.google-apps.document', GOOGLE_DRIVE_FORMAT.DOCUMENT],
    [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      GOOGLE_DRIVE_FORMAT.DOCUMENT,
    ],
    [
      'application/vnd.google-apps.spreadsheet',
      GOOGLE_DRIVE_FORMAT.SPREADSHEET,
    ],
    [
      'application/vnd.google-apps.presentation',
      GOOGLE_DRIVE_FORMAT.PRESENTATION,
    ],
    ['image/png', GOOGLE_DRIVE_FORMAT.IMAGE],
    ['application/vnd.google-apps.folder', GOOGLE_DRIVE_FORMAT.FOLDER],
    ['application/zip', GOOGLE_DRIVE_FORMAT.OTHER],
  ])('%s', (mimeType, expected) => {
    expect(service.formatOf(mimeType)).toBe(expected)
  })
})

describe('GoogleDriveRowService with a table saved before the integration', () => {
  it('is not mapped, and builds an empty payload instead of crashing', () => {
    expect(service.isMapped(undefined)).toBe(false)
    expect(service.isMapped(null)).toBe(false)
    expect(
      service.payloadOf(
        FILE,
        { fields: FIELDS, googleDriveFields: undefined },
        null,
      ),
    ).toEqual({})
  })
})

describe('GoogleDriveRowService.incompatible', () => {
  it('lists the mapping keys whose field does not accept that metadata', () => {
    const wrong = service.incompatible(FIELDS, {
      ...MAPPING,
      modifiedTime: 'id-titulo', // text where a date is needed
      link: 'id-autor', // no URL format
      thumbnail: 'id-missing', // field of another table
    })

    expect(wrong).toEqual(['modifiedTime', 'link', 'thumbnail'])
  })

  it('accepts the mapping the template ships', () => {
    expect(service.incompatible(FIELDS, MAPPING)).toEqual([])
  })
})
