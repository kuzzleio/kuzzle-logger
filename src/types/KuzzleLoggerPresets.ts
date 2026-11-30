import pino from 'pino';

export interface BasePresetOptions<TransportOptions = Record<string, any>>
  extends pino.TransportBaseOptions<TransportOptions> {
  preset: string;
  level?: pino.LevelWithSilentOrString;
}

export interface StdoutPresetOptions<TransportOptions = Record<string, any>>
  extends BasePresetOptions<TransportOptions> {
  preset: 'stdout';
}

export interface KuzzleElasticsearchPresetOptions<TransportOptions = Record<string, any>>
  extends BasePresetOptions<TransportOptions> {
  preset: 'kuzzle-elasticsearch';
  presetOptions: {
    addKuzzleInfo?: boolean;
    esVersion?: number;
    index?: string;
    node: string;
  };
}

export interface LokiPresetOptions<TransportOptions = Record<string, any>>
  extends BasePresetOptions<TransportOptions> {
  preset: 'loki';
  presetOptions: {
    batching?: boolean;
    headers?: Record<string, string>;
    host: string;
    interval?: number;
    labels?: Record<string, string>;
    levelMap?: Record<number, string>;
    maxBufferSize?: number;
    /** Entry fields used as labels, in addition to `namespace`, which always is one */
    propsToLabels?: string[];
    structuredMetaKey?: string | false;
    timeout?: number;
  };
}

export interface FilePresetOptions<TransportOptions = Record<string, any>>
  extends BasePresetOptions<TransportOptions> {
  preset: 'file';
  presetOptions: {
    append?: boolean;
    destination: string | number;
    mkdir?: boolean;
  };
}

export type TransportPresetOptions<TransportOptions = Record<string, any>> =
  | StdoutPresetOptions<TransportOptions>
  | KuzzleElasticsearchPresetOptions<TransportOptions>
  | LokiPresetOptions<TransportOptions>
  | FilePresetOptions<TransportOptions>;
