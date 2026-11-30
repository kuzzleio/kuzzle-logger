import { pino } from 'pino';
import { PinoTransportEcsOptions } from 'pino-transport-ecs/dist/types';
import { GlobalSettings, TransportMultiOptionsWithPreset } from './types/KuzzleLoggerConfig';
import { TransportPresetOptions } from './types/KuzzleLoggerPresets';

export abstract class Presets {
  static expandPresets(
    transport:
      | pino.TransportSingleOptions
      | TransportMultiOptionsWithPreset
      | pino.TransportPipelineOptions
      | TransportPresetOptions,
    globalSettings: GlobalSettings,
  ): pino.TransportSingleOptions | pino.TransportMultiOptions | pino.TransportPipelineOptions {
    // config is a TransportPresetOptions
    if ('preset' in transport) {
      return this.getPresetConfig(transport, globalSettings);
    }

    // config is a TransportMultiOptionsWithPreset
    if ('targets' in transport) {
      return {
        ...transport,
        targets: transport.targets.map((t) => {
          if ('preset' in t) {
            return this.expandPresets(t, globalSettings);
          }

          return t;
        }),
      } as pino.TransportMultiOptions;
    }

    // config is a TransportSingleOptions or a TransportPipelineOptions
    return transport;
  }

  static getPresetConfig(
    transport: TransportPresetOptions,
    globalSettings: GlobalSettings,
  ): pino.TransportSingleOptions | pino.TransportMultiOptions | pino.TransportPipelineOptions {
    const preset = transport.preset;
    switch (preset) {
      case 'stdout': {
        const env = process.env.NODE_ENV ?? 'development';

        if (env === 'development') {
          return {
            level: transport.level ?? 'info',
            options: {
              minimumLevel: 'trace',
            },
            target: 'pino-pretty',
          };
        }

        return {
          level: transport.level ?? 'info',
          options: { destination: 1 },
          target: 'pino/file',
        };
      }

      case 'kuzzle-elasticsearch': {
        this.assertRequiredOption(transport, 'node');

        const addKuzzleInfo = transport.presetOptions.addKuzzleInfo ?? true;
        const kuzzleInfo = addKuzzleInfo
          ? {
              _kuzzle_info: {
                author: -1,
                createdAt: '{{ currentDate }}',
                updatedAt: '{{ currentDate }}',
                updater: -1,
              },
            }
          : {};

        return {
          level: transport.level ?? 'info',
          pipeline: [
            {
              options: {
                additionalBindings: {
                  ...kuzzleInfo,
                },
                serviceName: globalSettings.serviceName,
              } satisfies PinoTransportEcsOptions,
              target: 'pino-transport-ecs',
            },
            {
              options: {
                esVersion: transport.presetOptions.esVersion ?? 8,
                index: transport.presetOptions.index ?? '&platform.logs',
                node: transport.presetOptions.node,
              },
              target: 'pino-elasticsearch',
            },
          ],
        };
      }

      case 'loki': {
        this.assertRequiredOption(transport, 'host');

        const { maxBufferSize, structuredMetaKey, timeout } = transport.presetOptions;
        const interval = transport.presetOptions.interval ?? 1;

        // Options are emitted in a shape read the same way by pino-loki 2 and 3:
        // pino-loki 3 reads `batching: { interval, maxBufferSize }` and ignores
        // the top-level `interval`, pino-loki 2 reads the top-level `interval`
        // and only checks that `batching` is truthy.
        return {
          level: transport.level ?? 'info',
          options: {
            batching:
              transport.presetOptions.batching === false
                ? false
                : { interval, ...(maxBufferSize !== undefined ? { maxBufferSize } : {}) },
            headers: transport.presetOptions.headers ?? {},
            host: transport.presetOptions.host,
            interval,
            labels: {
              ...(globalSettings.serviceName !== undefined
                ? { service_name: globalSettings.serviceName }
                : {}),
              ...(transport.presetOptions.labels ?? {}),
            },
            levelMap: transport.presetOptions.levelMap ?? {
              10: 'trace',
              20: 'debug',
              30: 'info',
              40: 'warning',
              50: 'error',
              60: 'fatal',
            },
            // The namespace (`kuzzle:app:mqtt`) tells which part of an application
            // wrote an entry: always a label, so that it can be selected in Grafana
            // without parsing the lines, whatever other fields are given.
            // Namespaces are static, so it adds few streams
            propsToLabels: [
              ...new Set([...(transport.presetOptions.propsToLabels ?? []), 'namespace']),
            ],
            // pino-loki 3 sends the `meta` property as structured metadata by
            // default, pino-loki 2 does not
            structuredMetaKey: structuredMetaKey ?? false,
            ...(timeout !== undefined ? { timeout } : {}),
          },
          target: 'pino-loki',
        };
      }

      case 'file': {
        this.assertRequiredOption(transport, 'destination');

        return {
          level: transport.level ?? 'info',
          options: {
            append: transport.presetOptions.append ?? true,
            destination: transport.presetOptions.destination,
            mkdir: transport.presetOptions.mkdir ?? true,
          },
          target: 'pino/file',
        };
      }

      default: {
        throw new Error(`Unknown preset: ${preset}`);
      }
    }
  }

  private static assertRequiredOption(
    transport: Exclude<TransportPresetOptions, { preset: 'stdout' }>,
    option: string,
  ): void {
    const value = (transport.presetOptions as Record<string, unknown> | undefined)?.[option];

    if (value === undefined || value === null) {
      throw new Error(
        `The "${transport.preset}" preset requires the "presetOptions.${option}" option`,
      );
    }
  }
}
