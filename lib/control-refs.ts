export type NodeCallback<T> = (node: T | null) => void;

export type ControlRefCache<T> = {
  refFor: (id: string) => NodeCallback<T>;
  get: (id: string) => T | undefined;
  prune: (liveIds: ReadonlySet<string>) => void;
  callbackCount: () => number;
};

// A filter hides a row by calling its ref with null. That drops the DOM node,
// but the task still exists, so the callback stays. prune() drops callbacks
// only after the id is gone from the task list. A callback that was already
// handed to React ignores later calls once it has been pruned.
export function createControlRefCache<T>(): ControlRefCache<T> {
  const nodes = new Map<string, T>();
  const callbacks = new Map<string, NodeCallback<T>>();

  return {
    refFor(id: string) {
      const existing = callbacks.get(id);
      if (existing) {
        return existing;
      }
      const callback: NodeCallback<T> = (node) => {
        if (callbacks.get(id) !== callback) {
          return;
        }
        if (node) {
          nodes.set(id, node);
        } else {
          nodes.delete(id);
        }
      };
      callbacks.set(id, callback);
      return callback;
    },
    get(id: string) {
      return nodes.get(id);
    },
    prune(liveIds: ReadonlySet<string>) {
      for (const id of callbacks.keys()) {
        if (!liveIds.has(id)) {
          callbacks.delete(id);
          nodes.delete(id);
        }
      }
    },
    callbackCount() {
      return callbacks.size;
    },
  };
}
