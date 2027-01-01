export type ModelState =
  /** In der Browser-Vorschau gibt es kein Modell. */
  | { status: 'unsupported' }
  | { status: 'absent'; problem?: string }
  | { status: 'downloading'; progress: number }
  | { status: 'checking'; progress: number }
  | { status: 'ready' };
