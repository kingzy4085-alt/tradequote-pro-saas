// Loaded with --require in command-line tests: any network call fails loudly instead of reaching the internet.
globalThis.fetch = async (url) => {
  throw new Error(`network call in a test: ${url}`);
};
