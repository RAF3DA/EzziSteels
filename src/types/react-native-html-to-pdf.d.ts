// Ambient types for react-native-html-to-pdf, which ships plain JS with no
// TypeScript definitions and has no @types package.
//
// Only the options the app passes are declared. `filePath` is optional in the
// return type because the library can resolve without one on failure — callers
// must check it.

declare module 'react-native-html-to-pdf' {
  export interface ConvertOptions {
    html: string;
    fileName?: string;
    /** 'Downloads', or a path relative to the app's documents directory. */
    directory?: string;
    base64?: boolean;
    width?: number;
    height?: number;
    padding?: number;
    bgColor?: string;
  }

  export interface ConvertResult {
    filePath?: string;
    base64?: string;
  }

  const RNHTMLtoPDF: {
    convert(options: ConvertOptions): Promise<ConvertResult>;
  };

  export default RNHTMLtoPDF;
}
