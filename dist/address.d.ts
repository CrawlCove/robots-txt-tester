/** Thrown when what was typed cannot be a web address. The message is written for the person who typed it. */
export declare class NotAnAddressError extends Error {
    constructor(typed: string);
}
/**
 * The full URL somebody meant. `example.com` gets https, `localhost:3000` gets
 * http, and quotes, <angle brackets> and slips in "https://" are put right.
 */
export declare function startUrl(typed: string): string;
