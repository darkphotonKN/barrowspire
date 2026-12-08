// No test reaches the network. Code that reads the API without a stub of its own (the purse line
// under a scene test, say) used to make a real request to localhost:7114: a hang until the connect
// timeout with nothing listening, and a call into the real stack when it was up. Here it fails at
// once, the way an unreachable server does. Assigned, not vi.stubGlobal'd, so a test's
// vi.unstubAllGlobals() comes back to this and never to the real fetch.
globalThis.fetch = (input: RequestInfo | URL) =>
  Promise.reject(new TypeError(`fetch failed: no network in tests (${String(input)})`));
