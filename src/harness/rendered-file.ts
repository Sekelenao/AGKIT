export interface RenderedFile {
  readonly relativePath: string;
  readonly content: string;
  readonly mode?: number;
}
