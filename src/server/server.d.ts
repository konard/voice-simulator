/**
 * Type definitions for the voice-simulator HTTP API (Node.js only).
 */

import type { Server } from 'node:http';
import type { Engine, EngineName, SynthesizeOptions } from '../index.d.ts';

export declare class HttpError extends Error {
  constructor(status: number, message: string);
  status: number;
}

/** Create the HTTP server (call `.listen(port)` to start it). */
export declare function createVoiceServer(options?: {
  version?: string;
  /** HTML served at "/". */
  index?: string;
  /**
   * The engine of every request (default 'auto'), created once; a request
   * with `engine=js` renders with the JavaScript engine.
   */
  engine?: EngineName | Engine;
  /** Native threads for complete 3D renders. */
  threads?: number | 'auto';
}): Server;

/** Validate synthesis parameters from a query string or JSON body. */
export declare function synthesisOptions(params: Record<string, unknown>): {
  text: string;
  options: SynthesizeOptions;
};

/**
 * Validate the output encoding from a query string or JSON body
 * (`format`, `bitDepth`, `float`); 16-bit WAV by default.
 */
export declare function encodingOptions(params: Record<string, unknown>): {
  format: 'wav' | 'flac' | 'aiff' | 'au' | 'raw';
  bitDepth: number;
  float: boolean;
};

/** Minimal HTML page with a form that plays /api/stream. */
export declare const INDEX_PAGE: string;
