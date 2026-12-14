import { GoogleDriveMappingDefaults, z } from '@lowcodejs/shared'
import type {
  AdministratorSettingShowResponse,
  GoogleDriveFields,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

/**
 * Google Drive in the browser: the access token (Google Identity Services) and the file
 * Picker. The token lives for one hour, is kept only in the memory of the call and goes to
 * the API on each request; it is never written to `localStorage` nor to a cookie.
 *
 * Both Google scripts load on demand, the first time someone uses the integration: nobody
 * who never opens the menu pays for them. The Google Picker and Identity Services calls
 * follow Google's developer docs, whose official pages were not checked (página oficial não
 * conferida: `developers.google.com` was outside the session network); the entry in
 * `_doc-lib/` is still to be written upstream (`docs/MEMORY.md`).
 */

const GIS_SCRIPT = 'https://accounts.google.com/gsi/client'
const GAPI_SCRIPT = 'https://apis.google.com/js/api.js'

/** `drive.file`: only what the user picks here or what the app creates. */
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/** The three keys the instance registered in the settings. */
export type GoogleDriveConfig = {
  readonly clientId: string
  readonly apiKey: string
  readonly appId: string
}

/** Why the flow ended without files: a result the screen reacts to, not an exception. */
export const GOOGLE_DRIVE_FAILURE = {
  /** The script did not load (offline, blocked by an extension or by the CSP). */
  UNAVAILABLE: 'unavailable',
  /** The user closed the Google window or refused the access. */
  DENIED: 'denied',
} as const

export class GoogleDriveError extends Error {
  constructor(readonly reason: 'unavailable' | 'denied') {
    super(`google-drive: ${reason}`)
  }
}

// Only what is used of the Google globals. Declared, not guessed: the browser scripts
// have no types in this project and a new dependency is not worth it for this.
type GoogleTokenClient = { requestAccessToken: (options?: object) => void }

type GooglePickerView = {
  setIncludeFolders: (value: boolean) => GooglePickerView
}

type GooglePickerBuilder = {
  setOAuthToken: (token: string) => GooglePickerBuilder
  setDeveloperKey: (key: string) => GooglePickerBuilder
  setAppId: (appId: string) => GooglePickerBuilder
  setLocale: (locale: string) => GooglePickerBuilder
  addView: (view: GooglePickerView) => GooglePickerBuilder
  enableFeature: (feature: string) => GooglePickerBuilder
  setCallback: (callback: (response: unknown) => void) => GooglePickerBuilder
  build: () => { setVisible: (visible: boolean) => void }
}

type GoogleGlobal = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string
        scope: string
        callback: (response: unknown) => void
        error_callback: (error: unknown) => void
      }) => GoogleTokenClient
    }
  }
  picker?: {
    PickerBuilder: new () => GooglePickerBuilder
    DocsView: new (viewId: string) => GooglePickerView
    ViewId: { DOCS: string }
    Feature: { MULTISELECT_ENABLED: string }
    Action: { PICKED: string }
  }
}

type GapiGlobal = { load: (api: string, callback: () => void) => void }

declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- a global augmentation only merges into `Window` as an interface
  interface Window {
    google?: GoogleGlobal
    gapi?: GapiGlobal
  }
}

const TokenResponseSchema = z.object({ access_token: z.string().min(1) })

const PickerResponseSchema = z.object({
  action: z.string(),
  docs: z.array(z.object({ id: z.string() })).optional(),
})

/** The browser half of the integration. A class, not loose functions (`typescript.md` §6). */
export class GoogleDriveBrowser {
  private static readonly scripts = new Map<string, Promise<void>>()

  /** The keys from the Setting, or `null` while the integration is off or incomplete. */
  static configOf(
    setting:
      | Pick<
          AdministratorSettingShowResponse,
          | 'GOOGLE_DRIVE_ENABLED'
          | 'GOOGLE_CLIENT_ID'
          | 'GOOGLE_API_KEY'
          | 'GOOGLE_APP_ID'
        >
      | null
      | undefined,
  ): GoogleDriveConfig | null {
    if (!setting?.GOOGLE_DRIVE_ENABLED) return null

    const clientId = setting.GOOGLE_CLIENT_ID?.trim()
    const apiKey = setting.GOOGLE_API_KEY?.trim()
    const appId = setting.GOOGLE_APP_ID?.trim()
    if (!clientId || !apiKey || !appId) return null

    return { clientId, apiKey, appId }
  }

