/**
 * Saves the game in the browser. The current game is one record. Replays are
 * bigger, so each round has its own and is only read when someone watches it.
 */
import type { GameState, KeyGeneration, Swarm } from '@swarmproof/sim';

export interface SavedGame {
  state: GameState;
  /** The swarm at the start of the current round. */
  swarm: Swarm;
  /** Best brain at the start of the current round. The ghost uses it. */
  champion: Float32Array | undefined;
  /** Best brain on the level the swarm gave up on. */
  rival: Float32Array | undefined;
}

export interface SavedReplay {
  round: number;
  keys: KeyGeneration[];
  /** Deaths on each tile during the round. */
  deaths: Float32Array;
}

const finished = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export class Storage {
  private readonly db: IDBDatabase;

  static async open(): Promise<Storage> {
    const request = indexedDB.open('swarmproof', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('game');
      request.result.createObjectStore('replays');
    };
    return new Storage(await finished(request));
  }

  private constructor(db: IDBDatabase) {
    this.db = db;
  }

  loadGame(): Promise<SavedGame | undefined> {
    return finished(this.db.transaction('game').objectStore('game').get('current'));
  }

  loadReplay(round: number): Promise<SavedReplay | undefined> {
    return finished(this.db.transaction('replays').objectStore('replays').get(round));
  }

  /** Saves the game and, if given, a replay. Either both are saved or neither is. */
  save(game: SavedGame, replay?: SavedReplay): Promise<void> {
    return this.write((games, replays) => {
      games.put(game, 'current');
      if (replay) replays.put(replay, replay.round);
    });
  }

  clear(): Promise<void> {
    return this.write((games, replays) => {
      games.clear();
      replays.clear();
    });
  }

  close(): void {
    this.db.close();
  }

  private write(change: (games: IDBObjectStore, replays: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(['game', 'replays'], 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      change(transaction.objectStore('game'), transaction.objectStore('replays'));
    });
  }
}
