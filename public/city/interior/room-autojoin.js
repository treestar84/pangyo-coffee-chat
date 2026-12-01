/** Only a deliberate participation activation can schedule an attempt.
 * The transport owns receipts and cleanup. Observing readiness never publishes presence.
 */
export class RegionAutoJoin {
  constructor({frame, cancelFrame = () => {}, canJoin, join, onError = () => {}}) {
    Object.assign(this, {frame, cancelFrame, canJoin, join, onError});
    this.generation = 0; this.region = null; this.state = 'checking';
    this.attempted = false; this.suppressed = false; this.blocked = false; this.ticket = null; this.pending = false;
  }
  cancel() { this.generation++; if (this.ticket !== null) this.cancelFrame(this.ticket); this.ticket = null; this.pending = false; }
  select(region) { this.cancel(); this.region = region; this.state = 'checking'; this.attempted = false; }
  observe(state) {
    this.state = state;
    if (['guest', 'expired'].includes(state)) { this.cancel(); this.attempted = true; }
    if (['checking', 'offline', 'paused'].includes(state) && this.pending) this.cancel();
  }
  pause() { this.cancel(); }
  hold() { this.blocked = true; this.cancel(); }
  leave() { this.suppressed = true; this.cancel(); }
  // Deliberate retry/reentry uses the same transport receipt if one is pending.
  request(onConfirmed) { if (this.pending) return true; this.cancel(); this.suppressed = false; this.blocked = false; this.attempted = false; return this.schedule(onConfirmed); }
  schedule(onConfirmed) {
    if (!this.region || this.suppressed || this.blocked || this.attempted || this.pending || !this.canJoin({deliberate:true})) return false;
    const generation = this.generation, region = this.region;
    this.pending = true;
    const valid = () => generation === this.generation && region === this.region && !this.suppressed && this.canJoin({deliberate:true});
    this.ticket = this.frame(() => {
      if (!valid()) { if (generation === this.generation) this.pending = false; return; }
      this.ticket = this.frame(async () => {
        this.ticket = null;
        if (!valid()) { if (generation === this.generation) this.pending = false; return; }
        this.pending = false; this.attempted = true;
        try {
          const result = await this.join({region, generation});
          if (result && generation === this.generation && region === this.region && !this.suppressed)
            onConfirmed?.(result);
        }
        catch (error) { if (generation === this.generation) this.onError(error); }
      });
    });
    return true;
  }
}
