import { Logger, pino } from 'pino';

import { pinoOptions } from './pinoOptions';
import { Presets } from './Presets';
import { isErrorLike } from './serializeError';
import { JSONObject } from './types/JSONObject';
import { KuzzleLoggerConfig } from './types/KuzzleLoggerConfig';

/**
 * The Logger class provides logging functionality for Kuzzle.
 */
export class KuzzleLogger {
  private _pino: Logger;

  /**
   * Set on children: their level follows the parent one until it is set on the child.
   */
  private parent: KuzzleLogger | null = null;

  private ownLevel: string | null = null;

  get level(): typeof this._pino.level {
    if (this.parent) {
      return this.ownLevel ?? this.parent.level;
    }

    return this._pino.level;
  }

  set level(level: typeof this._pino.level) {
    if (this.parent) {
      this.ownLevel = level;
    }

    this._pino.level = level;
  }

  get pino(): Logger {
    this.syncLevel();

    return this._pino;
  }

  protected set pino(pinoInstance: Logger) {
    this._pino = pinoInstance;
  }

  private getMergingObject: () => JSONObject = () => ({});

  constructor(config: KuzzleLoggerConfig) {
    const { transport, getMergingObject, skipPinoInstance, level, ...globalSettings } = config;

    if (getMergingObject) {
      this.getMergingObject = getMergingObject;
    }

    const transportConfig = Presets.expandPresets(
      transport ?? { preset: 'stdout' },
      globalSettings,
    );

    if (!skipPinoInstance) {
      this._pino = pino(
        pinoOptions({ level, serviceName: globalSettings.serviceName }),
        pino.transport(transportConfig),
      );
    }
  }

  /**
   * Logs a message with the "trace" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  trace<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  trace(obj: unknown, msg?: string, ...args: any[]): void;
  trace(msg: string, ...args: any[]): void;
  trace(objOrMsg: any, ...args: any[]): void {
    this.log('trace', objOrMsg, args);
  }

  /**
   * Logs a message with the "debug" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  debug<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  debug(obj: unknown, msg?: string, ...args: any[]): void;
  debug(msg: string, ...args: any[]): void;
  debug(objOrMsg: any, ...args: any[]): void {
    this.log('debug', objOrMsg, args);
  }

  /**
   * Logs a message with the "info" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  info<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  info(obj: unknown, msg?: string, ...args: any[]): void;
  info(msg: string, ...args: any[]): void;
  info(objOrMsg: any, ...args: any[]): void {
    this.log('info', objOrMsg, args);
  }

  /**
   * Logs a message with the "warn" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  warn<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  warn(obj: unknown, msg?: string, ...args: any[]): void;
  warn(msg: string, ...args: any[]): void;
  warn(objOrMsg: any, ...args: any[]): void {
    this.log('warn', objOrMsg, args);
  }

  /**
   * Logs a message with the "error" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  error<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  error(obj: unknown, msg?: string, ...args: any[]): void;
  error(msg: string, ...args: any[]): void;
  error(objOrMsg: any, ...args: any[]): void {
    this.log('error', objOrMsg, args);
  }

  /**
   * Logs a message with the "fatal" level.
   *
   * @param obj - The object to log.
   * @param msg - An optional message to add to the logged object.
   * @param args - Additional arguments to log.
   */
  fatal<T extends object>(obj: T, msg?: string, ...args: any[]): void;
  fatal(obj: unknown, msg?: string, ...args: any[]): void;
  fatal(msg: string, ...args: any[]): void;
  fatal(objOrMsg: any, ...args: any[]): void {
    this.log('fatal', objOrMsg, args);
  }

  async flush(): Promise<void> {
    return new Promise((resolve, reject) => {
      this._pino.flush((err) => {
        if (err) {
          reject(err);
          return;
        }

        resolve();
      });
    });
  }

  /**
   * Creates a child logger with the given namespace, appended to the parent's one.
   * The parent's merging object is resolved on each log call, so per-call context
   * (e.g. a requestId from AsyncLocalStorage) is kept. The child level follows the
   * parent one, until it is set on the child.
   */
  child(namespace: string): KuzzleLogger {
    const childLogger = new KuzzleLogger({
      getMergingObject: () => {
        const parentMergingObject = this.getMergingObject();

        return {
          ...parentMergingObject,
          namespace: parentMergingObject?.namespace
            ? `${parentMergingObject.namespace}:${namespace}`
            : namespace,
        };
      },
      skipPinoInstance: true,
    });

    childLogger.pino = this.pino.child({});
    childLogger.parent = this;

    return childLogger;
  }

  /**
   * Shared implementation of the level methods.
   */
  private log(level: pino.Level, objOrMsg: any, args: any[]): void {
    this.syncLevel();

    if (typeof objOrMsg === 'object') {
      const [additionalData, message] = this.toLogObject(objOrMsg, args.shift());
      this._pino[level](additionalData, message, ...args);
      return;
    }

    this._pino[level](this.getMergingObject(), objOrMsg, ...args);
  }

  /**
   * pino children copy the parent level when they are created: apply the current one.
   */
  private syncLevel(): void {
    if (this.parent) {
      const level = this.level;

      if (this._pino.level !== level) {
        this._pino.level = level;
      }
    }
  }

  /**
   * Builds the object passed to pino. The merging object is always applied.
   * An error is logged under the "err" key and, without a message, its message is used.
   */
  private toLogObject(obj: any, msg?: string): [object, string | undefined] {
    if (isErrorLike(obj)) {
      return [{ ...this.getMergingObject(), err: obj }, msg ?? obj.message];
    }

    return [{ ...obj, ...this.getMergingObject() }, msg];
  }
}
