type Handler = (payload: unknown) => void;
export class EventBus {
  private readonly listeners = new Map<string, Set<Handler>>();
  on(name: string, listener: Handler): () => void {
    const group = this.listeners.get(name) ?? new Set<Handler>();
    group.add(listener);
    this.listeners.set(name, group);
    return () => { group.delete(listener); if (!group.size && this.listeners.get(name) === group) this.listeners.delete(name); };
  }
  emit(name: string, payload: unknown): void {
    for (const subscriber of [...(this.listeners.get(name) ?? [])]) subscriber(payload);
  }
  clear(): void { this.listeners.clear(); }
}
