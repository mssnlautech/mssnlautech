export declare const ORIGINAL_HOST: string;
export declare function validateOriginalUrl(value: unknown): string | undefined;
export declare function findUnsafeContent(source: string, fileExists?: (publicPath: string) => boolean): string[];
export declare function originalUrlIn(source: string): string | undefined;
