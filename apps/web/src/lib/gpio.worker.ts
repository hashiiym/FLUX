import { browserGpioBuild } from "./gpio-image";

self.onmessage = async (event: MessageEvent<string>) => {
  try {
    const segments = await browserGpioBuild(event.data, new AbortController().signal);
    self.postMessage({segments});
  } catch (error) {
    self.postMessage({error: error instanceof Error ? error.message : "GPIO build failed."});
  }
};
