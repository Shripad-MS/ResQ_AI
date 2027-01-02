/** Identifies the newest async UI request so older results can be ignored. */
export class RequestSequence {
  #value = 0

  begin() {
    this.#value += 1
    return this.#value
  }

  invalidate() {
    this.#value += 1
  }

  isCurrent(requestId) {
    return requestId === this.#value
  }
}
