/**
 * `dmn-js` ships without types. This is the slice of the Modeler the BPM Modeler uses:
 * import, serialize, switch views and destroy.
 */
declare module 'dmn-js/lib/Modeler' {
  export type DmnImportResult = { warnings: Array<Error> }
  export type DmnSaveResult = { xml?: string }
  /** A file view: the DRD or the editor of an element (table...). */
  export type DmnView = { type: string; element: unknown }

  export default class DmnModeler {
    constructor(options: { container: HTMLElement; height?: string | number })
    importXML(xml: string): Promise<DmnImportResult>
    saveXML(options?: { format?: boolean }): Promise<DmnSaveResult>
    getViews(): Array<DmnView>
    open(view: DmnView): Promise<unknown>
    destroy(): void
  }
}