  /**
   * The ids of the picked files. `null` is "the user closed the Picker", `[]` never happens:
   * "Selecionar" with nothing marked is not enabled by Google.
   */
  static pickedIds(response: unknown): ReadonlyArray<string> | null {
    const parsed = PickerResponseSchema.safeParse(response)
    if (!parsed.success || parsed.data.action !== 'picked') return null
    return (parsed.data.docs ?? []).map((doc) => doc.id)
  }

  /** The one-hour access token, asked in the popup of Google. */
  static async requestToken(config: GoogleDriveConfig): Promise<string> {
    await GoogleDriveBrowser.load(GIS_SCRIPT)
    const google = window.google
    if (!google) throw new GoogleDriveError('unavailable')

    return new Promise<string>((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: config.clientId,
        scope: GOOGLE_DRIVE_SCOPE,
        callback: (response) => {
          const parsed = TokenResponseSchema.safeParse(response)
          if (parsed.success) resolve(parsed.data.access_token)
          else reject(new GoogleDriveError('denied'))
        },
        error_callback: () => reject(new GoogleDriveError('denied')),
      })
      client.requestAccessToken()
    })
  }

  /**
   * Opens the Picker (files only, never folders: with `drive.file` a folder does not give
   * access to what is inside) and resolves with what was picked, `null` when closed.
   */
  static async pickFiles(
    config: GoogleDriveConfig,
    token: string,
    locale: string,
  ): Promise<ReadonlyArray<string> | null> {
    await GoogleDriveBrowser.load(GAPI_SCRIPT)
    const gapi = window.gapi
    if (!gapi) throw new GoogleDriveError('unavailable')
    await new Promise<void>((resolve) => gapi.load('picker', resolve))

    const picker = window.google?.picker
    if (!picker) throw new GoogleDriveError('unavailable')

    return new Promise<ReadonlyArray<string> | null>((resolve) => {
      const view = new picker.DocsView(picker.ViewId.DOCS).setIncludeFolders(
        false,
      )

      new picker.PickerBuilder()
        .setOAuthToken(token)
        .setDeveloperKey(config.apiKey)
        .setAppId(config.appId)
        .setLocale(locale)
        .addView(view)
        .enableFeature(picker.Feature.MULTISELECT_ENABLED)
        .setCallback((response) => {
          const parsed = PickerResponseSchema.safeParse(response)
          // Picked or cancelled are the only two endings; the others (`loaded`) keep waiting.
          if (!parsed.success) return
          if (parsed.data.action === picker.Action.PICKED) {
            resolve(GoogleDriveBrowser.pickedIds(response))
          } else if (parsed.data.action === 'cancel') {
            resolve(null)
          }
        })
        .build()
        .setVisible(true)
    })
  }

  /** One `<script>` per address, however many times it is asked. */
  private static load(src: string): Promise<void> {
    const loaded = GoogleDriveBrowser.scripts.get(src)
    if (loaded) return loaded

    const pending = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = src
      script.async = true
      script.onload = (): void => resolve()
      script.onerror = (): void => {
        // A failed load can be tried again on the next click.
        GoogleDriveBrowser.scripts.delete(src)
        reject(new GoogleDriveError('unavailable'))
      }
      document.head.appendChild(script)
    })
    GoogleDriveBrowser.scripts.set(src, pending)
    return pending
  }
}

/**
 * What the screen reads of a table's Drive mapping. The API sends `googleDriveFields` only for
 * tables saved after the integration existed, so no screen reads the key directly.
 */
export class GoogleDriveTable {
  /** The full mapping, every key `null` for a table that never saved one. */
  static mappingOf(
    table: Pick<WorkspaceTableShowResponse, 'googleDriveFields'> | undefined,
  ): GoogleDriveFields {
    return GoogleDriveMappingDefaults.of(table?.googleDriveFields)
  }

  /** Is the title mapped? Without it the menu has no row to build. */
  static isMapped(
    table: Pick<WorkspaceTableShowResponse, 'googleDriveFields'> | undefined,
  ): boolean {
    return GoogleDriveMappingDefaults.isMapped(table?.googleDriveFields)
  }
}
